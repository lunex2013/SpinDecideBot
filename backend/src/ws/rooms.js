import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createGame, reduce, viewFor, GAME_IDS, GAMES, MAX_PLAYERS, normalizeName, MAX_NAME_LENGTH } from '@spin-bot/shared';
import { resolveUser } from '../lib/auth.js';

/**
 * Multiplayer rooms over WebSocket.
 *
 * The server is the single source of truth: every action (add player, spin,
 * choose truth/dare, ...) is applied with the shared engine using a
 * cryptographically secure rng on the server, and the resulting state is
 * broadcast to every member. All phones therefore show the same wheel,
 * the same target sector and the same question.
 *
 * Protocol (JSON messages):
 *   client -> server
 *     { t: 'hello',  auth: 'tma <initData>' | 'dev <id>' }
 *     { t: 'create', game: 'eliminate'|'tod', players: string[] }
 *     { t: 'join',   code: 'ABCDE' }
 *     { t: 'action', action: {...engine action} }
 *     { t: 'leave' }
 *     { t: 'ping' }
 *   server -> client
 *     { t: 'welcome', user }
 *     { t: 'state', code, state, members, hostId }
 *     { t: 'error', code }
 *     { t: 'pong' }
 *
 * Rooms live in memory (lost on restart). For horizontal scaling move them
 * to Redis and fan out with pub/sub.
 */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_MS = 3 * 60 * 60 * 1000;
const EMPTY_ROOM_MS = 15 * 60 * 1000;
const MAX_ROOMS = 5000;
const MAX_MEMBERS = 50;
const ALLOWED_ACTIONS = new Set([
  'add', 'remove', 'rename', 'start', 'edit', 'spin', 'spinEnd', 'continue', 'choose', 'resolve', 'restart', 'toSetup',
  // Mafia
  'setOption', 'ready', 'nightAct', 'toDay', 'startVote', 'vote', 'nextNight', 'forceAdvance',
]);

function newCode(rooms) {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
}

const serverRng = () => crypto.randomInt(0, 2 ** 47) / 2 ** 47;

export function createRoomServer({ config }) {
  const rooms = new Map(); // code -> { code, state, hostId, members: Map<ws, user>, touched, emptySince }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

  const send = (ws, msg) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  const membersOf = (room) => {
    const seen = new Map();
    for (const u of room.members.values()) seen.set(u.id, { id: u.id, name: u.name });
    return [...seen.values()];
  };

  const broadcast = (room) => {
    const members = membersOf(room);
    if (GAMES[room.state.game]?.hiddenInfo) {
      // Mafia: every member gets their own view (own role, allies, own checks) — never the full state.
      for (const [ws, user] of room.members) {
        send(ws, { t: 'state', code: room.code, state: viewFor(room.state, user.id), members, hostId: room.hostId });
      }
      return;
    }
    const msg = { t: 'state', code: room.code, state: room.state, members, hostId: room.hostId };
    for (const ws of room.members.keys()) send(ws, msg);
  };

  const leave = (ws) => {
    const code = ws.roomCode;
    if (!code) return;
    ws.roomCode = null;
    const room = rooms.get(code);
    if (!room) return;
    room.members.delete(ws);
    if (room.members.size === 0) room.emptySince = Date.now();
    else broadcast(room);
  };

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (now - room.touched > ROOM_IDLE_MS || (room.members.size === 0 && now - room.emptySince > EMPTY_ROOM_MS)) {
        for (const ws of room.members.keys()) send(ws, { t: 'error', code: 'roomClosed' });
        rooms.delete(code);
      }
    }
  }, 60_000);
  sweep.unref();

  // keep-alive: drop dead connections
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.user = null;
    ws.roomCode = null;
    ws.msgCount = 0;
    const limiter = setInterval(() => (ws.msgCount = 0), 1000);
    ws.on('pong', () => (ws.isAlive = true));
    ws.on('close', () => {
      clearInterval(limiter);
      leave(ws);
    });

    ws.on('message', (raw) => {
      if (++ws.msgCount > 20) return send(ws, { t: 'error', code: 'rateLimited' });
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send(ws, { t: 'error', code: 'badJson' });
      }
      if (!msg || typeof msg.t !== 'string') return send(ws, { t: 'error', code: 'badMessage' });

      try {
        handle(ws, msg);
      } catch (e) {
        console.error('[ws] error', e);
        send(ws, { t: 'error', code: 'internal' });
      }
    });
  });

  function handle(ws, msg) {
    if (msg.t === 'ping') return send(ws, { t: 'pong' });

    if (msg.t === 'hello') {
      const user = resolveUser(msg.auth, config);
      if (!user) return send(ws, { t: 'error', code: 'unauthorized' });
      const name = normalizeName(user.first_name || user.username || `#${user.id}`).slice(0, MAX_NAME_LENGTH);
      ws.user = { id: user.id, name };
      return send(ws, { t: 'welcome', user: ws.user });
    }

    if (!ws.user) return send(ws, { t: 'error', code: 'unauthorized' });

    if (msg.t === 'create') {
      if (!GAME_IDS.includes(msg.game)) return send(ws, { t: 'error', code: 'badGame' });
      if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'error', code: 'serverFull' });
      const names = Array.isArray(msg.players) ? msg.players.slice(0, MAX_PLAYERS).filter((n) => typeof n === 'string') : [];
      leave(ws);
      const code = newCode(rooms);
      const room = {
        code,
        state:
          msg.game === 'mafia'
            ? createGame('mafia', [], serverRng, { mode: 'online', hostUid: ws.user.id })
            : createGame(msg.game, names, serverRng),
        hostId: ws.user.id,
        members: new Map(),
        touched: Date.now(),
        emptySince: Date.now(),
      };
      rooms.set(code, room);
      room.members.set(ws, ws.user);
      ws.roomCode = code;
      return broadcast(room);
    }

    if (msg.t === 'join') {
      const code = String(msg.code ?? '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { t: 'error', code: 'roomNotFound' });
      if (room.members.size >= MAX_MEMBERS) return send(ws, { t: 'error', code: 'roomFull' });
      if (ws.roomCode !== code) leave(ws);
      room.members.set(ws, ws.user);
      ws.roomCode = code;
      room.touched = Date.now();
      return broadcast(room);
    }

    if (msg.t === 'leave') {
      leave(ws);
      return send(ws, { t: 'left' });
    }

    if (msg.t === 'action') {
      const room = ws.roomCode && rooms.get(ws.roomCode);
      if (!room) return send(ws, { t: 'error', code: 'roomNotFound' });
      let action = msg.action;
      if (!action || !ALLOWED_ACTIONS.has(action.type)) return send(ws, { t: 'error', code: 'badAction' });
      // Who acts is decided by the server, never by the client.
      action = { ...action, by: ws.user.id };
      if (room.state.game === 'mafia' && action.type === 'start') action.members = membersOf(room);
      else delete action.members;
      const r = reduce(room.state, action, serverRng);
      if (r.error) {
        // a stale spinEnd simply means another member already finished the spin
        if (r.error !== 'stale') send(ws, { t: 'error', code: r.error });
        return;
      }
      room.state = r.state;
      room.touched = Date.now();
      return broadcast(room);
    }

    send(ws, { t: 'error', code: 'badMessage' });
  }

  return {
    wss,
    count: () => rooms.size,
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    },
    close() {
      clearInterval(sweep);
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
