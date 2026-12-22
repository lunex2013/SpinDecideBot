import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, reduce, rolesForPlayers, roleCounts, checkWinner, decideKill, viewFor, isMafiaRole, GAMES,
} from './engine.js';

const run = (s, ...actions) =>
  actions.reduce((st, a) => {
    const r = reduce(st, a);
    assert.equal(r.error, null, `action ${a.type} failed: ${r.error}`);
    return r.state;
  }, s);

const names = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const role = (s, r) => s.players.find((p) => p.role === r);
const civilians = (s) => s.players.filter((p) => p.role === 'civilian' && !p.out);

/** Host-mode game with roles dealt and the reveal finished (first night). */
function hostGameAtNight(n) {
  let s = createGame('mafia', names(n));
  s = run(s, { type: 'start' });
  for (let i = 0; i < n; i++) s = run(s, { type: 'revealShow' }, { type: 'revealNext' });
  assert.equal(s.phase, 'night');
  return s;
}

test('mafia is registered as a game', () => {
  assert.ok(GAMES.mafia);
  assert.equal(GAMES.mafia.minPlayers, 4);
  assert.equal(GAMES.mafia.maxPlayers, 12);
});

test('roles table for 4–12 players', () => {
  assert.deepEqual(roleCounts(4), { mafia: 1, civilian: 3 });
  assert.deepEqual(roleCounts(5), { mafia: 1, doctor: 1, civilian: 3 });
  assert.deepEqual(roleCounts(6), { mafia: 1, doctor: 1, detective: 1, civilian: 3 });
  assert.deepEqual(roleCounts(7), { don: 1, mafia: 1, doctor: 1, detective: 1, civilian: 3 });
  assert.deepEqual(roleCounts(8), { don: 1, mafia: 1, doctor: 1, detective: 1, civilian: 4 });
  for (let n = 9; n <= 12; n++) {
    assert.deepEqual(roleCounts(n), { don: 1, mafia: 2, doctor: 1, detective: 1, civilian: n - 5 });
  }
  assert.deepEqual(rolesForPlayers(3), []);
  assert.deepEqual(rolesForPlayers(13), []);
});

test('start needs 4–12 players; roles are dealt randomly and match the table', () => {
  assert.equal(reduce(createGame('mafia', names(3)), { type: 'start' }).error, 'notEnoughMafia');
  let s12 = createGame('mafia', names(12));
  assert.equal(reduce(s12, { type: 'add', name: 'P13' }).error, 'tooManyMafia');
  const seenMafiaSeat = new Set();
  for (let i = 0; i < 200; i++) {
    const s = run(createGame('mafia', names(7)), { type: 'start' });
    const counts = {};
    for (const p of s.players) counts[p.role] = (counts[p.role] || 0) + 1;
    assert.deepEqual(counts, roleCounts(7));
    seenMafiaSeat.add(s.players.find((p) => p.role === 'mafia').name);
  }
  assert.ok(seenMafiaSeat.size >= 6, 'roles are shuffled between seats');
});

test('host mode: reveal goes player by player, then the first night starts', () => {
  let s = run(createGame('mafia', names(5)), { type: 'start' });
  assert.equal(s.phase, 'reveal');
  assert.equal(reduce(s, { type: 'revealNext' }).error, 'badPhase', 'must show the role first');
  s = run(s, { type: 'revealShow' }, { type: 'revealNext' });
  assert.equal(s.reveal.index, 1);
  assert.equal(s.reveal.shown, false);
});

