export type GameId = 'eliminate' | 'tod' | 'mafia';
export type Phase =
  | 'setup' | 'ready' | 'spinning' | 'result' | 'winner' | 'picked' | 'prompt'
  // Mafia
  | 'reveal' | 'night' | 'morning' | 'day' | 'vote' | 'voteResult' | 'over';

export type MafiaRole = 'civilian' | 'mafia' | 'don' | 'doctor' | 'detective';
export type NightStep = 'mafia' | 'don' | 'doctor' | 'detective';
export interface MafiaCheck { by: 'don' | 'detective'; night: number; targetId: number; result: boolean }
export interface MafiaNight {
  step: NightStep | null;
  kill: number | null;
  mafiaVotes: Record<string, number>;
  donCheck: number | null;
  heal: number | null;
  check: number | null;
}
export interface MafiaHistoryEntry {
  night: number;
  kill: number | null;
  heal: number | null;
  saved: boolean;
  killedId: number | null;
  donCheck: { targetId: number; result: boolean } | null;
  check: { targetId: number; result: boolean } | null;
  voteOutId: number | null;
  tally: Record<string, number> | null;
  voted: boolean;
}
export type PromptKind = 'truth' | 'dare';

export interface Player { id: number; name: string; out: boolean; role?: MafiaRole | null; uid?: number }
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
  // ----- Mafia only -----
  mode?: 'host' | 'online';
  hostUid?: number | null;
  options?: { revealRoles: boolean; discussionSec: number };
  round?: number;
  night?: MafiaNight | null;
  morning?: { killedId: number | null } | null;
  day?: { endsAt: number | null; votes: Record<string, number | null> } | null;
  lastVote?: { outId: number | null; tally: Record<string, number> | null } | null;
  lastSelfHeal?: boolean;
  checks?: MafiaCheck[];
  history?: MafiaHistoryEntry[];
  winner?: 'town' | 'mafia' | null;
  reveal?: { index: number; shown: boolean };
  ready?: number[];
  /** Online view only: who I am in this game. */
  me?: { id: number; role: MafiaRole | null; out: boolean; pending: boolean } | null;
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
  | { type: 'toSetup' }
  // Mafia
  | { type: 'setOption'; revealRoles?: boolean; discussionSec?: number }
  | { type: 'revealShow' }
  | { type: 'revealNext' }
  | { type: 'ready' }
  | { type: 'pick'; targetId: number }
  | { type: 'nightNext' }
  | { type: 'nightAct'; kind: 'kill' | 'donCheck' | 'heal' | 'check'; targetId: number }
  | { type: 'toDay' }
  | { type: 'startVote' }
  | { type: 'vote'; targetId: number | null }
  | { type: 'voteResolve'; tally?: Record<string, number>; outId?: number | null }
  | { type: 'nextNight' }
  | { type: 'forceAdvance' };

export type EngineError =
  | 'empty' | 'tooLong' | 'duplicate' | 'tooMany' | 'locked' | 'notFound' | 'badPhase'
  | 'notEnough' | 'stale' | 'badAction' | 'emptyPool'
  | 'notEnoughMafia' | 'tooManyMafia' | 'hostOnly' | 'badTarget' | 'selfHealTwice' | 'needTarget'
  | 'roleOut' | 'notYourRole' | 'spectator' | 'notPlayer';

export interface GameConfig { id: GameId; minPlayers: number; maxPlayers?: number; editablePhases: Phase[]; eliminates: boolean; hiddenInfo?: boolean }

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
export function createGame(game: GameId, names?: string[], rng?: () => number, opts?: { mode?: 'host' | 'online'; hostUid?: number | null }): GameState;
export function targetRotation(current: number, index: number, count: number, turns: number, jitter: number): number;
export function sectorAtPointer(rotation: number, count: number): number;
export function reduce(state: GameState, action: Action, rng?: () => number): { state: GameState; error: EngineError | null };
export function isValidState(s: unknown): s is GameState;

// ----- Mafia -----
export const MAFIA_MIN_PLAYERS: number;
export const MAFIA_MAX_PLAYERS: number;
export const NIGHT_ORDER: NightStep[];
export function isMafiaRole(role: MafiaRole | null | undefined): boolean;
export function rolesForPlayers(n: number): MafiaRole[];
export function roleCounts(n: number): Partial<Record<MafiaRole, number>>;
export function nightSteps(state: GameState): NightStep[];
export function checkWinner(players: Pick<Player, 'role' | 'out'>[]): 'town' | 'mafia' | null;
export function playerByUid(state: GameState, uid: number | null | undefined): Player | null;
export function viewFor(state: GameState, uid: number): GameState;
