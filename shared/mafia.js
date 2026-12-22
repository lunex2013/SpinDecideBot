/**
 * Spin Bot — "Mafia" game engine.
 *
 * Pure reducer (given an rng), used by the Mini App (host mode, one phone) and by the
 * backend (online rooms, where the server is the source of truth). engine.js delegates
 * every action of a game with `game === 'mafia'` to reduceMafia().
 *
 * Two modes:
 *   host   — one phone, a game master enters names, passes the phone around for the role
 *            reveal and marks every night choice / the day vote himself.
 *   online — every player uses their own phone. The server injects `action.by` (the Telegram
 *            user id of the sender) and `action.members` (room members, for `start`), and sends
 *            each player only their own view of the state (see viewFor()).
 */
import { normalizeName, validateName, randomInt } from './engine.js';

export const MAFIA_MIN_PLAYERS = 4;
export const MAFIA_MAX_PLAYERS = 12;
export const NIGHT_ORDER = ['mafia', 'don', 'doctor', 'detective'];
export const DEFAULT_DISCUSSION_SEC = 120;

export const isMafiaRole = (role) => role === 'mafia' || role === 'don';

/**
 * Roles for n players. Edit this single table to change the balance.
 *   4: 1 mafia, 3 civilians
 *   5: 1 mafia, 1 doctor, 3 civilians
 *   6: 1 mafia, 1 doctor, 1 detective, 3 civilians
 *   7: 1 don, 1 mafia, 1 doctor, 1 detective, 3 civilians
 *   8: 1 don, 1 mafia, 1 doctor, 1 detective, 4 civilians
 *   9–12: 1 don, 2 mafia, 1 doctor, 1 detective, the rest civilians
 */
export function rolesForPlayers(n) {
  if (!Number.isInteger(n) || n < MAFIA_MIN_PLAYERS || n > MAFIA_MAX_PLAYERS) return [];
  let special;
  if (n === 4) special = ['mafia'];
  else if (n === 5) special = ['mafia', 'doctor'];
  else if (n === 6) special = ['mafia', 'doctor', 'detective'];
  else if (n <= 8) special = ['don', 'mafia', 'doctor', 'detective'];
  else special = ['don', 'mafia', 'mafia', 'doctor', 'detective'];
  return [...special, ...Array(n - special.length).fill('civilian')];
}

/** { don: 1, mafia: 2, ... } — handy for the setup screen. */
export function roleCounts(n) {
  const out = {};
  for (const r of rolesForPlayers(n)) out[r] = (out[r] || 0) + 1;
  return out;
}

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeSessionId(rng) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i++) s += alphabet[randomInt(alphabet.length, rng)];
  return s;
}

export function createMafia(names = [], rng, opts = {}) {
  let state = {
    v: 1,
    game: 'mafia',
    mode: opts.mode === 'online' ? 'online' : 'host',
    hostUid: opts.hostUid ?? null,
    phase: 'setup',
    players: [],
    nextId: 1,
    options: { revealRoles: false, discussionSec: DEFAULT_DISCUSSION_SEC },
    round: 0,
    night: null,
    morning: null,
    day: null,
    lastVote: null,
    lastSelfHeal: false,
    checks: [],
    history: [],
    winner: null,
    reveal: { index: 0, shown: false },
    ready: [],
    // fields shared with the other games (history recording, storage validation)
    rounds: 0,
    log: [],
    spin: null,
    spinCount: 0,
    selectedId: null,
    prompt: null,
    used: { truth: [], dare: [] },
    eliminated: [],
    winnerId: null,
    sessionId: makeSessionId(rng),
    startedAt: Date.now(),
  };
  if (state.mode === 'host') {
    for (const n of names) {
      const r = reduceMafia(state, { type: 'add', name: n }, rng);
      if (!r.error) state = r.state;
    }
  }
  return state;
}

// ---------- helpers ----------
const ok = (state) => ({ state, error: null });
const fail = (state, error) => ({ state, error });
const alive = (state) => state.players.filter((p) => !p.out);
const byRole = (state, role) => state.players.find((p) => p.role === role) ?? null;
const rolesInGame = (state) => new Set(state.players.map((p) => p.role).filter(Boolean));
const findPlayer = (state, id) => state.players.find((p) => p.id === id) ?? null;

/** Player who sent an online action (null in host mode). */
export function playerByUid(state, uid) {
  if (uid === undefined || uid === null) return null;
  return state.players.find((p) => p.uid === uid) ?? null;
}

