import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { validateInitData, signInitData } from '../src/lib/telegramAuth.js';
import { openDatabase } from '../src/database/db.js';
import { createServer } from '../src/app.js';

const TOKEN = '123456:TEST-token';
const config = {
  botToken: TOKEN, devAuth: false, initDataMaxAge: 86400, botUsername: 'SpinDecideBot',
  webAppShortName: '', corsOrigin: '', serveFrontend: false, webhookDomain: '',
};
const initFor = (id, name = 'Ali') =>
  signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'q', user: { id, first_name: name } }, TOKEN);

test('initData: valid signature accepted', () => {
  const r = validateInitData(initFor(42), TOKEN);
  assert.equal(r.ok, true);
  assert.equal(r.user.id, 42);
});

test('initData: tampered data / wrong token / expired rejected', () => {
  const good = initFor(42);
  assert.equal(validateInitData(good.replace('42', '43'), TOKEN).reason, 'badHash');
  assert.equal(validateInitData(good, '999:other').reason, 'badHash');
  const old = signInitData({ auth_date: '1000', user: { id: 1 } }, TOKEN);
  assert.equal(validateInitData(old, TOKEN).reason, 'expired');
  assert.equal(validateInitData('', TOKEN).reason, 'missing');
});

const repo = openDatabase(':memory:');
const { server, rooms } = createServer({ config, repo });
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { rooms.close(); server.closeAllConnections(); server.close(); });

const api = (path, { id = 7, method = 'GET', body, auth } = {}) =>
  fetch(base + '/api' + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: auth ?? `tma ${initFor(id)}` },
    body: body ? JSON.stringify(body) : undefined,
  });

test('API rejects requests without valid initData', async () => {
  assert.equal((await api('/settings', { auth: 'tma garbage' })).status, 401);
  assert.equal((await api('/settings', { auth: 'dev 1' })).status, 401, 'dev auth must be off by default');
});

test('API: settings are validated and persisted', async () => {
  const auth = await (await api('/auth', { method: 'POST' })).json();
  assert.equal(auth.user.id, 7);
  const saved = await (await api('/settings', { method: 'PUT', body: { language: 'uz', sound: false, spinSpeed: 'warp', evil: 1 } })).json();
  assert.equal(saved.language, 'uz');
  assert.equal(saved.sound, false);
  assert.equal(saved.spinSpeed, 'normal');
  assert.equal(saved.evil, undefined);
  assert.equal(repo.getLanguage(7), 'uz', 'language shared with the bot');
  assert.equal((await (await api('/settings')).json()).sound, false);
});

test('API: history + stats', async () => {
  let r = await api('/history/abcdef123456', { method: 'PUT', body: { game: 'tod', players: ['A', 'B'], rounds: 2,
    data: { log: [{ name: 'A', kind: 'truth', result: 'done' }, { name: 'B', kind: 'dare', result: 'skip' }] } } });
  assert.equal(r.status, 200);
  r = await api('/history/zzzzzz999999', { method: 'PUT', body: { game: 'eliminate', players: ['A', 'B'], winner: 'B', rounds: 1 } });
  assert.equal(r.status, 200);
  assert.equal((await api('/history/BAD!', { method: 'PUT', body: { game: 'tod', players: [] } })).status, 400);
  assert.equal((await api('/history/abcdef123457', { method: 'PUT', body: { game: 'poker', players: [] } })).status, 400);
  const hist = await (await api('/history')).json();
  assert.equal(hist.length, 2);
  const stats = await (await api('/stats')).json();
  assert.deepEqual(stats, { games: 2, eliminateGames: 1, todGames: 1, rounds: 3, truths: 1, dares: 1, done: 1, skipped: 1 });
  assert.equal((await (await api('/history', { id: 8 })).json()).length, 0, 'history is per user');
});

test('API: custom prompts', async () => {
  let r = await api('/prompts', { method: 'POST', body: { kind: 'truth', text: 'What is your favourite food?' } });
  assert.equal(r.status, 201);
  const p = await r.json();
  assert.equal((await api('/prompts', { method: 'POST', body: { kind: 'truth', text: 'what is your favourite food?' } })).status, 409);
  assert.equal((await api('/prompts', { method: 'POST', body: { kind: 'evil', text: 'x' } })).status, 400);
  assert.equal((await (await api('/prompts')).json()).length, 1);
  assert.equal((await api(`/prompts/${p.id}`, { method: 'DELETE', id: 8 })).status, 404, 'cannot delete others');
  assert.equal((await api(`/prompts/${p.id}`, { method: 'DELETE' })).status, 200);
});

