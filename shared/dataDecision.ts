import type { DataQuestion, RulerSlot } from './protocol.js';

export const ALL_OVER_SLOT_ID = 'all_over';

export const DEFAULT_DATA_QUESTIONS: readonly DataQuestion[] = [
  {
    id: 'first-email',
    question: 'Em que ano foi enviado o primeiro e-mail em rede da história (por Ray Tomlinson)?',
    answer: 1971,
    unit: 'ano',
    source: 'ARPANET / Ray Tomlinson',
  },
  {
    id: 'gpt3-params',
    question: 'Quantos bilhões de parâmetros tinha o modelo GPT-3 lançado pela OpenAI?',
    answer: 175,
    unit: 'bilhões',
    source: 'OpenAI (2020)',
  },
  {
    id: 'brazil-coffee',
    question: 'Aproximadamente quantos litros de café cada brasileiro consome em média por ano?',
    answer: 81,
    unit: 'litros/ano',
    source: 'ABIC',
  },
  {
    id: 'iphone-launch',
    question: 'Em que ano Steve Jobs apresentou o primeiro iPhone ao mundo?',
    answer: 2007,
    unit: 'ano',
    source: 'Macworld 2007',
  },
  {
    id: 'brazil-municipalities',
    question: 'Quantos municípios existem oficialmente no Brasil?',
    answer: 5570,
    unit: 'municípios',
    source: 'IBGE',
  },
  {
    id: 'apollo-ram',
    question: 'Quantos kilobytes (KB) de memória RAM tinha o computador de bordo da Apollo 11?',
    answer: 4,
    unit: 'KB',
    source: 'NASA AGC (2048 words)',
  },
  {
    id: 'linux-year',
    question: 'Em que ano Linus Torvalds publicou a primeira versão do kernel Linux?',
    answer: 1991,
    unit: 'ano',
    source: 'Usenet comp.os.minix',
  },
  {
    id: 'python-year',
    question: 'Em que ano Guido van Rossum lançou a primeira versão pública do Python (0.9.0)?',
    answer: 1991,
    unit: 'ano',
    source: 'Python Software Foundation',
  },
  {
    id: 'earth-circumference',
    question: 'Qual é a circunferência aproximada da Terra na linha do Equador, em quilômetros?',
    answer: 40075,
    unit: 'km',
    source: 'NASA Earth Fact Sheet',
  },
  {
    id: 'http-teapot',
    question: 'Qual é o código de status HTTP oficial para "I\'m a teapot"?',
    answer: 418,
    unit: 'código HTTP',
    source: 'RFC 2324',
  },
  {
    id: 'christ-redeemer-height',
    question: 'Qual é a altura total do Cristo Redentor (estátua + pedestal) no Rio de Janeiro, em metros?',
    answer: 38,
    unit: 'metros',
    source: 'Santuário Cristo Redentor',
  },
  {
    id: 'transformer-paper',
    question: 'Em que ano foi publicado o artigo "Attention Is All You Need", base dos LLMs modernos?',
    answer: 2017,
    unit: 'ano',
    source: 'Google Research / NeurIPS 2017',
  },
  {
    id: 'human-bones',
    question: 'Quantos ossos tem o corpo humano adulto?',
    answer: 206,
    unit: 'ossos',
    source: 'Anatomia Humana',
  },
  {
    id: 'world-cup-brazil',
    question: 'Em que ano o Brasil conquistou seu primeiro título de Copa do Mundo de Futebol?',
    answer: 1958,
    unit: 'ano',
    source: 'FIFA (Suécia 1958)',
  },
] as const;

export interface GuessInput {
  playerId: string;
  playerName: string;
  value: number;
}

export interface BetInput {
  playerId: string;
  slotId: string;
  chips: number;
}

export function buildRulerSlots(guesses: GuessInput[]): RulerSlot[] {
  const grouped = new Map<number, Array<{ playerId: string; playerName: string }>>();

  for (const g of guesses) {
    if (!Number.isFinite(g.value)) continue;
    const normalized = Math.round(g.value * 100) / 100;
    const list = grouped.get(normalized) ?? [];
    if (!list.some((a) => a.playerId === g.playerId)) {
      list.push({ playerId: g.playerId, playerName: g.playerName });
    }
    grouped.set(normalized, list);
  }

  const sortedValues = [...grouped.keys()].sort((a, b) => a - b);

  const slots: RulerSlot[] = [
    {
      id: ALL_OVER_SLOT_ID,
      isAllOver: true,
      value: null,
      authors: [],
    },
  ];

  sortedValues.forEach((value, idx) => {
    slots.push({
      id: `slot_${idx}`,
      isAllOver: false,
      value,
      authors: grouped.get(value)!,
    });
  });

  return slots;
}

export function resolveRulerWinner(
  slots: RulerSlot[],
  trueAnswer: number,
): {
  winningSlotId: string;
  winningAuthorIds: string[];
  allOverWon: boolean;
} {
  let bestSlot: RulerSlot | null = null;
  for (const slot of slots) {
    if (slot.isAllOver || slot.value === null) continue;
    if (slot.value <= trueAnswer) {
      if (!bestSlot || (bestSlot.value !== null && slot.value > bestSlot.value)) {
        bestSlot = slot;
      }
    }
  }

  if (!bestSlot) {
    return {
      winningSlotId: ALL_OVER_SLOT_ID,
      winningAuthorIds: [],
      allOverWon: true,
    };
  }

  return {
    winningSlotId: bestSlot.id,
    winningAuthorIds: bestSlot.authors.map((a) => a.playerId),
    allOverWon: false,
  };
}

export function scoreDataDecisionRound(
  slots: RulerSlot[],
  trueAnswer: number,
  bets: BetInput[],
): {
  winningSlotId: string;
  deltas: Record<string, number>;
  allOverWon: boolean;
} {
  const { winningSlotId, winningAuthorIds, allOverWon } = resolveRulerWinner(slots, trueAnswer);
  const deltas: Record<string, number> = {};

  for (const authorId of winningAuthorIds) {
    deltas[authorId] = (deltas[authorId] || 0) + 150;
  }

  const chipPayout = allOverWon ? 150 : 100;
  for (const bet of bets) {
    if (bet.slotId === winningSlotId && bet.chips > 0) {
      deltas[bet.playerId] = (deltas[bet.playerId] || 0) + bet.chips * chipPayout;
    }
  }

  return { winningSlotId, deltas, allOverWon };
}
