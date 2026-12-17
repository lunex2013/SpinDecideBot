import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, reduce, activePlayers, targetRotation, sectorAtPointer, validateName, randomInt,
} from './engine.js';

const run = (s, ...actions) => actions.reduce((st, a) => {
  const r = reduce(st, a);
  assert.equal(r.error, null, `action ${a.type} failed: ${r.error}`);
  return r.state;
}, s);

test('player validation: empty, duplicate (case-insensitive), too long', () => {
  let s = createGame('eliminate', ['Ali']);
  assert.equal(reduce(s, { type: 'add', name: '   ' }).error, 'empty');
  assert.equal(reduce(s, { type: 'add', name: 'ali' }).error, 'duplicate');
  assert.equal(reduce(s, { type: 'add', name: 'x'.repeat(40) }).error, 'tooLong');
  s = run(s, { type: 'add', name: '  Bob   Smith ' });
  assert.equal(s.players[1].name, 'Bob Smith');
  assert.equal(validateName(s.players, 'Bob Smith', s.players[1].id), null);
});

test('rename and remove', () => {
  let s = createGame('eliminate', ['A', 'B', 'C']);
  s = run(s, { type: 'rename', id: 2, name: 'Beta' }, { type: 'remove', id: 1 });
  assert.deepEqual(s.players.map((p) => p.name), ['Beta', 'C']);
  assert.equal(reduce(s, { type: 'rename', id: 2, name: 'c' }).error, 'duplicate');
});

test('cannot start with fewer than 2 players', () => {
  const s = createGame('eliminate', ['Solo']);
  assert.equal(reduce(s, { type: 'start' }).error, 'notEnough');
});

test('eliminate: full game, eliminated never picked again, one winner', () => {
  for (let round = 0; round < 200; round++) {
    let s = run(createGame('eliminate', ['A', 'B', 'C', 'D', 'E']), { type: 'start' });
    const out = new Set();
    while (s.phase !== 'winner') {
      s = run(s, { type: 'spin' });
      assert.ok(!out.has(s.spin.targetId), 'eliminated player selected again');
      assert.ok(activePlayers(s).some((p) => p.id === s.spin.targetId));
      s = run(s, { type: 'spinEnd', spinId: s.spin.id });
      assert.equal(s.phase, 'result');
      out.add(s.selectedId);
      s = run(s, { type: 'continue' });
    }
    assert.equal(out.size, 4);
    assert.equal(activePlayers(s).length, 1);
    assert.equal(activePlayers(s)[0].id, s.winnerId);
    assert.ok(!out.has(s.winnerId));
  }
});

test('stale spinEnd is ignored', () => {
  let s = run(createGame('eliminate', ['A', 'B']), { type: 'start' }, { type: 'spin' });
  assert.equal(reduce(s, { type: 'spinEnd', spinId: 999 }).error, 'stale');
});

test('selection is fair (chi-square-ish sanity check)', () => {
  const counts = [0, 0, 0, 0];
  const base = run(createGame('tod', ['A', 'B', 'C', 'D']), { type: 'start' });
  const N = 20000;
  for (let i = 0; i < N; i++) counts[reduce(base, { type: 'spin' }).state.spin.targetId - 1]++;
  for (const c of counts) assert.ok(Math.abs(c - N / 4) < N * 0.03, `unfair distribution ${counts}`);
});

test('wheel geometry: target rotation lands exactly on the target sector', () => {
  for (let count = 2; count <= 24; count++) {
    let rot = Math.random() * 10000 - 5000;
    for (let i = 0; i < count; i++) {
      for (const jitter of [0.01, 0.15, 0.5, 0.85, 0.99]) {
        const next = targetRotation(rot, i, count, 5, jitter);
        assert.ok(next >= rot + 5 * 360, 'must spin at least N full turns');
        assert.equal(sectorAtPointer(next, count), i);
        rot = next;
      }
    }
  }
});

test('truth or dare: choose, no repeats until exhausted, done/skip/spin again', () => {
  let s = run(createGame('tod', ['A', 'B', 'C']), { type: 'start' });
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    s = run(s, { type: 'spin' });
    s = run(s, { type: 'spinEnd', spinId: s.spin.id });
    assert.equal(s.phase, 'picked');
    s = run(s, { type: 'choose', kind: 'truth', pool: { builtin: 8, custom: ['My own?', 'Second?'] } });
    assert.equal(s.phase, 'prompt');
    const key = s.prompt.custom ? `c${s.prompt.text}` : `b${s.prompt.index}`;
    assert.ok(!seen.has(key), 'repeated prompt before exhausting pool');
    seen.add(key);
    s = run(s, { type: 'resolve', result: i % 2 ? 'done' : 'skip' });
    assert.equal(s.phase, 'ready');
    assert.equal(activePlayers(s).length, 3, 'nobody is eliminated in Truth or Dare');
  }
  assert.equal(seen.size, 10);
  assert.equal(s.rounds, 10);
  // spin again goes straight to spinning
  s = run(s, { type: 'spin' });
  s = run(s, { type: 'spinEnd', spinId: s.spin.id }, { type: 'choose', kind: 'dare', pool: { builtin: 5, custom: [] } });
  s = run(s, { type: 'resolve', result: 'next', spinAgain: true });
  assert.equal(s.phase, 'spinning');
  assert.equal(s.log.at(-1).result, 'next');
});

test('restart keeps players and brings everyone back', () => {
  let s = run(createGame('eliminate', ['A', 'B', 'C']), { type: 'start' }, { type: 'spin' });
  s = run(s, { type: 'spinEnd', spinId: s.spin.id }, { type: 'continue' }, { type: 'restart' });
  assert.equal(activePlayers(s).length, 3);
  assert.equal(s.phase, 'ready');
  assert.equal(s.rounds, 0);
});

test('randomInt bounds', () => {
  assert.equal(randomInt(3, () => 0.9999999999), 2);
  assert.equal(randomInt(3, () => 0), 0);
});