/** Which team has won, or null. */
export function checkWinner(players) {
  const living = players.filter((p) => !p.out);
  const mafia = living.filter((p) => isMafiaRole(p.role)).length;
  const others = living.length - mafia;
  if (mafia === 0) return 'town';
  if (mafia >= others) return 'mafia';
  return null;
}

/** Night steps that exist in this game (a role that is not dealt is skipped). */
export function nightSteps(state) {
  const present = rolesInGame(state);
  return NIGHT_ORDER.filter((step) => (step === 'mafia' ? present.has('mafia') || present.has('don') : present.has(step)));
}

function newNight(state) {
  return {
    step: nightSteps(state)[0] ?? null,
    kill: null, // host mode: the victim marked by the game master
    mafiaVotes: {}, // online: playerId -> targetId
    donCheck: null, // targetId, or -1 = "no check tonight"
    heal: null,
    check: null,
  };
}

function startNight(state) {
  return { ...state, phase: 'night', round: state.round + 1, night: newNight(state), morning: null, day: null, lastVote: null };
}

/** Mafia decision in online mode: unanimous → that; else the Don decides; else plurality (tie → random). */
export function decideKill(state, votes, rng) {
  const entries = Object.entries(votes).filter(([pid]) => {
    const p = findPlayer(state, Number(pid));
    return p && !p.out && isMafiaRole(p.role);
  });
  if (entries.length === 0) return null;
  const targets = entries.map(([, t]) => t);
  if (targets.every((t) => t === targets[0])) return targets[0];
  const don = state.players.find((p) => p.role === 'don' && !p.out);
  if (don && votes[don.id] !== undefined) return votes[don.id];
  const tally = {};
  for (const t of targets) tally[t] = (tally[t] || 0) + 1;
  const max = Math.max(...Object.values(tally));
  const top = Object.keys(tally).filter((k) => tally[k] === max).map(Number);
  return top[randomInt(top.length, rng)];
}

/** Who still has to act tonight (online mode). */
export function pendingNightRoles(state) {
  const n = state.night;
  if (!n) return [];
  const pending = [];
  for (const p of alive(state)) {
    if (isMafiaRole(p.role) && n.mafiaVotes[p.id] === undefined) pending.push(p.id);
    if (p.role === 'don' && n.donCheck === null) pending.push(p.id); // the Don also checks (or skips)
    if (p.role === 'doctor' && n.heal === null) pending.push(p.id);
    if (p.role === 'detective' && n.check === null) pending.push(p.id);
  }
  return [...new Set(pending)];
}

function validateTarget(state, kind, targetId, actor) {
  const target = findPlayer(state, targetId);
  if (kind === 'donCheck' && targetId === -1) return null; // Don may skip his check
  if (!target || target.out) return 'badTarget';
  if (kind === 'kill' && isMafiaRole(target.role)) return 'badTarget';
  if ((kind === 'donCheck' || kind === 'check') && actor && target.id === actor.id) return 'badTarget';
  if (kind === 'heal' && state.lastSelfHeal && target.role === 'doctor') return 'selfHealTwice';
  return null;
}

function resolveNight(state, rng) {
  const n = state.night;
  const kill = state.mode === 'host' ? n.kill : decideKill(state, n.mafiaVotes, rng);
  const heal = n.heal;
  const saved = kill !== null && heal !== null && kill === heal;
  const killedId = saved ? null : kill;
  const doctor = byRole(state, 'doctor');
  const detective = byRole(state, 'detective');
  const don = byRole(state, 'don');

  const checks = [...state.checks];
  let donCheck = null;
  if (don && !don.out && n.donCheck !== null && n.donCheck !== -1) {
    const target = findPlayer(state, n.donCheck);
    donCheck = { targetId: n.donCheck, result: target?.role === 'detective' };
    checks.push({ by: 'don', night: state.round, ...donCheck });
  }
  let check = null;
  if (detective && !detective.out && n.check !== null) {
    const target = findPlayer(state, n.check);
    check = { targetId: n.check, result: isMafiaRole(target?.role) };
    checks.push({ by: 'detective', night: state.round, ...check });
  }

  const players = state.players.map((p) => (p.id === killedId ? { ...p, out: true } : p));
  const eliminated = killedId !== null ? [...state.eliminated, killedId] : state.eliminated;
  const history = [
    ...state.history,
    { night: state.round, kill, heal, saved, killedId, donCheck, check, voteOutId: null, tally: null, voted: false },
  ];
  const winner = checkWinner(players);
  return ok({
    ...state,
    players,
    eliminated,
    checks,
    history,
    lastSelfHeal: !!doctor && heal === doctor.id,
    morning: { killedId },
    night: { ...n, kill },
    rounds: state.rounds + 1,
    winner,
    phase: winner ? 'over' : 'morning',
  });
}