test('night: doctor saves the victim; otherwise the victim dies', () => {
  let s = hostGameAtNight(6); // mafia, doctor, detective, 3 civilians
  const victim = civilians(s)[0];
  s = run(s, { type: 'pick', targetId: victim.id }, { type: 'nightNext' }); // mafia
  assert.equal(s.night.step, 'doctor', 'no Don in 6-player game → step skipped');
  s = run(s, { type: 'pick', targetId: victim.id }, { type: 'nightNext' }); // doctor heals the victim
  const mafia = role(s, 'mafia');
  s = run(s, { type: 'pick', targetId: mafia.id }, { type: 'nightNext' }); // detective checks the mafia
  assert.equal(s.phase, 'morning');
  assert.equal(s.morning.killedId, null, 'nobody died');
  assert.equal(s.history[0].saved, true);
  assert.deepEqual(s.checks.at(-1), { by: 'detective', night: 1, targetId: mafia.id, result: true });

  // night without a heal on the victim
  s = run(s, { type: 'toDay' }, { type: 'startVote' }, { type: 'voteResolve', outId: null }, { type: 'nextNight' });
  const victim2 = civilians(s)[1];
  const other = civilians(s)[2];
  s = run(s, { type: 'pick', targetId: victim2.id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: other.id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: other.id }, { type: 'nightNext' });
  assert.equal(s.morning.killedId, victim2.id);
  assert.equal(s.players.find((p) => p.id === victim2.id).out, true);
});

test('doctor cannot heal himself two nights in a row; mafia cannot target mafia', () => {
  let s = hostGameAtNight(6);
  const doctor = role(s, 'doctor');
  const mafia = role(s, 'mafia');
  assert.equal(reduce(s, { type: 'pick', targetId: mafia.id }).error, 'badTarget');
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  assert.equal(reduce(s, { type: 'nightNext' }).error, 'needTarget');
  s = run(s, { type: 'pick', targetId: doctor.id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: mafia.id }, { type: 'nightNext' });
  s = run(s, { type: 'toDay' }, { type: 'startVote' }, { type: 'voteResolve', outId: null }, { type: 'nextNight' });
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  assert.equal(reduce(s, { type: 'pick', targetId: doctor.id }).error, 'selfHealTwice');
});

test('Don checks for the detective; detective sees the Don as mafia', () => {
  let s = hostGameAtNight(8);
  const don = role(s, 'don');
  const det = role(s, 'detective');
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  assert.equal(s.night.step, 'don');
  s = run(s, { type: 'pick', targetId: det.id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: det.id }, { type: 'nightNext' }); // doctor
  s = run(s, { type: 'pick', targetId: don.id }, { type: 'nightNext' }); // detective
  const donCheck = s.checks.find((c) => c.by === 'don');
  const detCheck = s.checks.find((c) => c.by === 'detective');
  assert.equal(donCheck.result, true);
  assert.equal(detCheck.result, true, 'Don counts as mafia');
});

