import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type {
  ActionResult,
  CreateRoomResponse,
  JoinRoomResponse,
  RoomSnapshot,
} from '../shared/protocol.js';
import { ALL_OVER_SLOT_ID } from '../shared/dataDecision.js';
import { createAppServer } from '../server/index.js';

function emitAck<T = undefined>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<ActionResult<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: ActionResult<T>) => resolve(res));
  });
}

describe('server/socket authoritative multiplayer hub', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  async function setup() {
    const srv = createAppServer({ dbPath: ':memory:' });
    await new Promise<void>((r) => srv.httpServer.listen(0, '127.0.0.1', r));
    const { port } = srv.httpServer.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    const sockets: Socket[] = [];

    const connect = async (extraHeaders?: Record<string, string>) => {
      const s = createClient(baseUrl, { transports: ['websocket'], extraHeaders });
      sockets.push(s);
      await new Promise<void>((r) => s.once('connect', r));
      return s;
    };

    cleanups.push(async () => {
      for (const s of sockets) s.disconnect();
      await new Promise<void>((r) => srv.io.close(() => r()));
      srv.store.close();
    });

    return { srv, connect };
  }

  it('runs a complete Who Said round with partial submissions, bluff voting, scoring, and clean room leave', async () => {
    const { connect } = await setup();
    const host = await connect();
    const p1 = await connect();
    const p2 = await connect();
    const p3 = await connect();

    const created = await emitAck<CreateRoomResponse>(host, 'room:create', { hostPin: '2026' });
    expect(created.ok).toBe(true);
    const roomCode = created.data!.room.code;

    const j1 = await emitAck<JoinRoomResponse>(p1, 'room:join', {
      roomCode,
      name: 'Ana',
      squad: 'Interno',
    });
    const j2 = await emitAck<JoinRoomResponse>(p2, 'room:join', {
      roomCode,
      name: 'Bruno',
      squad: 'Cliente A',
    });
    const j3 = await emitAck<JoinRoomResponse>(p3, 'room:join', {
      roomCode,
      name: 'Carla',
      squad: 'Cliente B',
    });

    // Start Who Said with 1 prompt; only p1 submits (p2 and p3 skip -> Host can still advance! Review Focus #1)
    const started = await emitAck<RoomSnapshot>(host, 'who:start', {
      roomCode,
      hostPin: '2026',
      prompts: ['Meu hobby secreto'],
    });
    expect(started.ok).toBe(true);
    expect(started.data?.whoSaid?.phase).toBe('collecting');

    const sub = await emitAck(p1, 'who:submit-answers', {
      roomCode,
      playerToken: j1.data!.playerToken,
      answers: ['Toco saxofone aos domingos'],
    });
    expect(sub.ok).toBe(true);

    const voting = await emitAck<RoomSnapshot>(host, 'who:begin-voting', {
      roomCode,
      hostPin: '2026',
    });
    expect(voting.ok).toBe(true);
    expect(voting.data?.whoSaid?.phase).toBe('voting');
    expect(voting.data?.whoSaid?.suspects.length).toBe(3);

    // Author p1 bluff-votes for self (must not earn voter points); p2 guesses p1 correctly; p3 guesses wrong
    await emitAck(p1, 'who:vote', {
      roomCode,
      playerToken: j1.data!.playerToken,
      suspectId: j1.data!.playerId,
    });
    await emitAck(p2, 'who:vote', {
      roomCode,
      playerToken: j2.data!.playerToken,
      suspectId: j1.data!.playerId,
    });
    await emitAck(p3, 'who:vote', {
      roomCode,
      playerToken: j3.data!.playerToken,
      suspectId: j2.data!.playerId,
    });

    const revealed = await emitAck<RoomSnapshot>(host, 'who:reveal', {
      roomCode,
      hostPin: '2026',
    });
    expect(revealed.ok).toBe(true);
    expect(revealed.data?.whoSaid?.reveal?.authorId).toBe(j1.data!.playerId);
    expect(revealed.data?.whoSaid?.reveal?.deltas[j2.data!.playerId]).toBeGreaterThanOrEqual(100);
    expect(revealed.data?.whoSaid?.reveal?.deltas[j1.data!.playerId]).toBeUndefined();

    // Clean leave updates presence immediately
    await emitAck(p3, 'room:leave');
    const afterNext = await emitAck<RoomSnapshot>(host, 'who:next', {
      roomCode,
      hostPin: '2026',
    });
    expect(afterNext.data?.whoSaid?.phase).toBe('podium');
    expect(afterNext.data?.players.find((p) => p.id === j3.data!.playerId)?.connected).toBe(false);
  });

  it('runs a complete Data to Decision round with ruler grouping, chip validation, and ALL_OVER payout', async () => {
    const { connect } = await setup();
    const host = await connect();
    const p1 = await connect();
    const p2 = await connect();

    const created = await emitAck<CreateRoomResponse>(host, 'room:create', { hostPin: '9999' });
    const roomCode = created.data!.room.code;

    const j1 = await emitAck<JoinRoomResponse>(p1, 'room:join', { roomCode, name: 'Ana' });
    const j2 = await emitAck<JoinRoomResponse>(p2, 'room:join', { roomCode, name: 'Bruno' });

    const started = await emitAck<RoomSnapshot>(host, 'data:start', {
      roomCode,
      hostPin: '9999',
      customQuestions: [
        {
          id: 'q-test',
          question: 'Ano do primeiro e-mail?',
          answer: 1971,
          unit: 'ano',
          source: 'ARPANET',
        },
      ],
    });
    expect(started.ok).toBe(true);
    expect(started.data?.dataDecision?.phase).toBe('guessing');

    // Both guess above 1971 -> ALL_OVER must win!
    await emitAck(p1, 'data:guess', {
      roomCode,
      playerToken: j1.data!.playerToken,
      value: 1980,
    });
    await emitAck(p2, 'data:guess', {
      roomCode,
      playerToken: j2.data!.playerToken,
      value: 1980, // tied guess -> grouped into single slot
    });

    const betting = await emitAck<RoomSnapshot>(host, 'data:begin-betting', {
      roomCode,
      hostPin: '9999',
    });
    expect(betting.ok).toBe(true);
    expect(betting.data?.dataDecision?.rulerSlots).toHaveLength(2); // ALL_OVER + grouped 1980

    // Reject > 2 chips
    const badBet = await emitAck(p1, 'data:bet', {
      roomCode,
      playerToken: j1.data!.playerToken,
      allocations: [{ slotId: ALL_OVER_SLOT_ID, chips: 3 }],
    });
    expect(badBet.ok).toBe(false);

    // Valid 2-chip bet on ALL_OVER
    const goodBet = await emitAck(p1, 'data:bet', {
      roomCode,
      playerToken: j1.data!.playerToken,
      allocations: [{ slotId: ALL_OVER_SLOT_ID, chips: 2 }],
    });
    expect(goodBet.ok).toBe(true);

    const revealed = await emitAck<RoomSnapshot>(host, 'data:reveal', {
      roomCode,
      hostPin: '9999',
    });
    expect(revealed.ok).toBe(true);
    expect(revealed.data?.dataDecision?.reveal?.allOverWon).toBe(true);
    expect(revealed.data?.dataDecision?.reveal?.deltas[j1.data!.playerId]).toBe(300);

    // Reconnect keeps score intact (Review Focus #5)
    p1.disconnect();
    const p1Again = await connect();
    const rejoined = await emitAck<JoinRoomResponse>(p1Again, 'room:join', {
      roomCode,
      name: 'Ana',
      playerToken: j1.data!.playerToken,
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.data?.room.players.find((p) => p.id === j1.data!.playerId)?.score).toBe(300);
  });

  it('survives malformed messages without crashing', async () => {
    const { connect } = await setup();
    const host = await connect();
    const p1 = await connect();
    const { data } = await emitAck<CreateRoomResponse>(host, 'room:create', { hostPin: '2026' });
    const roomCode = data!.room.code;
    const joined = await emitAck<JoinRoomResponse>(p1, 'room:join', { roomCode, name: 'Ana' });

    // non-function where the ack should be
    p1.emit('room:leave', {}, 'x');
    // value that Number() cannot convert
    await emitAck(host, 'data:start', { roomCode, hostPin: '2026' });
    const bad = await emitAck(p1, 'data:guess', {
      roomCode,
      playerToken: joined.data!.playerToken,
      value: { toString: 1, valueOf: 1 },
    });
    expect(bad.ok).toBe(false);
    expect((await emitAck(host, 'host:return-hub', { roomCode, hostPin: '2026' })).ok).toBe(true);
  });

  it('locks PIN guessing after 5 failures without locking out the live host', async () => {
    const { connect } = await setup();
    const host = await connect();
    const attacker = await connect();
    const { data } = await emitAck<CreateRoomResponse>(host, 'room:create', { hostPin: '2026' });
    const roomCode = data!.room.code;

    for (let i = 0; i < 5; i++) {
      await emitAck(attacker, 'host:auth', { roomCode, hostPin: `000${i}` });
    }
    const guess = await emitAck(attacker, 'host:auth', { roomCode, hostPin: '2026' });
    expect(guess).toMatchObject({ ok: false, locked: true });
    expect((await emitAck(host, 'who:start', { roomCode, hostPin: '2026' })).ok).toBe(true);
  });

  it('limits room creation per client address', async () => {
    const { connect } = await setup();
    const attacker = await connect({ 'x-forwarded-for': '203.0.113.9' });
    for (let i = 0; i < 10; i++) {
      expect((await emitAck(attacker, 'room:create', {})).ok).toBe(true);
    }
    expect((await emitAck(attacker, 'room:create', {})).ok).toBe(false);
    // a spoofed first entry does not help: only the one appended by the proxy counts
    const spoofed = await connect({ 'x-forwarded-for': '1.2.3.4, 203.0.113.9' });
    expect((await emitAck(spoofed, 'room:create', {})).ok).toBe(false);
    const other = await connect({ 'x-forwarded-for': '198.51.100.7' });
    expect((await emitAck(other, 'room:create', {})).ok).toBe(true);
  });

  it('caps players per room without blocking returning players', async () => {
    const { connect } = await setup();
    const host = await connect();
    const p = await connect();
    const { data } = await emitAck<CreateRoomResponse>(host, 'room:create', {});
    const roomCode = data!.room.code;
    const join = (playerToken?: string) =>
      emitAck<JoinRoomResponse>(p, 'room:join', { roomCode, name: 'Ana', playerToken });

    const first = await join();
    for (let i = 1; i < 60; i++) expect((await join()).ok).toBe(true);
    expect((await join()).ok).toBe(false);
    expect((await join(first.data!.playerToken)).ok).toBe(true);
  });

  it('bounds what a client can make the server store', async () => {
    const { connect } = await setup();
    const host = await connect();
    const p = await connect();
    const { data } = await emitAck<CreateRoomResponse>(host, 'room:create', {});
    const roomCode = data!.room.code;

    const joined = await emitAck<JoinRoomResponse>(p, 'room:join', {
      roomCode,
      name: 'Ana',
      playerToken: 'x'.repeat(5_000),
    });
    expect(joined.data!.playerToken.length).toBeLessThanOrEqual(64);

    const dropped = new Promise((r) => p.once('disconnect', r));
    p.emit('room:join', { roomCode, name: 'Ana', playerToken: 'x'.repeat(100_000) });
    expect(await dropped).toBe('transport close');
  });
});
