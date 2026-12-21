import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WHO_SAID_PROMPTS,
  generateRoomCode,
  pickSuspects,
  scoreWhoSaidRound,
} from '../shared/whoSaid.js';

describe('shared/whoSaid pure rules', () => {
  it('provides curated cross-squad prompts and clean 6-char room codes', () => {
    expect(DEFAULT_WHO_SAID_PROMPTS.length).toBeGreaterThanOrEqual(5);
    expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it('always includes the real author in 4 suspects and prioritizes different squads', () => {
    const players = [
      { id: 'p1', name: 'Ana', squad: 'Interno' },
      { id: 'p2', name: 'Bruno', squad: 'Interno' },
      { id: 'p3', name: 'Carla', squad: 'Cliente Alpha' },
      { id: 'p4', name: 'Diego', squad: 'Cliente Beta' },
      { id: 'p5', name: 'Elena', squad: 'Cliente Gamma' },
    ];

    const suspects = pickSuspects('p1', players, 4, () => 0.1);
    expect(suspects).toHaveLength(4);
    expect(suspects.some((s) => s.id === 'p1')).toBe(true);
    // All 3 decoys should come from different squads before picking same-squad Bruno
    expect(suspects.some((s) => s.id === 'p2')).toBe(false);
  });

  it('handles small rooms with fewer than 4 players gracefully', () => {
    const players = [
      { id: 'p1', name: 'Ana', squad: 'Interno' },
      { id: 'p2', name: 'Bruno', squad: 'Cliente A' },
    ];
    const suspects = pickSuspects('p1', players, 4);
    expect(suspects).toHaveLength(2);
    expect(suspects.some((s) => s.id === 'p1')).toBe(true);
  });

  it('scores voters with speed bonus, blocks author self-scoring, and awards disguise bonus under 35%', () => {
    // 1 of 4 non-author voters correct -> 25% (<35%) -> disguise bonus awarded
    const result = scoreWhoSaidRound(
      'author',
      [
        { voterId: 'author', suspectId: 'author', elapsedMs: 1000 }, // ignored (bluff only)
        { voterId: 'v1', suspectId: 'author', elapsedMs: 2000 }, // fast correct
        { voterId: 'v2', suspectId: 'other1', elapsedMs: 3000 },
        { voterId: 'v3', suspectId: 'other2', elapsedMs: 5000 },
        { voterId: 'v4', suspectId: 'other1', elapsedMs: 9000 },
      ],
      20_000,
    );

    expect(result.correctRate).toBeCloseTo(0.25);
    expect(result.disguiseBonusAwarded).toBe(true);
    expect(result.deltas['author']).toBe(50);
    expect(result.deltas['v1']).toBeGreaterThanOrEqual(120);
    expect(result.deltas['v1']).toBeLessThanOrEqual(130);
    expect(result.deltas['v2']).toBeUndefined();
  });

  it('does not award disguise bonus when >= 35% guess correctly', () => {
    const result = scoreWhoSaidRound(
      'author',
      [
        { voterId: 'v1', suspectId: 'author', elapsedMs: 10_000 },
        { voterId: 'v2', suspectId: 'other1', elapsedMs: 10_000 },
      ],
      20_000,
    );

    expect(result.correctRate).toBeCloseTo(0.5);
    expect(result.disguiseBonusAwarded).toBe(false);
    expect(result.deltas['author']).toBeUndefined();
    expect(result.deltas['v1']).toBe(115);
  });
});
