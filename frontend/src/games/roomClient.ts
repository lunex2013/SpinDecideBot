import type { Action, GameId, GameState } from '@spin-bot/shared';
import { wsUrl } from '../lib/api';

export type RoomStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomSnapshot {
  status: RoomStatus;
  code: string | null;
  state: GameState | null;
  members: { id: number; name: string }[];
  hostId: number | null;
  me: { id: number; name: string } | null;
}

type Listener = (s: RoomSnapshot) => void;
type ErrorListener = (code: string) => void;

/**
 * WebSocket client for multiplayer rooms. The server owns the game state and all
 * random decisions; this client only sends intents and renders what it receives.
 * Reconnects automatically and re-joins the room.
 */
export class RoomClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private errorListeners = new Set<ErrorListener>();
  private queue: unknown[] = [];
  private retry = 0;
  private closedByUser = false;
  private pingTimer: number | undefined;
  snap: RoomSnapshot = { status: 'idle', code: null, state: null, members: [], hostId: null, me: null };

  constructor(private auth: string) {}

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  onError(fn: ErrorListener) {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  private set(patch: Partial<RoomSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const l of this.listeners) l(this.snap);
  }

  private connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.closedByUser = false;
    this.set({ status: this.retry ? 'reconnecting' : 'connecting' });
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', auth: this.auth }));
    };
    ws.onmessage = (ev) => {
      let msg: { t: string; [k: string]: unknown };
      try {
        msg = JSON.parse(ev.data as string);
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        this.retry = 0;
        this.set({ status: 'open', me: msg.user as RoomSnapshot['me'] });
        // re-join after a reconnect
        if (this.snap.code && !this.queue.length) this.raw({ t: 'join', code: this.snap.code });
        const q = this.queue;
        this.queue = [];
        q.forEach((m) => this.raw(m));
        window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.raw({ t: 'ping' }), 25_000);
      } else if (msg.t === 'state') {
        this.set({
          code: msg.code as string,
          state: msg.state as GameState,
          members: msg.members as RoomSnapshot['members'],
          hostId: msg.hostId as number,
        });
      } else if (msg.t === 'error') {
        const code = String(msg.code);
        if (code === 'roomNotFound' || code === 'roomClosed') this.set({ code: null, state: null, members: [] });
        if (code === 'unauthorized') {
          this.closedByUser = true;
          ws.close();
          this.set({ status: 'closed' });
        }
        for (const l of this.errorListeners) l(code);
      }
    };
    ws.onclose = () => {
      window.clearInterval(this.pingTimer);
      if (this.closedByUser) return this.set({ status: 'closed' });
      this.retry++;
      this.set({ status: 'reconnecting' });
      const delay = Math.min(10_000, 500 * 2 ** Math.min(this.retry, 5));
      window.setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => {
      /* handled by onclose */
    };
  }

  private raw(m: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private send(m: unknown) {
    if (this.snap.status === 'open' && this.ws?.readyState === WebSocket.OPEN) this.raw(m);
    else {
      this.queue.push(m);
      this.connect();
    }
  }

  create(game: GameId, players: string[]) {
    this.send({ t: 'create', game, players });
  }

  join(code: string) {
    this.send({ t: 'join', code: code.toUpperCase() });
  }

  action(action: Action) {
    this.send({ t: 'action', action });
  }

  leave() {
    this.raw({ t: 'leave' });
    this.set({ code: null, state: null, members: [], hostId: null });
  }

  close() {
    this.closedByUser = true;
    window.clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
    this.set({ status: 'closed', code: null, state: null, members: [] });
  }
}