function resolveVote(state, tally, directOutId) {
  let outId = null;
  let cleanTally = null;
  if (directOutId !== undefined) {
    const p = findPlayer(state, directOutId);
    outId = p && !p.out ? p.id : null;
  } else {
    cleanTally = {};
    for (const [id, count] of Object.entries(tally || {})) {
      const p = findPlayer(state, Number(id));
      const c = Math.max(0, Math.floor(Number(count) || 0));
      if (p && !p.out && c > 0) cleanTally[p.id] = c;
    }
    const values = Object.values(cleanTally);
    if (values.length) {
      const max = Math.max(...values);
      const top = Object.keys(cleanTally).filter((k) => cleanTally[k] === max);
      if (top.length === 1) outId = Number(top[0]); // a tie → nobody is out
    }
  }
  const players = state.players.map((p) => (p.id === outId ? { ...p, out: true } : p));
  const eliminated = outId !== null ? [...state.eliminated, outId] : state.eliminated;
  const history = state.history.map((h, i) =>
    i === state.history.length - 1 ? { ...h, voteOutId: outId, tally: cleanTally, voted: true } : h,
  );
  const winner = checkWinner(players);
  return ok({
    ...state,
    players,
    eliminated,
    history,
    lastVote: { outId, tally: cleanTally },
    rounds: state.rounds + 1,
    winner,
    phase: winner ? 'over' : 'voteResult',
  });
}

function onlineVoteTally(state) {
  const tally = {};
  for (const target of Object.values(state.day?.votes ?? {})) {
    if (target !== null && target !== undefined) tally[target] = (tally[target] || 0) + 1;
  }
  return tally;
}

const HOST_ONLY = new Set(['start', 'setOption', 'toDay', 'startVote', 'nextNight', 'forceAdvance', 'restart', 'toSetup']);

