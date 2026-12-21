import { afterEach, describe, expect, it } from 'vitest';
import { SqlitePartyStore } from '../server/db.js';

describe('server/db SqlitePartyStore', () => {
  let store: SqlitePartyStore;

  afterEach(() => {
    store?.close();
  });

  it('creates rooms, updates active game mode, and keeps player scores across token reconnects', () => {
    store = new SqlitePartyStore(':memory:');
    const room = store.createRoom('BRNT26', '2026');
    expect(room.code).toBe('BRNT26');
    expect(room.activeGame).toBe('hub');

    const p1 = store.upsertPlayer('BRNT26', 'tok-1', 'Ana', 'Interno');
    store.addScoreDeltas('BRNT26', { [p1.id]: 150 });

    const reconnected = store.upsertPlayer('BRNT26', 'tok-1', 'Ana Clara', 'Cliente X');
    expect(reconnected.id).toBe(p1.id);
    expect(reconnected.score).toBe(150);
    expect(reconnected.squad).toBe('Cliente X');
    expect(store.listPlayers('BRNT26')).toHaveLength(1);

    store.setActiveGame('BRNT26', 'who_said');
    expect(store.getRoom('BRNT26')?.activeGame).toBe('who_said');
  });

  it('resets scores atomically and stores round submissions idempotently', () => {
    store = new SqlitePartyStore(':memory:');
    store.createRoom('BRNT26', '2026');
    const p1 = store.upsertPlayer('BRNT26', 'tok-1', 'Ana', 'Interno');
    const p2 = store.upsertPlayer('BRNT26', 'tok-2', 'Bruno', 'Cliente A');

    store.addScoreDeltas('BRNT26', { [p1.id]: 200, [p2.id]: 100 });
    expect(store.listPlayers('BRNT26').map((p) => p.score)).toEqual([200, 100]);

    store.saveEntry('BRNT26', 'who_said', 'answers', p1.id, { answers: ['Toco violão'] });
    store.saveEntry('BRNT26', 'who_said', 'answers', p1.id, { answers: ['Toco bateria'] });
    const entries = store.listEntries('BRNT26', 'who_said', 'answers');
    expect(entries).toHaveLength(1);
    expect(entries[0].payload).toEqual({ answers: ['Toco bateria'] });

    store.resetScores('BRNT26');
    expect(store.listPlayers('BRNT26').map((p) => p.score)).toEqual([0, 0]);
  });
});
