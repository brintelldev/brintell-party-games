import { randomInt, randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  DEFAULT_DATA_QUESTIONS,
  buildRulerSlots,
  scoreDataDecisionRound,
  type BetInput,
} from '../shared/dataDecision.js';
import type {
  ActionResult,
  CreateRoomResponse,
  DataDecisionState,
  DataQuestion,
  JoinRoomResponse,
  RoomSnapshot,
  RulerSlot,
  SuspectOption,
  WhoSaidState,
  WhoSaidVoteBreakdown,
} from '../shared/protocol.js';
import {
  DEFAULT_WHO_SAID_PROMPTS,
  generateRoomCode,
  pickSuspects,
  scoreWhoSaidRound,
} from '../shared/whoSaid.js';
import type { SqlitePartyStore } from './db.js';

const MAX_PLAYERS_PER_ROOM = 60;
const MAX_ROOMS_PER_IP = 10;
const ROOM_WINDOW_MS = 10 * 60_000;

interface SocketIdentity {
  roomCode: string;
  playerId: string;
  token: string;
}

interface WhoSaidCardInternal {
  prompt: string;
  answer: string;
  authorId: string;
  suspects: SuspectOption[];
}

interface WhoSaidRuntime {
  phase: WhoSaidState['phase'];
  prompts: string[];
  submissions: Map<string, string[]>;
  deck: WhoSaidCardInternal[];
  currentCardIndex: number;
  votes: Map<string, { suspectId: string; elapsedMs: number }>;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  reveal?: WhoSaidState['reveal'];
}

interface DataDecisionRuntime {
  phase: DataDecisionState['phase'];
  questions: DataQuestion[];
  roundIndex: number;
  guesses: Map<string, { playerName: string; value: number }>;
  rulerSlots: RulerSlot[];
  bets: Map<string, Array<{ slotId: string; chips: number }>>;
  phaseEndsAt: number | null;
  reveal?: DataDecisionState['reveal'];
}

interface RoomRuntime {
  whoSaid: WhoSaidRuntime | null;
  dataDecision: DataDecisionRuntime | null;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

function sanitizePin(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).trim().slice(0, 12);
}