/** The Mafia reducer. Returns { state, error }. Never mutates the input. */
export function reduceMafia(state, action, rng) {
  if (!action || typeof action.type !== 'string') return fail(state, 'badAction');
  const online = state.mode === 'online';
  const actor = online ? playerByUid(state, action.by) : null;
  if (online && HOST_ONLY.has(action.type) && action.by !== state.hostUid) return fail(state, 'hostOnly');

  switch (action.type) {
    // ----- setup (host mode: the game master edits the names) -----
    case 'add': {
      if (online || state.phase !== 'setup') return fail(state, 'locked');
      if (state.players.length >= MAFIA_MAX_PLAYERS && validateName(state.players, action.name) === null) {
        return fail(state, 'tooManyMafia');
      }
      const err = validateName(state.players, action.name);
      if (err) return fail(state, err);
      const player = { id: state.nextId, name: normalizeName(action.name), out: false, role: null };
      return ok({ ...state, players: [...state.players, player], nextId: state.nextId + 1 });
    }
    case 'remove': {
      if (online || state.phase !== 'setup') return fail(state, 'locked');
      if (!findPlayer(state, action.id)) return fail(state, 'notFound');
      return ok({ ...state, players: state.players.filter((p) => p.id !== action.id) });
    }
    case 'rename': {
      if (online || state.phase !== 'setup') return fail(state, 'locked');
      if (!findPlayer(state, action.id)) return fail(state, 'notFound');
      const err = validateName(state.players, action.name, action.id);
      if (err) return fail(state, err);
      const name = normalizeName(action.name);
      return ok({ ...state, players: state.players.map((p) => (p.id === action.id ? { ...p, name } : p)) });
    }
    case 'setOption': {
      if (state.phase !== 'setup') return fail(state, 'locked');
      const options = { ...state.options };
      if (typeof action.revealRoles === 'boolean') options.revealRoles = action.revealRoles;
      if (Number.isFinite(action.discussionSec)) options.discussionSec = Math.max(30, Math.min(600, Math.round(action.discussionSec)));
      return ok({ ...state, options });
    }

    case 'start': {
      if (state.phase !== 'setup') return fail(state, 'badPhase');
      let base = state.players;
      if (online) {
        const members = Array.isArray(action.members) ? action.members : [];
        base = members.map((m, i) => ({ id: i + 1, uid: m.id, name: normalizeName(m.name).slice(0, 24) || `#${i + 1}`, out: false, role: null }));
      }
      if (base.length < MAFIA_MIN_PLAYERS) return fail(state, 'notEnoughMafia');
      if (base.length > MAFIA_MAX_PLAYERS) return fail(state, 'tooManyMafia');
      const roles = shuffle(rolesForPlayers(base.length), rng);
      const players = base.map((p, i) => ({ ...p, out: false, role: roles[i] }));
      return ok({
        ...state,
        players,
        nextId: players.length + 1,
        phase: 'reveal',
        reveal: { index: 0, shown: false },
        ready: [],
        round: 0,
        night: null,
        morning: null,
        day: null,
        lastVote: null,
        lastSelfHeal: false,
        checks: [],
        history: [],
        winner: null,
        eliminated: [],
        rounds: 0,
        sessionId: makeSessionId(rng),
        startedAt: Date.now(),
      });
    }

    // ----- role reveal -----
    case 'revealShow': {
      if (online || state.phase !== 'reveal') return fail(state, 'badPhase');
      return ok({ ...state, reveal: { ...state.reveal, shown: true } });
    }
    case 'revealNext': {
      if (online || state.phase !== 'reveal' || !state.reveal.shown) return fail(state, 'badPhase');
      const index = state.reveal.index + 1;
      if (index >= state.players.length) return ok(startNight({ ...state, reveal: { index, shown: false } }));
      return ok({ ...state, reveal: { index, shown: false } });
    }
    case 'ready': {
      if (!online || state.phase !== 'reveal') return fail(state, 'badPhase');
      if (!actor) return fail(state, 'notPlayer');
      if (state.ready.includes(actor.id)) return fail(state, 'stale');
      const ready = [...state.ready, actor.id];
      const next = { ...state, ready };
      if (ready.length >= state.players.length) return ok(startNight(next));
      return ok(next);
    }

    // ----- night, host mode: the game master marks each role's choice -----
    case 'pick': {
      if (online || state.phase !== 'night') return fail(state, 'badPhase');
      const step = state.night.step;
      const kind = { mafia: 'kill', don: 'donCheck', doctor: 'heal', detective: 'check' }[step];
      const stepPlayer = step === 'mafia' ? null : byRole(state, step);
      if (step !== 'mafia' && (!stepPlayer || stepPlayer.out)) return fail(state, 'roleOut');
      const err = validateTarget(state, kind, action.targetId, stepPlayer);
      if (err) return fail(state, err);
      const night = { ...state.night };
      if (kind === 'kill') night.kill = action.targetId;
      else night[kind] = action.targetId;
      return ok({ ...state, night });
    }
    case 'nightNext': {
      if (online || state.phase !== 'night') return fail(state, 'badPhase');
      const n = state.night;
      const step = n.step;
      const rolePlayer = step === 'mafia' ? alive(state).find((p) => isMafiaRole(p.role)) : byRole(state, step);
      const acting = rolePlayer && !rolePlayer.out;
      if (acting) {
        if (step === 'mafia' && n.kill === null) return fail(state, 'needTarget');
        if (step === 'doctor' && n.heal === null) return fail(state, 'needTarget');
        if (step === 'detective' && n.check === null) return fail(state, 'needTarget');
      }
      const steps = nightSteps(state);
      const nextStep = steps[steps.indexOf(step) + 1];
      if (!nextStep) return resolveNight(state, rng);
      return ok({ ...state, night: { ...n, step: nextStep } });
    }

    // ----- night, online mode: every role acts on their own phone -----
    case 'nightAct': {
      if (!online || state.phase !== 'night') return fail(state, 'badPhase');
      if (!actor) return fail(state, 'notPlayer');
      if (actor.out) return fail(state, 'spectator');
      const kind = action.kind;
      const allowed =
        (kind === 'kill' && isMafiaRole(actor.role)) ||
        (kind === 'donCheck' && actor.role === 'don') ||
        (kind === 'heal' && actor.role === 'doctor') ||
        (kind === 'check' && actor.role === 'detective');
      if (!allowed) return fail(state, 'notYourRole');
      const err = validateTarget(state, kind, action.targetId, actor);
      if (err) return fail(state, err);
      const night = { ...state.night, mafiaVotes: { ...state.night.mafiaVotes } };
      if (kind === 'kill') night.mafiaVotes[actor.id] = action.targetId;
      else night[kind] = action.targetId;
      const next = { ...state, night };
      if (pendingNightRoles(next).length === 0) return resolveNight(next, rng);
      return ok(next);
    }

    // ----- morning / day -----
    case 'toDay': {
      if (state.phase !== 'morning') return fail(state, 'badPhase');
      return ok({
        ...state,
        phase: 'day',
        day: { endsAt: Date.now() + state.options.discussionSec * 1000, votes: {} },
      });
    }
    case 'startVote': {
      if (state.phase !== 'day') return fail(state, 'badPhase');
      return ok({ ...state, phase: 'vote', day: { ...state.day, endsAt: null, votes: {} } });
    }
    case 'vote': {
      if (!online || state.phase !== 'vote') return fail(state, 'badPhase');
      if (!actor) return fail(state, 'notPlayer');
      if (actor.out) return fail(state, 'spectator');
      const target = action.targetId === null ? null : findPlayer(state, action.targetId);
      if (action.targetId !== null && (!target || target.out)) return fail(state, 'badTarget');
      const votes = { ...state.day.votes, [actor.id]: action.targetId };
      const next = { ...state, day: { ...state.day, votes } };
      if (alive(next).every((p) => p.id in votes)) return resolveVote(next, onlineVoteTally(next));
      return ok(next);
    }
    case 'voteResolve': {
      // host mode: either a tally {playerId: votes} or a direct choice {outId} (null = nobody)
      if (online || state.phase !== 'vote') return fail(state, 'badPhase');
      if ('outId' in action) return resolveVote(state, null, action.outId);
      return resolveVote(state, action.tally);
    }
    case 'nextNight': {
      if (state.phase !== 'voteResult') return fail(state, 'badPhase');
      return ok(startNight(state));
    }

    // ----- online host tools -----
    case 'forceAdvance': {
      // skip players who are offline / not responding
      if (!online) return fail(state, 'badPhase');
      if (state.phase === 'reveal') return ok(startNight(state));
      if (state.phase === 'night') {
        const n = state.night;
        const filled = {
          ...n,
          donCheck: n.donCheck ?? -1,
        };
        return resolveNight({ ...state, night: filled }, rng);
      }
      if (state.phase === 'vote') return resolveVote(state, onlineVoteTally(state));
      return fail(state, 'badPhase');
    }

    case 'restart':
    case 'toSetup': {
      const keep = online ? [] : state.players.map((p) => ({ id: p.id, name: p.name, out: false, role: null }));
      return ok({
        ...createMafia([], rng, { mode: state.mode, hostUid: state.hostUid }),
        players: keep,
        nextId: state.nextId,
        options: state.options,
      });
    }

    default:
      return fail(state, 'badAction');
  }
}

