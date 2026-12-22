/**
 * Spin Bot — shared game engine.
 *
 * Pure, deterministic (given an rng) reducer used by BOTH the Mini App (local games)
 * and the backend (multiplayer rooms, where the server is the source of truth
 * for every random decision). Keeping a single engine guarantees that local and
 * online games behave identically.
 *
 * Adding a new game: register it in GAMES below and handle its phases in reduce().
 */

import { createMafia, reduceMafia, MAFIA_MIN_PLAYERS, MAFIA_MAX_PLAYERS } from './mafia.js';

export * from './mafia.js';

export const MAX_PLAYERS = 24;
export const MAX_NAME_LENGTH = 24;
export const MIN_PLAYERS = 2;
export const MAX_CUSTOM_PROMPT_LENGTH = 200;

/** Registry of available games. New games plug in here. */
export const GAMES = {
  eliminate: {
    id: 'eliminate',
    minPlayers: MIN_PLAYERS,
    /** Players may be edited only before the first spin. */
    editablePhases: ['setup'],
    eliminates: true,
  },
  tod: {
    id: 'tod',
    minPlayers: MIN_PLAYERS,
    /** Truth or Dare: players can join/leave between rounds. */
    editablePhases: ['setup', 'ready'],
    eliminates: false,
  },
  mafia: {
    id: 'mafia',
    minPlayers: MAFIA_MIN_PLAYERS,
    maxPlayers: MAFIA_MAX_PLAYERS,
    /** Own reducer in mafia.js; players can be edited only before roles are dealt. */
    editablePhases: ['setup'],
    eliminates: true,
    hiddenInfo: true,
  },
};

export const GAME_IDS = Object.keys(GAMES);

/** Cryptographically strong rng in [0, 1). Works in browsers and Node >= 19. */
export function secureRandom() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 4294967296;
}

/** Unbiased integer in [0, n). */
export function randomInt(n, rng = secureRandom) {
  if (!Number.isInteger(n) || n <= 0) throw new Error('randomInt: n must be a positive integer');
  const r = rng();
  const i = Math.floor(r * n);
  return i >= n ? n - 1 : i;
}

export function normalizeName(name) {
  return String(name ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validate a player name. Returns null when OK or an error code:
 * 'empty' | 'tooLong' | 'duplicate' | 'tooMany'
 */
export function validateName(players, rawName, exceptId = null) {
  const name = normalizeName(rawName);
  if (!name) return 'empty';
  if (name.length > MAX_NAME_LENGTH) return 'tooLong';
  const lower = name.toLocaleLowerCase();
  if (players.some((p) => p.id !== exceptId && p.name.toLocaleLowerCase() === lower)) return 'duplicate';
  if (exceptId === null && players.length >= MAX_PLAYERS) return 'tooMany';
  return null;
}

export function activePlayers(state) {
  return state.players.filter((p) => !p.out);
}

function makeSessionId(rng) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i++) s += alphabet[randomInt(alphabet.length, rng)];
  return s;
}

/** Create a fresh game state. `opts` is used by Mafia: { mode: 'host' | 'online', hostUid }. */
export function createGame(game, names = [], rng = secureRandom, opts = {}) {
  if (!GAMES[game]) throw new Error(`Unknown game: ${game}`);
  if (game === 'mafia') return createMafia(names, rng, opts);
  let state = {
    v: 1,
    game,
    phase: 'setup',
    players: [],
    nextId: 1,
    spin: null,
    spinCount: 0,
    selectedId: null,
    prompt: null,
    used: { truth: [], dare: [] },
    rounds: 0,
    log: [],
    eliminated: [],
    winnerId: null,
    sessionId: makeSessionId(rng),
    startedAt: Date.now(),
  };
  for (const n of names) {
    const r = reduce(state, { type: 'add', name: n }, rng);
    if (!r.error) state = r.state;
  }
  return state;
}

/**
 * Compute the final wheel rotation (degrees, clockwise) so that the pointer at the
 * top lands on sector `index` at `jitter` (0..1) of its width.
 * Sector i covers wheel angles [i*s, (i+1)*s) measured clockwise from the top.
 */
