import type { SuspectOption } from './protocol.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_WHO_SAID_PROMPTS: readonly string[] = [
  'Uma habilidade ou hobby que quase ninguém do time sabe que eu tenho',
  'O lugar mais inusitado de onde já trabalhei remoto',
  'Uma mania ou ritual que faço todo dia antes de começar o expediente',
  'Se eu não trabalhasse com tecnologia, provavelmente eu seria...',
  'Uma comida que quase todo mundo ama, mas eu não suporto (ou vice-versa)',
  'A maior gafe leve ou momento engraçado que já vivi em uma reunião online',
] as const;

export function generateRoomCode(randomFn: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(randomFn() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function shuffle<T>(items: T[], randomFn: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Picks up to `count` suspects (default 4), always including the real author
 * and prioritizing decoys from different squads so cross-squad teams stay engaged.
 */
export function pickSuspects(
  authorId: string,
  players: Array<{ id: string; name: string; squad?: string }>,
  count = 4,
  randomFn: () => number = Math.random,
): SuspectOption[] {
  const author = players.find((p) => p.id === authorId);
  if (!author) return [];

  const authorSquad = (author.squad || '').trim().toLowerCase();
  const others = players.filter((p) => p.id !== authorId);

  const differentSquad = shuffle(
    others.filter((p) => (p.squad || '').trim().toLowerCase() !== authorSquad),
    randomFn,
  );
  const sameSquad = shuffle(
    others.filter((p) => (p.squad || '').trim().toLowerCase() === authorSquad),
    randomFn,
  );

  const decoys = [...differentSquad, ...sameSquad].slice(0, Math.max(0, count - 1));
  const combined: SuspectOption[] = [author, ...decoys].map((p) => ({
    id: p.id,
    name: p.name,
    squad: p.squad || '',
  }));

  return shuffle(combined, randomFn);
}

export interface WhoSaidVoteInput {
  voterId: string;
  suspectId: string;
  elapsedMs: number;
}

export function scoreWhoSaidRound(
  authorId: string,
  votes: WhoSaidVoteInput[],
  totalDurationMs: number,
): {
  deltas: Record<string, number>;
  correctRate: number;
  disguiseBonusAwarded: boolean;
} {
  const deltas: Record<string, number> = {};
  const nonAuthorVotes = votes.filter((v) => v.voterId !== authorId);

  let correctCount = 0;
  for (const vote of nonAuthorVotes) {
    if (vote.suspectId === authorId) {
      correctCount++;
      const clampedElapsed = Math.max(0, Math.min(vote.elapsedMs, totalDurationMs));
      const speedRatio = totalDurationMs > 0 ? 1 - clampedElapsed / totalDurationMs : 0;
      const speedBonus = Math.round(speedRatio * 30);
      deltas[vote.voterId] = 100 + speedBonus;
    }
  }

  const correctRate = nonAuthorVotes.length > 0 ? correctCount / nonAuthorVotes.length : 0;
  const disguiseBonusAwarded = nonAuthorVotes.length > 0 && correctRate < 0.35;

  if (disguiseBonusAwarded) {
    deltas[authorId] = (deltas[authorId] || 0) + 50;
  }

  return { deltas, correctRate, disguiseBonusAwarded };
}