/**
 * The part of the state one online player is allowed to see.
 * - own role; mafia also see their allies; everything is revealed when the game is over
 * - roles of eliminated players only if the "reveal roles" option is on
 * - own check results only (detective / don); mafia votes only for the mafia
 * - night details in the history only at the end of the game
 */
export function viewFor(state, uid) {
  if (state.game !== 'mafia') return state;
  const me = playerByUid(state, uid);
  const over = state.phase === 'over';
  const iAmMafia = !!me && isMafiaRole(me.role);

  const players = state.players.map((p) => {
    let visible = over || (me && p.id === me.id) || (iAmMafia && isMafiaRole(p.role)) || (p.out && state.options.revealRoles);
    return { ...p, role: visible ? p.role : null };
  });

  let night = null;
  if (state.night) {
    const n = state.night;
    night = {
      step: null,
      kill: over ? n.kill : null,
      mafiaVotes: iAmMafia || over ? n.mafiaVotes : {},
      donCheck: me?.role === 'don' || over ? n.donCheck : null,
      heal: me?.role === 'doctor' || over ? n.heal : null,
      check: me?.role === 'detective' || over ? n.check : null,
    };
  }

  const history = state.history.map((h) =>
    over ? h : { night: h.night, killedId: h.killedId, voteOutId: h.voteOutId, tally: h.tally, voted: h.voted, saved: false, kill: null, heal: null, donCheck: null, check: null },
  );

  return {
    ...state,
    players,
    night,
    history,
    checks: over ? state.checks : state.checks.filter((c) => me && ((c.by === 'detective' && me.role === 'detective') || (c.by === 'don' && me.role === 'don'))),
    lastSelfHeal: me?.role === 'doctor' ? state.lastSelfHeal : false,
    // for the UI: whether I still have to act tonight, and who has not voted yet (no roles leak)
    me: me ? { id: me.id, role: me.role, out: me.out, pending: state.phase === 'night' && pendingNightRoles(state).includes(me.id) } : null,
    ready: state.ready,
  };
}
