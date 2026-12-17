import { getInitData } from './telegram';
import { load, save } from './storage';

// API base: same origin by default (backend serves the Mini App) or VITE_API_URL.
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** Auth header: signed Telegram initData, or a dev id when the server allows DEV_AUTH. */
export function authString(devAllowed: boolean): string | null {
  const initData = getInitData();
  if (initData) return `tma ${initData}`;
  if (devAllowed) {
    let id = load<number>('devId', 0);
    if (!id) {
      id = 1_000_000 + Math.floor(Math.random() * 1_000_000);
      save('devId', id);
    }
    return `dev ${id}`;
  }
  return null;
}

let auth: string | null = null;
export function setAuth(a: string | null) {
  auth = a;
}
export const hasAuth = () => !!auth;

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(`${BASE}/api${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: auth } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'generic');
    return data as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
  }
}

export function wsUrl(): string {
  const explicit = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicit) return explicit;
  if (BASE) return BASE.replace(/^http/, 'ws') + '/ws';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}