function cryptoRandom(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function attachPartySocket(io: Server, store: SqlitePartyStore): void {
  const socketIdentity = new Map<string, SocketIdentity>();
  const connectedPlayerSockets = new Map<string, Set<string>>();
  const runtimes = new Map<string, RoomRuntime>();

  function getRuntime(code: string): RoomRuntime {
    let rt = runtimes.get(code);
    if (!rt) {
      rt = { whoSaid: null, dataDecision: null };
      runtimes.set(code, rt);
    }
    return rt;
  }

  function getConnectedPlayerIds(roomCode: string): Set<string> {
    const ids = new Set<string>();
    for (const identity of socketIdentity.values()) {
      if (identity.roomCode === roomCode) ids.add(identity.playerId);
    }
    return ids;
  }

  function buildWhoSaidPublic(rt: WhoSaidRuntime | null): WhoSaidState | null {
    if (!rt) return null;
    const card = rt.deck[rt.currentCardIndex];
    return {
      phase: rt.phase,
      prompts: rt.prompts,
      submittedPlayerIds: [...rt.submissions.keys()],
      totalCards: rt.deck.length,
      currentCardIndex: rt.currentCardIndex,
      currentPrompt: card?.prompt || '',
      currentAnswer: card?.answer || '',
      suspects: card?.suspects || [],
      votedPlayerIds: [...rt.votes.keys()],
      reveal: rt.reveal,
      phaseEndsAt: rt.phaseEndsAt,
    };
  }

  function buildDataDecisionPublic(rt: DataDecisionRuntime | null): DataDecisionState | null {
    if (!rt) return null;
    const q = rt.questions[rt.roundIndex];
    const slotChipCounts: Record<string, number> = {};
    for (const allocs of rt.bets.values()) {
      for (const a of allocs) {
        slotChipCounts[a.slotId] = (slotChipCounts[a.slotId] || 0) + a.chips;
      }
    }
    return {
      phase: rt.phase,
      totalRounds: rt.questions.length,
      roundIndex: rt.roundIndex,
      questionText: q?.question || '',
      unit: q?.unit || '',
      guessedPlayerIds: [...rt.guesses.keys()],
      betPlayerIds: [...rt.bets.keys()],
      rulerSlots: rt.rulerSlots,
      slotChipCounts,
      reveal: rt.reveal,
      phaseEndsAt: rt.phaseEndsAt,
    };
  }

  function buildSnapshot(roomCode: string): RoomSnapshot | null {
    const room = store.getRoom(roomCode);
    if (!room) return null;
    const connectedIds = getConnectedPlayerIds(room.code);
    const players = store.listPlayers(room.code).map((p) => ({
      id: p.id,
      name: p.name,
      squad: p.squad,
      score: p.score,
      connected: connectedIds.has(p.id),
    }));
    const rt = runtimes.get(room.code);
    return {
      code: room.code,
      activeGame: room.activeGame,
      players,
      whoSaid: buildWhoSaidPublic(rt?.whoSaid || null),
      dataDecision: buildDataDecisionPublic(rt?.dataDecision || null),
    };
  }

  function notifyAuthorStatus(roomCode: string): void {
    const rt = runtimes.get(roomCode)?.whoSaid;
    const activeCard = rt && rt.phase === 'voting' ? rt.deck[rt.currentCardIndex] : null;
    for (const [sid, id] of socketIdentity.entries()) {
      if (id.roomCode === roomCode) {
        io.to(sid).emit('who:author-status', {
          isAuthor: Boolean(activeCard && activeCard.authorId === id.playerId),
        });
      }
    }
  }

  function broadcastState(roomCode: string): RoomSnapshot | null {
    const snapshot = buildSnapshot(roomCode);
    if (snapshot) {
      io.to(roomCode).emit('room:state', snapshot);
    }
    return snapshot;
  }

  function trackPlayerSocket(socket: Socket, identity: SocketIdentity): void {
    const prev = socketIdentity.get(socket.id);
    if (prev) {
      const prevSet = connectedPlayerSockets.get(prev.playerId);
      prevSet?.delete(socket.id);
      if (prevSet && prevSet.size === 0) connectedPlayerSockets.delete(prev.playerId);
    }
    socketIdentity.set(socket.id, identity);
    let set = connectedPlayerSockets.get(identity.playerId);
    if (!set) {
      set = new Set();
      connectedPlayerSockets.set(identity.playerId, set);
    }
    set.add(socket.id);
  }

  function untrackSocket(socket: Socket): string | null {
    const prev = socketIdentity.get(socket.id);
    if (!prev) return null;
    socketIdentity.delete(socket.id);
    const set = connectedPlayerSockets.get(prev.playerId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) connectedPlayerSockets.delete(prev.playerId);
    }
    return prev.roomCode;
  }

  function leaveCurrentRooms(socket: Socket): void {
    const prevRoom = untrackSocket(socket);
    for (const roomName of socket.rooms) {
      if (roomName !== socket.id) socket.leave(roomName);
    }
    if (prevRoom) broadcastState(prevRoom);
  }

  // ponytail: per-room in-memory lock; an attacker can keep new host logins locked out,
  // but sockets that already proved the PIN are unaffected.
  const pinFailures = new Map<string, { count: number; until: number }>();

  // ponytail: per-address in-memory window; many addresses can still create many rooms,
  // add old-room cleanup or auth on room:create if the app stays public.
  const roomCreations = new Map<string, number[]>();

  // Behind the proxy the last X-Forwarded-For entry is the one nginx appended;
  // earlier entries are whatever the client sent.
  function clientAddress(socket: Socket): string {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    return String(forwarded ?? '').split(',').pop()!.trim() || socket.handshake.address;
  }

  function verifyHost(socket: Socket, roomCodeRaw: unknown, hostPinRaw: unknown) {
    if (typeof roomCodeRaw !== 'string') {
      return { ok: false as const, error: 'Código da sala inválido.' };
    }
    const room = store.getRoom(roomCodeRaw);
    if (!room) return { ok: false as const, error: 'Sala não encontrada.' };
    let failures = pinFailures.get(room.code);
    if (failures && Date.now() >= failures.until) failures = undefined;
    if (socket.data.hostOf !== room.code && failures && failures.count >= 5) {
      return { ok: false as const, locked: true, error: 'Muitas tentativas de PIN. Aguarde um minuto.' };
    }
    const pin = sanitizePin(hostPinRaw);
    if (!pin || pin !== room.hostPin) {
      pinFailures.set(room.code, { count: (failures?.count ?? 0) + 1, until: Date.now() + 60_000 });
      return { ok: false as const, error: 'PIN do apresentador inválido.' };
    }
    socket.data.hostOf = room.code;
    return { ok: true as const, room };
  }

  function verifyPlayer(roomCodeRaw: unknown, tokenRaw: unknown) {
    if (typeof roomCodeRaw !== 'string' || typeof tokenRaw !== 'string') {
      return { ok: false as const, error: 'Sessão inválida.' };
    }
    const room = store.getRoom(roomCodeRaw);
    if (!room) return { ok: false as const, error: 'Sala não encontrada.' };
    const player = store.getPlayerByToken(room.code, tokenRaw.trim());
    if (!player) return { ok: false as const, error: 'Jogador não registrado nesta sala.' };
    return { ok: true as const, room, player };
  }

  io.on('connection', (socket) => {
    // Untrusted input: the ack may not be a function, and a hostile payload may throw
    // inside a handler. Either one would otherwise kill the process.
    function on<P, R>(event: string, handler: (payload: P, ack?: (res: R) => void) => void): void {
      socket.on(event, (payload: P, ack?: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (res: unknown) => void) : undefined;
        try {
          handler(payload, reply);
        } catch (err) {
          console.error(`[socket] ${event}`, err);
          reply?.({ ok: false, error: 'Requisição inválida.' });
        }
      });
    }

    on(
      'room:create',
      (
        payload: { hostPin?: string } | undefined,
        ack?: (res: ActionResult<CreateRoomResponse>) => void,
      ) => {
        const address = clientAddress(socket);
        const recent = (roomCreations.get(address) ?? []).filter((t) => Date.now() - t < ROOM_WINDOW_MS);
        if (recent.length >= MAX_ROOMS_PER_IP) {
          ack?.({ ok: false, error: 'Muitas salas criadas. Aguarde alguns minutos.' });
          return;
        }
        roomCreations.set(address, [...recent, Date.now()]);
        leaveCurrentRooms(socket);
        const hostPin = sanitizePin(payload?.hostPin) || String(randomInt(1000, 10000));
        let code = generateRoomCode(cryptoRandom);
        for (let i = 0; i < 10 && store.getRoom(code); i++) {
          code = generateRoomCode(cryptoRandom);
        }
        store.createRoom(code, hostPin);
        getRuntime(code);
        socket.data.hostOf = code;
        socket.join(code);
        ack?.({ ok: true, data: { room: buildSnapshot(code)!, hostPin } });
      },
    );

    on(
      'host:auth',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error, locked: auth.locked });
          return;
        }
        leaveCurrentRooms(socket);
        socket.join(auth.room.code);
        ack?.({ ok: true, data: buildSnapshot(auth.room.code)! });
      },
    );

    on(
      'room:join',
      (
        payload: { roomCode?: string; name?: string; squad?: string; playerToken?: string } | undefined,
        ack?: (res: ActionResult<JoinRoomResponse>) => void,
      ) => {
        const roomCode = sanitizeText(payload?.roomCode, 8).toUpperCase();
        const name = sanitizeText(payload?.name, 28);
        const squad = sanitizeText(payload?.squad, 24);
        if (!roomCode) {
          ack?.({ ok: false, error: 'Informe o código da sala.' });
          return;
        }
        if (name.length < 2) {
          ack?.({ ok: false, error: 'Informe seu nome (mínimo 2 caracteres).' });
          return;
        }
        const room = store.getRoom(roomCode);
        if (!room) {
          ack?.({ ok: false, error: 'Sala não encontrada. Confira o código com o apresentador.' });
          return;
        }

        const token = sanitizeText(payload?.playerToken, 64) || randomUUID();
        if (
          !store.getPlayerByToken(room.code, token) &&
          store.listPlayers(room.code).length >= MAX_PLAYERS_PER_ROOM
        ) {
          ack?.({ ok: false, error: 'Sala lotada.' });
          return;
        }

        const player = store.upsertPlayer(room.code, token, name, squad);
        leaveCurrentRooms(socket);
        socket.join(room.code);
        trackPlayerSocket(socket, { roomCode: room.code, playerId: player.id, token: player.token });

        const snapshot = broadcastState(room.code)!;
        const whoRt = runtimes.get(room.code)?.whoSaid;
        const activeCard =
          whoRt && whoRt.phase === 'voting' ? whoRt.deck[whoRt.currentCardIndex] : null;
        const isCurrentAuthor = Boolean(activeCard && activeCard.authorId === player.id);

        ack?.({
          ok: true,
          data: {
            room: snapshot,
            playerId: player.id,
            playerToken: player.token,
            playerName: player.name,
            squad: player.squad,
            isCurrentAuthor,
          },
        });
      },
    );

    on('room:leave', (_payload: unknown, ack?: (res: ActionResult) => void) => {
      leaveCurrentRooms(socket);
      ack?.({ ok: true });
    });

    on(
      'host:return-hub',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        store.setActiveGame(auth.room.code, 'hub');
        const rt = getRuntime(auth.room.code);
        rt.whoSaid = null;
        rt.dataDecision = null;
        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'host:reset-scores',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        store.resetScores(auth.room.code);
        const snapshot = broadcastState(auth.room.code)!;
        ack?.({ ok: true, data: snapshot });
      },
    );

    // =========================================================================
    // GAME 1: QUEM DISSE ISSO?
    // =========================================================================
    on(
      'who:start',
      (
        payload: { roomCode?: string; hostPin?: string; prompts?: string[] } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const customPrompts = Array.isArray(payload?.prompts)
          ? payload.prompts.map((p) => sanitizeText(p, 140)).filter((p) => p.length >= 4).slice(0, 5)
          : [];
        const prompts =
          customPrompts.length > 0
            ? customPrompts
            : shuffleArray([...DEFAULT_WHO_SAID_PROMPTS]).slice(0, 3);

        store.setActiveGame(auth.room.code, 'who_said');
        store.clearGameEntries(auth.room.code, 'who_said');
        const rt = getRuntime(auth.room.code);
        rt.dataDecision = null;
        rt.whoSaid = {
          phase: 'collecting',
          prompts,
          submissions: new Map(),
          deck: [],
          currentCardIndex: 0,
          votes: new Map(),
          phaseStartedAt: Date.now(),
          phaseEndsAt: Date.now() + 90_000,
        };

        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'who:submit-answers',
      (
        payload: { roomCode?: string; playerToken?: string; answers?: string[] } | undefined,
        ack?: (res: ActionResult) => void,
      ) => {
        const check = verifyPlayer(payload?.roomCode, payload?.playerToken);
        if (!check.ok) {
          ack?.({ ok: false, error: check.error });
          return;
        }
        const rt = runtimes.get(check.room.code)?.whoSaid;
        if (!rt || rt.phase !== 'collecting') {
          ack?.({ ok: false, error: 'A fase de envio de respostas já foi encerrada.' });
          return;
        }
        const rawAnswers = Array.isArray(payload?.answers) ? payload.answers : [];
        const cleaned = rt.prompts.map((_, idx) => sanitizeText(rawAnswers[idx], 120));
        if (!cleaned.some((a) => a.length >= 2)) {
          ack?.({ ok: false, error: 'Escreva pelo menos uma resposta antes de enviar.' });
          return;
        }

        rt.submissions.set(check.player.id, cleaned);
        store.saveEntry(check.room.code, 'who_said', 'answers', check.player.id, cleaned);
        broadcastState(check.room.code);
        ack?.({ ok: true });
      },
    );

    on(
      'who:begin-voting',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.whoSaid;
        if (!rt || rt.phase !== 'collecting') {
          ack?.({ ok: false, error: 'Jogo não está na fase de coleta.' });
          return;
        }

        const players = store.listPlayers(auth.room.code);
        const cards: WhoSaidCardInternal[] = [];
        for (const [authorId, answers] of rt.submissions.entries()) {
          answers.forEach((answer, idx) => {
            if (answer.length >= 2) {
              cards.push({
                prompt: rt.prompts[idx] || rt.prompts[0],
                answer,
                authorId,
                suspects: pickSuspects(authorId, players, 4, cryptoRandom),
              });
            }
          });
        }

        if (cards.length === 0) {
          ack?.({ ok: false, error: 'Nenhuma resposta foi enviada ainda.' });
          return;
        }

        rt.deck = shuffleArray(cards);
        rt.currentCardIndex = 0;
        rt.phase = 'voting';
        rt.votes.clear();
        rt.reveal = undefined;
        rt.phaseStartedAt = Date.now();
        rt.phaseEndsAt = Date.now() + 20_000;

        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'who:vote',
      (
        payload: { roomCode?: string; playerToken?: string; suspectId?: string } | undefined,
        ack?: (res: ActionResult) => void,
      ) => {
        const check = verifyPlayer(payload?.roomCode, payload?.playerToken);
        if (!check.ok) {
          ack?.({ ok: false, error: check.error });
          return;
        }
        const rt = runtimes.get(check.room.code)?.whoSaid;
        if (!rt || rt.phase !== 'voting') {
          ack?.({ ok: false, error: 'Votação não está aberta.' });
          return;
        }
        const card = rt.deck[rt.currentCardIndex];
        const suspectId = typeof payload?.suspectId === 'string' ? payload.suspectId : '';
        if (!card || !card.suspects.some((s) => s.id === suspectId)) {
          ack?.({ ok: false, error: 'Suspeito inválido.' });
          return;
        }
        if (rt.votes.has(check.player.id)) {
          ack?.({ ok: false, error: 'Seu voto nesta rodada já foi registrado.' });
          return;
        }

        const elapsedMs = Date.now() - rt.phaseStartedAt;
        rt.votes.set(check.player.id, { suspectId, elapsedMs });
        store.saveEntry(check.room.code, 'who_said', `vote_${rt.currentCardIndex}`, check.player.id, {
          suspectId,
          elapsedMs,
        });
        broadcastState(check.room.code);
        ack?.({ ok: true });
      },
    );

    on(
      'who:reveal',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.whoSaid;
        if (!rt || rt.phase !== 'voting') {
          ack?.({ ok: false, error: 'Não há votação ativa para revelar.' });
          return;
        }

        const card = rt.deck[rt.currentCardIndex];
        const voteList = [...rt.votes.entries()].map(([voterId, v]) => ({
          voterId,
          suspectId: v.suspectId,
          elapsedMs: v.elapsedMs,
        }));

        const scored = scoreWhoSaidRound(card.authorId, voteList, 20_000);
        store.addScoreDeltas(auth.room.code, scored.deltas);

        const nonAuthorVotes = voteList.filter((v) => v.voterId !== card.authorId);
        const breakdown: WhoSaidVoteBreakdown[] = card.suspects.map((s) => ({
          suspectId: s.id,
          suspectName: s.name,
          suspectSquad: s.squad,
          votes: nonAuthorVotes.filter((v) => v.suspectId === s.id).length,
          isAuthor: s.id === card.authorId,
        }));

        const authorInfo = card.suspects.find((s) => s.id === card.authorId);
        rt.phase = 'reveal';
        rt.phaseEndsAt = null;
        rt.reveal = {
          authorId: card.authorId,
          authorName: authorInfo?.name || 'Colega',
          authorSquad: authorInfo?.squad || '',
          breakdown,
          correctRate: scored.correctRate,
          disguiseBonusAwarded: scored.disguiseBonusAwarded,
          deltas: scored.deltas,
        };

        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'who:next',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.whoSaid;
        if (!rt) {
          ack?.({ ok: false, error: 'Jogo não iniciado.' });
          return;
        }

        if (rt.currentCardIndex + 1 >= rt.deck.length) {
          rt.phase = 'podium';
          rt.phaseEndsAt = null;
        } else {
          rt.currentCardIndex += 1;
          rt.phase = 'voting';
          rt.votes.clear();
          rt.reveal = undefined;
          rt.phaseStartedAt = Date.now();
          rt.phaseEndsAt = Date.now() + 20_000;
        }

        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    // =========================================================================
    // GAME 2: DO DADO À DECISÃO
    // =========================================================================
    on(
      'data:start',
      (
        payload:
          | {
              roomCode?: string;
              hostPin?: string;
              roundCount?: number;
              customQuestions?: DataQuestion[];
            }
          | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }

        const validCustom = Array.isArray(payload?.customQuestions)
          ? payload.customQuestions.filter(
              (q) =>
                q &&
                typeof q.question === 'string' &&
                q.question.trim().length > 3 &&
                typeof q.answer === 'number' &&
                Number.isFinite(q.answer),
            )
          : [];

        const count = Math.max(1, Math.min(Number(payload?.roundCount) || 5, DEFAULT_DATA_QUESTIONS.length));
        const questions =
          validCustom.length > 0
            ? validCustom
            : shuffleArray([...DEFAULT_DATA_QUESTIONS]).slice(0, count);

        store.setActiveGame(auth.room.code, 'data_to_decision');
        store.clearGameEntries(auth.room.code, 'data_to_decision');

        const rt = getRuntime(auth.room.code);
        rt.whoSaid = null;
        rt.dataDecision = {
          phase: 'guessing',
          questions,
          roundIndex: 0,
          guesses: new Map(),
          rulerSlots: [],
          bets: new Map(),
          phaseEndsAt: Date.now() + 25_000,
        };

        const snapshot = broadcastState(auth.room.code)!;
        notifyAuthorStatus(auth.room.code);
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'data:guess',
      (
        payload: { roomCode?: string; playerToken?: string; value?: number } | undefined,
        ack?: (res: ActionResult) => void,
      ) => {
        const check = verifyPlayer(payload?.roomCode, payload?.playerToken);
        if (!check.ok) {
          ack?.({ ok: false, error: check.error });
          return;
        }
        const rt = runtimes.get(check.room.code)?.dataDecision;
        if (!rt || rt.phase !== 'guessing') {
          ack?.({ ok: false, error: 'Fase de palpites não está aberta.' });
          return;
        }
        const value = Number(payload?.value);
        if (!Number.isFinite(value)) {
          ack?.({ ok: false, error: 'Digite um número válido.' });
          return;
        }

        rt.guesses.set(check.player.id, { playerName: check.player.name, value });
        store.saveEntry(
          check.room.code,
          'data_to_decision',
          `guess_${rt.roundIndex}`,
          check.player.id,
          { value },
        );
        broadcastState(check.room.code);
        ack?.({ ok: true });
      },
    );

    on(
      'data:begin-betting',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.dataDecision;
        if (!rt || rt.phase !== 'guessing') {
          ack?.({ ok: false, error: 'Jogo não está na fase de palpites.' });
          return;
        }

        const guessList = [...rt.guesses.entries()].map(([playerId, g]) => ({
          playerId,
          playerName: g.playerName,
          value: g.value,
        }));
        rt.rulerSlots = buildRulerSlots(guessList);
        rt.bets.clear();
        rt.phase = 'betting';
        rt.phaseEndsAt = Date.now() + 25_000;

        const snapshot = broadcastState(auth.room.code)!;
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'data:bet',
      (
        payload:
          | {
              roomCode?: string;
              playerToken?: string;
              allocations?: Array<{ slotId: string; chips: number }>;
            }
          | undefined,
        ack?: (res: ActionResult) => void,
      ) => {
        const check = verifyPlayer(payload?.roomCode, payload?.playerToken);
        if (!check.ok) {
          ack?.({ ok: false, error: check.error });
          return;
        }
        const rt = runtimes.get(check.room.code)?.dataDecision;
        if (!rt || rt.phase !== 'betting') {
          ack?.({ ok: false, error: 'Fase de apostas não está aberta.' });
          return;
        }

        const raw = Array.isArray(payload?.allocations) ? payload.allocations : [];
        const validSlotIds = new Set(rt.rulerSlots.map((s) => s.id));
        const normalized: Array<{ slotId: string; chips: number }> = [];
        let totalChips = 0;

        for (const item of raw) {
          const chips = Math.floor(Number(item?.chips));
          if (!item || !validSlotIds.has(item.slotId) || !Number.isInteger(chips) || chips < 1) {
            ack?.({ ok: false, error: 'Aposta inválida.' });
            return;
          }
          totalChips += chips;
          normalized.push({ slotId: item.slotId, chips });
        }

        if (totalChips < 1 || totalChips > 2) {
          ack?.({ ok: false, error: 'Distribua entre 1 e 2 fichas na régua.' });
          return;
        }

        rt.bets.set(check.player.id, normalized);
        store.saveEntry(
          check.room.code,
          'data_to_decision',
          `bet_${rt.roundIndex}`,
          check.player.id,
          normalized,
        );
        broadcastState(check.room.code);
        ack?.({ ok: true });
      },
    );

    on(
      'data:reveal',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.dataDecision;
        if (!rt || rt.phase !== 'betting') {
          ack?.({ ok: false, error: 'Não há rodada de apostas para revelar.' });
          return;
        }

        const question = rt.questions[rt.roundIndex];
        const allBets: BetInput[] = [];
        for (const [playerId, allocs] of rt.bets.entries()) {
          for (const a of allocs) {
            allBets.push({ playerId, slotId: a.slotId, chips: a.chips });
          }
        }

        const scored = scoreDataDecisionRound(rt.rulerSlots, question.answer, allBets);
        store.addScoreDeltas(auth.room.code, scored.deltas);

        rt.phase = 'reveal';
        rt.phaseEndsAt = null;
        rt.reveal = {
          trueAnswer: question.answer,
          source: question.source,
          winningSlotId: scored.winningSlotId,
          allOverWon: scored.allOverWon,
          deltas: scored.deltas,
        };

        const snapshot = broadcastState(auth.room.code)!;
        ack?.({ ok: true, data: snapshot });
      },
    );

    on(
      'data:next',
      (
        payload: { roomCode?: string; hostPin?: string } | undefined,
        ack?: (res: ActionResult<RoomSnapshot>) => void,
      ) => {
        const auth = verifyHost(socket, payload?.roomCode, payload?.hostPin);
        if (!auth.ok) {
          ack?.({ ok: false, error: auth.error });
          return;
        }
        const rt = runtimes.get(auth.room.code)?.dataDecision;
        if (!rt) {
          ack?.({ ok: false, error: 'Jogo não iniciado.' });
          return;
        }

        if (rt.roundIndex + 1 >= rt.questions.length) {
          rt.phase = 'podium';
          rt.phaseEndsAt = null;
        } else {
          rt.roundIndex += 1;
          rt.phase = 'guessing';
          rt.guesses.clear();
          rt.bets.clear();
          rt.rulerSlots = [];
          rt.reveal = undefined;
          rt.phaseEndsAt = Date.now() + 25_000;
        }

        const snapshot = broadcastState(auth.room.code)!;
        ack?.({ ok: true, data: snapshot });
      },
    );

    socket.on('disconnect', () => {
      const prevRoom = untrackSocket(socket);
      if (prevRoom) broadcastState(prevRoom);
    });
  });
}