export function targetRotation(currentRotation, index, count, turns, jitter) {
  const s = 360 / count;
  const desired = (index + jitter) * s; // wheel angle that must sit under the pointer
  const want = mod(-desired, 360);
  const delta = mod(want - mod(currentRotation, 360), 360);
  return currentRotation + turns * 360 + delta;
}

/** Index of the sector currently under the top pointer for a given rotation. */
export function sectorAtPointer(rotation, count) {
  const s = 360 / count;
  const angle = mod(-rotation, 360);
  return Math.min(count - 1, Math.floor(angle / s));
}

function mod(a, n) {
  return ((a % n) + n) % n;
}

function canEditPlayers(state) {
  return GAMES[state.game].editablePhases.includes(state.phase);
}

function fail(state, error) {
  return { state, error };
}

function ok(state) {
  return { state, error: null };
}

/**
 * Pick a prompt from a pool without repeating until the pool is exhausted.
 * pool = { builtin: number, custom: string[] }
 */
function pickPrompt(state, kind, pool, rng) {
  const builtin = Math.max(0, Math.min(1000, Number(pool?.builtin) || 0));
  const custom = Array.isArray(pool?.custom)
    ? pool.custom
        .map((t) => normalizeName(t).slice(0, MAX_CUSTOM_PROMPT_LENGTH))
        .filter(Boolean)
        .slice(0, 500)
    : [];
  const keys = [];
  for (let i = 0; i < builtin; i++) keys.push(`b${i}`);
  for (const t of custom) keys.push(`c:${t}`);
  if (keys.length === 0) return { used: state.used[kind], prompt: null };
  let used = state.used[kind].filter((k) => keys.includes(k));
  let available = keys.filter((k) => !used.includes(k));
  if (available.length === 0) {
    used = [];
    available = keys;
  }
  const key = available[randomInt(available.length, rng)];
  used = [...used, key];
  const prompt = key.startsWith('b')
    ? { kind, index: Number(key.slice(1)) }
    : { kind, text: key.slice(2), custom: true };
  return { used, prompt };
}

/**
 * The reducer. Returns { state, error }. Never mutates the input state.
 */
