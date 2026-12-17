export type GameId = 'eliminate' | 'tod';
export type Phase = 'setup' | 'ready' | 'spinning' | 'result' | 'winner' | 'picked' | 'prompt';
export type PromptKind = 'truth' | 'dare';

export interface Player { id: number; name: string; out: boolean }
export interface Spin { id: number; targetId: number; turns: number; jitter: number }
export interface Prompt { kind: PromptKind; index?: number; text?: string; custom?: boolean }
export interface LogEntry { name: string; kind: PromptKind | 'out'; result?: 'done' | 'skip' | 'next' }

export interface GameState {
  v: 1;
  game: GameId;
  phase: Phase;
  players: Player[];
  nextId: number;
  spin: Spin | null;
  spinCount: number;
  selectedId: number | null;
  prompt: Prompt | null;
  used: { truth: string[]; dare: string[] };
  rounds: number;
  log: LogEntry[];
  eliminated: number[];
  winnerId: number | null;
  sessionId: string;
  startedAt: number;
}

export type Action =
  | { type: 'add'; name: string }
  | { type: 'remove'; id: number }
  | { type: 'rename'; id: number; name: string }
  | { type: 'start' }
  | { type: 'edit' }
  | { type: 'spin' }
  | { type: 'spinEnd'; spinId: number }
  | { type: 'continue' }
  | { type: 'choose'; kind: PromptKind; pool: { builtin: number; custom: string[] } }
  | { type: 'resolve'; result: 'done' | 'skip' | 'next'; spinAgain?: boolean }
  | { type: 'restart' }
  | { type: 'toSetup' };

export type EngineError =
  | 'empty' | 'tooLong' | 'duplicate' | 'tooMany' | 'locked' | 'notFound' | 'badPhase'
  | 'notEnough' | 'stale' | 'badAction' | 'emptyPool';

export interface GameConfig { id: GameId; minPlayers: number; editablePhases: Phase[]; eliminates: boolean }

export const MAX_PLAYERS: number;
export const MAX_NAME_LENGTH: number;
export const MIN_PLAYERS: number;
export const MAX_CUSTOM_PROMPT_LENGTH: number;
export const GAMES: Record<GameId, GameConfig>;
export const GAME_IDS: GameId[];
export function secureRandom(): number;
export function randomInt(n: number, rng?: () => number): number;
export function normalizeName(name: unknown): string;
export function validateName(players: Player[], name: string, exceptId?: number | null): EngineError | null;
export function activePlayers(state: Pick<GameState, 'players'>): Player[];
export function createGame(game: GameId, names?: string[], rng?: () => number): GameState;
export function targetRotation(current: number, index: number, count: number, turns: number, jitter: number): number;
export function sectorAtPointer(rotation: number, count: number): number;
export function reduce(state: GameState, action: Action, rng?: () => number): { state: GameState; error: EngineError | null };
export function isValidState(s: unknown): s is GameState;
