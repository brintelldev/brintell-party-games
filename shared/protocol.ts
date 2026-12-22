export type GameMode = 'hub' | 'who_said' | 'data_to_decision';

export type WhoSaidPhase = 'collecting' | 'voting' | 'reveal' | 'podium';

export type DataDecisionPhase = 'guessing' | 'betting' | 'reveal' | 'podium';

export interface PlayerInfo {
  id: string;
  name: string;
  squad: string;
  score: number;
  connected: boolean;
}

export interface SuspectOption {
  id: string;
  name: string;
  squad: string;
}

export interface WhoSaidPromptState {
  prompts: string[];
  submittedPlayerIds: string[];
}

export interface WhoSaidVoteBreakdown {
  suspectId: string;
  suspectName: string;
  suspectSquad: string;
  votes: number;
  isAuthor: boolean;
}

export interface WhoSaidState {
  phase: WhoSaidPhase;
  prompts: string[];
  submittedPlayerIds: string[];
  totalCards: number;
  currentCardIndex: number;
  currentPrompt: string;
  currentAnswer: string;
  suspects: SuspectOption[];
  votedPlayerIds: string[];
  /** Only populated during reveal phase */
  reveal?: {
    authorId: string;
    authorName: string;
    authorSquad: string;
    breakdown: WhoSaidVoteBreakdown[];
    correctRate: number;
    disguiseBonusAwarded: boolean;
    deltas: Record<string, number>;
  };
  phaseEndsAt: number | null;
}

export interface DataQuestion {
  id: string;
  question: string;
  answer: number;
  unit: string;
  source: string;
}

export interface RulerSlot {
  id: string;
  isAllOver: boolean;
  value: number | null;
  authors: Array<{ playerId: string; playerName: string }>;
}

export interface DataDecisionState {
  phase: DataDecisionPhase;
  totalRounds: number;
  roundIndex: number;
  questionText: string;
  unit: string;
  guessedPlayerIds: string[];
  betPlayerIds: string[];
  rulerSlots: RulerSlot[];
  /** Total chips placed per slotId (visible live during betting/reveal) */
  slotChipCounts: Record<string, number>;
  reveal?: {
    trueAnswer: number;
    source: string;
    winningSlotId: string;
    allOverWon: boolean;
    deltas: Record<string, number>;
  };
  phaseEndsAt: number | null;
}

export interface RoomSnapshot {
  code: string;
  activeGame: GameMode;
  players: PlayerInfo[];
  whoSaid: WhoSaidState | null;
  dataDecision: DataDecisionState | null;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  /** PIN attempts temporarily blocked: keep the saved host session */
  locked?: boolean;
  data?: T;
}

export interface CreateRoomResponse {
  room: RoomSnapshot;
  hostPin: string;
}

export interface JoinRoomResponse {
  room: RoomSnapshot;
  playerId: string;
  playerToken: string;
  playerName: string;
  squad: string;
  /** True if this player is the author of the currently active Who Said card */
  isCurrentAuthor?: boolean;
}