test('dead role: its night step is still read aloud but needs no choice', () => {
  let s = hostGameAtNight(6);
  const doctor = role(s, 'doctor');
  s = run(s, { type: 'pick', targetId: doctor.id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  assert.equal(s.morning.killedId, doctor.id);
  s = run(s, { type: 'toDay' }, { type: 'startVote' }, { type: 'voteResolve', outId: null }, { type: 'nextNight' });
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  assert.equal(s.night.step, 'doctor');
  assert.equal(reduce(s, { type: 'pick', targetId: civilians(s)[0].id }).error, 'roleOut');
  s = run(s, { type: 'nightNext' }); // skip the dead doctor
  assert.equal(s.night.step, 'detective');
});

test('vote: most votes is out, a tie means nobody is out', () => {
  let s = hostGameAtNight(6);
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' }); // saved
  s = run(s, { type: 'pick', targetId: civilians(s)[1].id }, { type: 'nightNext' });
  s = run(s, { type: 'toDay' }, { type: 'startVote' });
  const [a, b] = civilians(s);
  const tie = run(s, { type: 'voteResolve', tally: { [a.id]: 2, [b.id]: 2 } });
  assert.equal(tie.lastVote.outId, null);
  const out = run(s, { type: 'voteResolve', tally: { [a.id]: 3, [b.id]: 1 } });
  assert.equal(out.lastVote.outId, a.id);
  assert.equal(out.players.find((p) => p.id === a.id).out, true);
});

test('win conditions', () => {
  const P = (role, out = false) => ({ role, out });
  assert.equal(checkWinner([P('mafia', true), P('civilian'), P('doctor')]), 'town');
  assert.equal(checkWinner([P('mafia'), P('civilian'), P('civilian', true)]), 'mafia', 'mafia equals the rest');
  assert.equal(checkWinner([P('don'), P('mafia'), P('civilian'), P('doctor'), P('detective')]), null);
  assert.equal(checkWinner([P('don'), P('mafia'), P('civilian'), P('doctor')]), 'mafia');

  // full host game: town votes the mafia out → town wins
  let s = hostGameAtNight(4);
  s = run(s, { type: 'pick', targetId: civilians(s)[0].id }, { type: 'nightNext' });
  s = run(s, { type: 'toDay' }, { type: 'startVote' }, { type: 'voteResolve', outId: role(s, 'mafia').id });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'town');
  // mafia kills until it equals the town → mafia wins
  let m = hostGameAtNight(4);
  m = run(m, { type: 'pick', targetId: civilians(m)[0].id }, { type: 'nightNext' });
  m = run(m, { type: 'toDay' }, { type: 'startVote' }, { type: 'voteResolve', outId: civilians(m)[0].id });
  assert.equal(m.phase, 'over');
  assert.equal(m.winner, 'mafia');
});

// ---------------- online mode ----------------
const members = (n) => Array.from({ length: n }, (_, i) => ({ id: 100 + i, name: `U${i + 1}` }));
const HOST = 100;

function onlineGame(n) {
  let s = createGame('mafia', [], undefined, { mode: 'online', hostUid: HOST });
  assert.equal(reduce(s, { type: 'start', by: 999, members: members(n) }).error, 'hostOnly');
  s = run(s, { type: 'start', by: HOST, members: members(n) });
  return s;
}
const uidOf = (s, r) => s.players.find((p) => p.role === r).uid;

test('online: everyone confirms their role, then night; host can skip', () => {
  let s = onlineGame(5);
  for (const p of s.players.slice(0, 4)) s = run(s, { type: 'ready', by: p.uid });
  assert.equal(s.phase, 'reveal');
  s = run(s, { type: 'ready', by: s.players[4].uid });
  assert.equal(s.phase, 'night');
  let s2 = onlineGame(5);
  s2 = run(s2, { type: 'forceAdvance', by: HOST });
  assert.equal(s2.phase, 'night');
});

test('online night ends when all living night roles acted; roles cannot act for others', () => {
  let s = onlineGame(8);
  for (const p of s.players) s = run(s, { type: 'ready', by: p.uid });
  const civ = civilians(s);
  assert.equal(reduce(s, { type: 'nightAct', by: civ[0].uid, kind: 'kill', targetId: civ[1].id }).error, 'notYourRole');
  s = run(s, { type: 'nightAct', by: uidOf(s, 'mafia'), kind: 'kill', targetId: civ[0].id });
  s = run(s, { type: 'nightAct', by: uidOf(s, 'don'), kind: 'kill', targetId: civ[1].id }); // disagree → Don decides
  s = run(s, { type: 'nightAct', by: uidOf(s, 'don'), kind: 'donCheck', targetId: -1 });
  s = run(s, { type: 'nightAct', by: uidOf(s, 'doctor'), kind: 'heal', targetId: civ[2].id });
  assert.equal(s.phase, 'night');
  s = run(s, { type: 'nightAct', by: uidOf(s, 'detective'), kind: 'check', targetId: civ[2].id });
  assert.equal(s.phase, 'morning');
  assert.equal(s.morning.killedId, civ[1].id, 'Don breaks the mafia tie');
});

test('online vote: resolves when every living player voted; spectators cannot vote', () => {
  let s = onlineGame(6);
  s = run(s, { type: 'forceAdvance', by: HOST });
  const civ = civilians(s);
  s = run(s, { type: 'nightAct', by: uidOf(s, 'mafia'), kind: 'kill', targetId: civ[0].id });
  s = run(s, { type: 'nightAct', by: uidOf(s, 'doctor'), kind: 'heal', targetId: civ[1].id });
  s = run(s, { type: 'nightAct', by: uidOf(s, 'detective'), kind: 'check', targetId: civ[1].id });
  s = run(s, { type: 'toDay', by: HOST }, { type: 'startVote', by: HOST });
  assert.equal(reduce(s, { type: 'vote', by: civ[0].uid, targetId: civ[1].id }).error, 'spectator');
  const mafiaId = role(s, 'mafia').id;
  const living = s.players.filter((p) => !p.out);
  for (const p of living.slice(0, -1)) s = run(s, { type: 'vote', by: p.uid, targetId: p.id === mafiaId ? civ[1].id : mafiaId });
  assert.equal(s.phase, 'vote');
  s = run(s, { type: 'vote', by: living.at(-1).uid, targetId: living.at(-1).id === mafiaId ? civ[1].id : mafiaId });
  assert.equal(s.winner, 'town');
});

test('decideKill: unanimous, Don decides, plurality', () => {
  let s = onlineGame(9);
  const mafias = s.players.filter((p) => p.role === 'mafia');
  const don = role(s, 'don');
  const [a, b] = civilians(s);
  assert.equal(decideKill(s, { [mafias[0].id]: a.id, [mafias[1].id]: a.id, [don.id]: a.id }), a.id);
  assert.equal(decideKill(s, { [mafias[0].id]: a.id, [mafias[1].id]: a.id, [don.id]: b.id }), b.id);
  assert.equal(decideKill(s, { [mafias[0].id]: a.id, [mafias[1].id]: a.id }), a.id);
  assert.equal(decideKill(s, {}), null);
});

test('viewFor never leaks hidden roles before the end of the game', () => {
  let s = onlineGame(9);
  for (const p of s.players) s = run(s, { type: 'ready', by: p.uid });
  const civ = civilians(s)[0];
  const civView = viewFor(s, civ.uid);
  assert.deepEqual(civView.players.filter((p) => p.role).map((p) => p.id), [civ.id], 'civilian sees only own role');
  const mafiaUid = uidOf(s, 'mafia');
  const mafiaView = viewFor(s, mafiaUid);
  const seen = mafiaView.players.filter((p) => p.role);
  assert.equal(seen.length, 3, 'mafia sees the whole mafia team (Don + 2)');
  assert.ok(seen.every((p) => isMafiaRole(p.role)));
  const strangerView = viewFor(s, 424242);
  assert.ok(strangerView.players.every((p) => p.role === null));
  // detective's check is private
  s = run(s, { type: 'nightAct', by: uidOf(s, 'detective'), kind: 'check', targetId: role(s, 'don').id });
  s = run(s, { type: 'forceAdvance', by: HOST });
  assert.equal(viewFor(s, uidOf(s, 'detective')).checks.length, 1);
  assert.equal(viewFor(s, civ.uid).checks.length, 0);
  assert.equal(viewFor(s, civ.uid).history[0].check, null);
  assert.ok(JSON.stringify(viewFor(s, civ.uid)).indexOf('"detective"') === -1, 'no other roles anywhere in the payload');
  // at the end everything is revealed
  const over = { ...s, phase: 'over', winner: 'town' };
  assert.ok(viewFor(over, civ.uid).players.every((p) => p.role));
});

test('reveal-roles option shows roles of eliminated players', () => {
  let s = createGame('mafia', [], undefined, { mode: 'online', hostUid: HOST });
  s = run(s, { type: 'setOption', by: HOST, revealRoles: true });
  s = run(s, { type: 'start', by: HOST, members: members(6) }, { type: 'forceAdvance', by: HOST });
  const victim = civilians(s)[0];
  s = run(s, { type: 'nightAct', by: uidOf(s, 'mafia'), kind: 'kill', targetId: victim.id }, { type: 'forceAdvance', by: HOST });
  const other = civilians(s)[0];
  assert.equal(viewFor(s, other.uid).players.find((p) => p.id === victim.id).role, 'civilian');
});

test('restart keeps names (host mode) and goes back to setup', () => {
  let s = hostGameAtNight(5);
  s = run(s, { type: 'restart' });
  assert.equal(s.phase, 'setup');
  assert.equal(s.players.length, 5);
  assert.ok(s.players.every((p) => p.role === null && !p.out));
});
