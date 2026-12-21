import { describe, expect, it } from 'vitest';
import {
  ALL_OVER_SLOT_ID,
  DEFAULT_DATA_QUESTIONS,
  buildRulerSlots,
  resolveRulerWinner,
  scoreDataDecisionRound,
} from '../shared/dataDecision.js';

describe('shared/dataDecision pure rules', () => {
  it('provides at least 12 curated questions with numeric answers and sources', () => {
    expect(DEFAULT_DATA_QUESTIONS.length).toBeGreaterThanOrEqual(12);
    for (const q of DEFAULT_DATA_QUESTIONS) {
      expect(typeof q.answer).toBe('number');
      expect(Number.isFinite(q.answer)).toBe(true);
      expect(q.question.length).toBeGreaterThan(10);
      expect(q.source.length).toBeGreaterThan(2);
    }
  });

  it('sorts guesses ascending, groups identical ties into one slot, and prepends ALL_OVER', () => {
    const slots = buildRulerSlots([
      { playerId: 'p1', playerName: 'Ana', value: 1971 },
      { playerId: 'p2', playerName: 'Bruno', value: 1969 },
      { playerId: 'p3', playerName: 'Carla', value: 1971 },
      { playerId: 'p4', playerName: 'Diego', value: 1985 },
    ]);

    expect(slots).toHaveLength(4);
    expect(slots[0]).toEqual({
      id: ALL_OVER_SLOT_ID,
      isAllOver: true,
      value: null,
      authors: [],
    });
    expect(slots[1].value).toBe(1969);
    expect(slots[2].value).toBe(1971);
    expect(slots[2].authors).toHaveLength(2);
    expect(slots[3].value).toBe(1985);
  });

  it('selects closest guess <= trueAnswer and pays tied authors + bettors', () => {
    const slots = buildRulerSlots([
      { playerId: 'p1', playerName: 'Ana', value: 150 },
      { playerId: 'p2', playerName: 'Bruno', value: 175 },
      { playerId: 'p3', playerName: 'Carla', value: 175 },
      { playerId: 'p4', playerName: 'Diego', value: 210 },
    ]);

    const resolved = resolveRulerWinner(slots, 175);
    expect(resolved.allOverWon).toBe(false);
    expect(resolved.winningAuthorIds).toEqual(['p2', 'p3']);

    const scored = scoreDataDecisionRound(slots, 175, [
      { playerId: 'p1', slotId: resolved.winningSlotId, chips: 2 },
      { playerId: 'p2', slotId: resolved.winningSlotId, chips: 1 },
      { playerId: 'p4', slotId: slots[3].id, chips: 2 },
    ]);

    expect(scored.allOverWon).toBe(false);
    expect(scored.deltas['p1']).toBe(200); // 2 chips * 100
    expect(scored.deltas['p2']).toBe(250); // 150 author + 100 chip
    expect(scored.deltas['p3']).toBe(150); // 150 tied author
    expect(scored.deltas['p4']).toBeUndefined();
  });

  it('awards ALL_OVER (+150 per chip) when every guess exceeds the true answer', () => {
    const slots = buildRulerSlots([
      { playerId: 'p1', playerName: 'Ana', value: 500 },
      { playerId: 'p2', playerName: 'Bruno', value: 800 },
    ]);

    const scored = scoreDataDecisionRound(slots, 300, [
      { playerId: 'p1', slotId: ALL_OVER_SLOT_ID, chips: 2 },
      { playerId: 'p2', slotId: slots[1].id, chips: 2 },
    ]);

    expect(scored.allOverWon).toBe(true);
    expect(scored.winningSlotId).toBe(ALL_OVER_SLOT_ID);
    expect(scored.deltas['p1']).toBe(300); // 2 chips * 150
    expect(scored.deltas['p2']).toBeUndefined();
  });
});