function client(id, name) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws');
  const queue = [];
  const waiters = [];
  ws.on('message', (m) => {
    const msg = JSON.parse(m);
    const w = waiters.findIndex((x) => x.pred(msg));
    if (w >= 0) waiters.splice(w, 1)[0].resolve(msg);
    else queue.push(msg);
  });
  const next = (pred = () => true) => {
    const i = queue.findIndex(pred);
    if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve) => waiters.push({ pred, resolve }));
  };
  const open = new Promise((r) => ws.on('open', r));
  return {
    ws, next,
    async hello() { await open; ws.send(JSON.stringify({ t: 'hello', auth: `tma ${initFor(id, name)}` })); return next((m) => m.t === 'welcome'); },
    send: (m) => ws.send(JSON.stringify(m)),
  };
}

test('WebSocket rooms: unauthenticated rejected, state synced, server picks the target', async () => {
  const bad = client(1, 'x');
  await new Promise((r) => bad.ws.on('open', r));
  bad.send({ t: 'hello', auth: 'tma nope' });
  assert.equal((await bad.next()).code, 'unauthorized');
  bad.ws.close();

  const a = client(100, 'Host');
  const b = client(200, 'Guest');
  await a.hello();
  await b.hello();
  a.send({ t: 'create', game: 'eliminate', players: ['A', 'B', 'C'] });
  const created = await a.next((m) => m.t === 'state');
  b.send({ t: 'join', code: created.code });
  const joinedB = await b.next((m) => m.t === 'state');
  assert.equal(joinedB.members.length, 2);
  await a.next((m) => m.t === 'state'); // broadcast of the join

  b.send({ t: 'action', action: { type: 'start' } });
  await a.next((m) => m.t === 'state' && m.state.phase === 'ready');
  a.send({ t: 'action', action: { type: 'spin' } });
  const sa = await a.next((m) => m.t === 'state' && m.state.phase === 'spinning');
  const sb = await b.next((m) => m.t === 'state' && m.state.phase === 'spinning');
  assert.deepEqual(sa.state.spin, sb.state.spin, 'both phones get the same spin result');

  // both clients report the end of the animation; only one is applied
  a.send({ t: 'action', action: { type: 'spinEnd', spinId: sa.state.spin.id } });
  b.send({ t: 'action', action: { type: 'spinEnd', spinId: sa.state.spin.id } });
  const res = await b.next((m) => m.t === 'state' && m.state.phase === 'result');
  assert.equal(res.state.selectedId, sa.state.spin.targetId);

  a.send({ t: 'action', action: { type: 'hack' } });
  assert.equal((await a.next((m) => m.t === 'error')).code, 'badAction');
  a.ws.close();
  b.ws.close();
});

test('Mafia room: each phone receives only its own role; actor is decided by the server', async () => {
  const cs = [client(501, 'Host'), client(502, 'B'), client(503, 'C'), client(504, 'D')];
  for (const c of cs) await c.hello();
  cs[0].send({ t: 'create', game: 'mafia', players: [] });
  const created = await cs[0].next((m) => m.t === 'state');
  assert.equal(created.state.game, 'mafia');
  for (const c of cs.slice(1)) {
    c.send({ t: 'join', code: created.code });
    await c.next((m) => m.t === 'state');
  }
  // a non-host cannot start, even if it pretends to be the host
  cs[1].send({ t: 'action', action: { type: 'start', by: 501 } });
  assert.equal((await cs[1].next((m) => m.t === 'error')).code, 'hostOnly');
  cs[0].send({ t: 'action', action: { type: 'start', members: [{ id: 1, name: 'fake' }] } });
  const views = await Promise.all(cs.map((c) => c.next((m) => m.t === 'state' && m.state.phase === 'reveal')));
  for (const [i, v] of views.entries()) {
    assert.equal(v.state.players.length, 4, 'server used the real room members');
    const visible = v.state.players.filter((p) => p.role);
    assert.equal(visible.length, 1, `phone ${i} sees exactly one role`);
    assert.equal(visible[0].uid, 501 + i, 'and it is its own');
    assert.equal(v.state.me.role, visible[0].role);
    assert.ok(!JSON.stringify(v.state).includes('"role":"mafia"') || v.state.me.role === 'mafia', 'mafia role not leaked');
  }
  const roles = views.map((v) => v.state.me.role).sort();
  assert.deepEqual(roles, ['civilian', 'civilian', 'civilian', 'mafia']);
  for (const c of cs) c.ws.close();
});