export function reduce(state, action, rng = secureRandom) {
  if (!action || typeof action.type !== 'string') return fail(state, 'badAction');
  if (state.game === 'mafia') return reduceMafia(state, action, rng);
  const cfg = GAMES[state.game];

  switch (action.type) {
    case 'add': {
      if (!canEditPlayers(state)) return fail(state, 'locked');
      const err = validateName(state.players, action.name);
      if (err) return fail(state, err);
      const player = { id: state.nextId, name: normalizeName(action.name), out: false };
      return ok({ ...state, players: [...state.players, player], nextId: state.nextId + 1 });
    }

    case 'remove': {
      if (!canEditPlayers(state)) return fail(state, 'locked');
      if (!state.players.some((p) => p.id === action.id)) return fail(state, 'notFound');
      const players = state.players.filter((p) => p.id !== action.id);
      let phase = state.phase;
      if (phase === 'ready' && activePlayers({ players }).length < cfg.minPlayers) phase = 'setup';
      return ok({ ...state, players, phase });
    }

    case 'rename': {
      if (!canEditPlayers(state)) return fail(state, 'locked');
      if (!state.players.some((p) => p.id === action.id)) return fail(state, 'notFound');
      const err = validateName(state.players, action.name, action.id);
      if (err) return fail(state, err);
      const name = normalizeName(action.name);
      return ok({ ...state, players: state.players.map((p) => (p.id === action.id ? { ...p, name } : p)) });
    }

    case 'start': {
      if (state.phase !== 'setup') return fail(state, 'badPhase');
      if (activePlayers(state).length < cfg.minPlayers) return fail(state, 'notEnough');
      return ok({ ...state, phase: 'ready' });
    }

    case 'edit': {
      // Back to the player list (only before the game has progressed for eliminate).
      if (state.phase !== 'ready') return fail(state, 'badPhase');
      if (state.game === 'eliminate' && state.eliminated.length > 0) return fail(state, 'locked');
      return ok({ ...state, phase: 'setup' });
    }

    case 'spin': {
      if (state.phase !== 'ready') return fail(state, 'badPhase');
      const active = activePlayers(state);
      if (active.length < cfg.minPlayers) return fail(state, 'notEnough');
      const target = active[randomInt(active.length, rng)];
      const spinId = state.spinCount + 1;
      const spin = {
        id: spinId,
        targetId: target.id,
        turns: 5 + randomInt(3, rng),
        jitter: 0.15 + rng() * 0.7,
      };
      return ok({ ...state, phase: 'spinning', spin, spinCount: spinId, selectedId: null, prompt: null });
    }

    case 'spinEnd': {
      if (state.phase !== 'spinning' || !state.spin || action.spinId !== state.spin.id) {
        return fail(state, 'stale');
      }
      return ok({
        ...state,
        phase: state.game === 'eliminate' ? 'result' : 'picked',
        selectedId: state.spin.targetId,
      });
    }

    case 'continue': {
      // Eliminate: confirm the elimination shown on screen.
      if (state.game !== 'eliminate' || state.phase !== 'result') return fail(state, 'badPhase');
      const id = state.selectedId;
      const target = state.players.find((p) => p.id === id);
      const players = state.players.map((p) => (p.id === id ? { ...p, out: true } : p));
      const eliminated = [...state.eliminated, id];
      const log = [...state.log, { name: target?.name ?? '?', kind: 'out' }];
      const left = players.filter((p) => !p.out);
      if (left.length <= 1) {
        return ok({
          ...state,
          players,
          eliminated,
          log,
          rounds: state.rounds + 1,
          phase: 'winner',
          winnerId: left[0]?.id ?? null,
          selectedId: null,
        });
      }
      return ok({ ...state, players, eliminated, log, rounds: state.rounds + 1, phase: 'ready', selectedId: null });
    }

    case 'choose': {
      if (state.game !== 'tod' || state.phase !== 'picked') return fail(state, 'badPhase');
      if (action.kind !== 'truth' && action.kind !== 'dare') return fail(state, 'badAction');
      const { used, prompt } = pickPrompt(state, action.kind, action.pool, rng);
      if (!prompt) return fail(state, 'emptyPool');
      return ok({ ...state, phase: 'prompt', prompt, used: { ...state.used, [action.kind]: used } });
    }

    case 'resolve': {
      // result: 'done' | 'skip' | 'next' ("spin again" without marking done/skip)
      if (state.game !== 'tod' || state.phase !== 'prompt') return fail(state, 'badPhase');
      const result = ['done', 'skip', 'next'].includes(action.result) ? action.result : null;
      if (!result) return fail(state, 'badAction');
      const player = state.players.find((p) => p.id === state.selectedId);
      const entry = { name: player?.name ?? '?', kind: state.prompt.kind, result };
      const next = {
        ...state,
        phase: 'ready',
        log: [...state.log, entry].slice(-200),
        rounds: state.rounds + 1,
        prompt: null,
        selectedId: null,
      };
      if (action.spinAgain) return reduce(next, { type: 'spin' }, rng);
      return ok(next);
    }

    case 'restart': {
      // Same players, everyone back in, new session.
      const players = state.players.map((p) => ({ ...p, out: false }));
      const enough = players.length >= cfg.minPlayers;
      return ok({
        ...state,
        players,
        phase: enough ? 'ready' : 'setup',
        spin: null,
        selectedId: null,
        prompt: null,
        used: { truth: [], dare: [] },
        rounds: 0,
        log: [],
        eliminated: [],
        winnerId: null,
        sessionId: makeSessionId(rng),
        startedAt: Date.now(),
      });
    }

    case 'toSetup': {
      const r = reduce(state, { type: 'restart' }, rng).state;
      return ok({ ...r, phase: 'setup' });
    }

    default:
      return fail(state, 'badAction');
  }
}

/** Light structural validation for states coming from storage. */
export function isValidState(s) {
  return (
    s &&
    typeof s === 'object' &&
    s.v === 1 &&
    GAMES[s.game] &&
    Array.isArray(s.players) &&
    s.players.every((p) => Number.isInteger(p.id) && typeof p.name === 'string') &&
    typeof s.phase === 'string'
  );
}
