import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GameId, GameState, LogEntry } from '@spin-bot/shared';
import { makeT, isLang, detectLang, type Lang, type Translate, type TKey } from '../translations';
import { load, save } from '../lib/storage';
import { api, authString, setAuth, ApiError } from '../lib/api';
import { inTelegram, getStartParam, telegramLanguage, haptics } from '../lib/telegram';
import { setSoundEnabled } from '../lib/sound';
import { RoomClient } from '../games/roomClient';

// ---------- types ----------
export interface Settings {
  language: Lang | null;
  sound: boolean;
  animations: boolean;
  confetti: boolean;
  haptics: boolean;
  spinSpeed: 'fast' | 'normal' | 'slow';
}

export const DEFAULT_SETTINGS: Settings = {
  language: null,
  sound: true,
  animations: true,
  confetti: true,
  haptics: true,
  spinSpeed: 'normal',
};

export type Route =
  | { name: 'lang' }
  | { name: 'home' }
  | { name: 'game'; game: GameId }
  | { name: 'room'; code?: string }
  | { name: 'help' }
  | { name: 'settings' }
  | { name: 'history' }
  | { name: 'prompts' };

export interface HistoryEntry {
  sessionId: string;
  game: GameId;
  players: string[];
  winner: string | null;
  rounds: number;
  data: { log: LogEntry[] };
  finished?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CustomPrompt {
  id: string;
  serverId?: number;
  kind: 'truth' | 'dare';
  text: string;
}

export interface Stats {
  games: number;
  eliminateGames: number;
  todGames: number;
  rounds: number;
  truths: number;
  dares: number;
  done: number;
  skipped: number;
}

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'success';
}

interface ConfirmRequest {
  title: string;
  text?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

interface AppCtx {
  settings: Settings;
  updateSettings(patch: Partial<Settings>): void;
  lang: Lang;
  t: Translate;
  route: Route;
  direction: 'forward' | 'back';
  navigate(r: Route, opts?: { replace?: boolean }): void;
  back(): void;
  home(): void;
  canGoBack: boolean;
  toasts: Toast[];
  toast(text: string, kind?: Toast['kind']): void;
  toastError(code: string): void;
  confirmReq: ConfirmRequest | null;
  confirm(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean>;
  closeConfirm(ok: boolean): void;
  history: HistoryEntry[];
  recordGame(state: GameState): void;
  clearHistory(): Promise<void>;
  stats: Stats;
  customPrompts: CustomPrompt[];
  addPrompt(kind: 'truth' | 'dare', text: string): Promise<boolean>;
  deletePrompt(id: string): Promise<void>;
  online: { synced: boolean; auth: string | null; multiplayer: boolean; botUsername: string; shortName: string | null };
  getRoom(): RoomClient | null;
  user: { id: number; firstName: string } | null;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

// ---------- helpers ----------
export function computeStats(history: HistoryEntry[]): Stats {
  const s: Stats = { games: 0, eliminateGames: 0, todGames: 0, rounds: 0, truths: 0, dares: 0, done: 0, skipped: 0 };
  for (const h of history) {
    s.games++;
    s.rounds += h.rounds;
    if (h.game === 'eliminate') s.eliminateGames++;
    else if (h.game === 'tod') {
      s.todGames++;
      for (const l of h.data?.log ?? []) {
        if (l.kind === 'truth') s.truths++;
        if (l.kind === 'dare') s.dares++;
        if (l.result === 'done') s.done++;
        if (l.result === 'skip') s.skipped++;
      }
    }
  }
  return s;
}

function initialLanguage(): Lang | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('lang');
  const stored = load<Settings>('settings', DEFAULT_SETTINGS).language;
  if (isLang(stored)) return stored;
  // the bot passes ?lang=.. — the user already chose the language in the bot
  if (isLang(fromUrl)) return fromUrl;
  return null;
}

function initialRoute(lang: Lang | null): Route {
  if (!lang) return { name: 'lang' };
  return { name: 'home' };
}

const errorKeys: Record<string, TKey> = {
  empty: 'errors.empty',
  duplicate: 'errors.duplicate',
  tooLong: 'errors.tooLong',
  tooMany: 'errors.tooMany',
  notEnough: 'errors.notEnough',
  locked: 'errors.locked',
  badPhase: 'errors.badPhase',
  notFound: 'errors.notFound',
  emptyPool: 'errors.emptyPool',
  network: 'errors.network',
  roomNotFound: 'errors.roomNotFound',
  roomClosed: 'errors.roomClosed',
  roomFull: 'errors.roomFull',
  serverFull: 'errors.serverFull',
  unauthorized: 'errors.unauthorized',
  rateLimited: 'errors.rateLimited',
  tooShort: 'errors.tooShort',
  limit: 'errors.limit',
  badAction: 'errors.badAction',
  badCodeLocal: 'errors.badCode',
  notEnoughMafia: 'errors.notEnoughMafia',
  tooManyMafia: 'errors.tooManyMafia',
  hostOnly: 'errors.hostOnly',
  badTarget: 'errors.badTarget',
  selfHealTwice: 'errors.selfHealTwice',
  needTarget: 'errors.needTarget',
  roleOut: 'errors.roleOut',
  notYourRole: 'errors.notYourRole',
  spectator: 'errors.spectator',
  notPlayer: 'errors.notPlayer',
};

// ---------- provider ----------
export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => {
    const s = { ...DEFAULT_SETTINGS, ...load<Partial<Settings>>('settings', {}) };
    s.language = initialLanguage();
    return s;
  });
  const lang: Lang = settings.language ?? detectLang(telegramLanguage()) ?? 'en';
  const t = useMemo(() => makeT(lang), [lang]);

  const [stack, setStack] = useState<Route[]>(() => [initialRoute(settings.language)]);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const route = stack[stack.length - 1];

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => load<HistoryEntry[]>('history', []));
  const [customPrompts, setCustomPrompts] = useState<CustomPrompt[]>(() => load<CustomPrompt[]>('prompts', []));
  const [online, setOnline] = useState<AppCtx['online']>({ synced: false, auth: null, multiplayer: false, botUsername: 'SpinDecideBot', shortName: null });
  const [user, setUser] = useState<AppCtx['user']>(null);
  const roomRef = useRef<RoomClient | null>(null);
  const settingsTimer = useRef<number>();

  // persist + apply side effects
  useEffect(() => {
    save('settings', settings);
    setSoundEnabled(settings.sound);
    haptics.enabled = settings.haptics;
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle('no-anim', !settings.animations);
  }, [settings, lang]);
  useEffect(() => save('history', history.slice(0, 100)), [history]);
  useEffect(() => save('prompts', customPrompts), [customPrompts]);

  // ---- toasts ----
  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts.slice(-2), { id, text, kind }]);
    window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 2800);
  }, []);
  const toastError = useCallback(
    (code: string) => {
      haptics.notify('error');
      toast(t(errorKeys[code] ?? 'errors.generic'), 'error');
    },
    [t, toast],
  );

  // ---- navigation ----
  const navigate = useCallback((r: Route, opts?: { replace?: boolean }) => {
    setDirection('forward');
    setStack((s) => (opts?.replace ? [...s.slice(0, -1), r] : [...s, r]));
  }, []);
  const back = useCallback(() => {
    setDirection('back');
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : [{ name: 'home' }]));
  }, []);
  const home = useCallback(() => {
    setDirection('back');
    setStack([{ name: 'home' }]);
  }, []);

  // ---- confirm dialog ----
  const confirm = useCallback(
    (opts: Omit<ConfirmRequest, 'resolve'>) => new Promise<boolean>((resolve) => setConfirmReq({ ...opts, resolve })),
    [],
  );
  const closeConfirm = useCallback(
    (ok: boolean) => {
      confirmReq?.resolve(ok);
      setConfirmReq(null);
    },
    [confirmReq],
  );

  // ---- server sync ----
  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((s) => {
        const next = { ...s, ...patch };
        if (online.synced) {
          window.clearTimeout(settingsTimer.current);
          settingsTimer.current = window.setTimeout(() => {
            api('/settings', { method: 'PUT', body: next }).catch(() => {});
          }, 400);
        }
        return next;
      });
    },
    [online.synced],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      type Cfg = { authRequired: boolean; multiplayer: boolean; botUsername: string; webAppShortName: string | null };
      let cfg: Cfg;
      try {
        cfg = await api<Cfg>('/config');
      } catch {
        return; // offline / static hosting: everything keeps working locally
      }
      const meta = { botUsername: cfg.botUsername, shortName: cfg.webAppShortName };
      const a = authString(!cfg.authRequired);
      if (!a) {
        setOnline({ synced: false, auth: null, multiplayer: false, ...meta });
        return;
      }
      setAuth(a);
      try {
        const res = await api<{ user: { id: number; firstName: string }; settings: Settings }>('/auth', { method: 'POST' });
        if (cancelled) return;
        setUser(res.user);
        // merge settings: local choice wins if the server has never seen a language
        setSettings((local) => {
          const merged = res.settings.language ? { ...local, ...res.settings } : local;
          if (!res.settings.language && local.language) api('/settings', { method: 'PUT', body: local }).catch(() => {});
          return merged;
        });
        if (res.settings.language) {
          setStack((s) => (s.length === 1 && s[0].name === 'lang' ? [{ name: 'home' }] : s));
        }
        // history: union of server + local (local may contain offline games)
        const serverHistory = await api<HistoryEntry[]>('/history?limit=100');
        setHistory((local) => {
          const map = new Map<string, HistoryEntry>();
          for (const h of serverHistory) map.set(h.sessionId, { ...h, finished: h.game === 'eliminate' ? !!h.winner : true });
          for (const h of local) {
            const s = map.get(h.sessionId);
            if (!s || s.updatedAt < h.updatedAt) {
              map.set(h.sessionId, h);
              api(`/history/${h.sessionId}`, { method: 'PUT', body: h }).catch(() => {});
            }
          }
          return [...map.values()].sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 100);
        });
        // custom prompts: upload local-only ones, then take the server list
        const localOnly = load<CustomPrompt[]>('prompts', []).filter((p) => !p.serverId);
        for (const p of localOnly) {
          await api('/prompts', { method: 'POST', body: { kind: p.kind, text: p.text } }).catch(() => {});
        }
        const serverPrompts = await api<{ id: number; kind: 'truth' | 'dare'; text: string }[]>('/prompts');
        if (!cancelled) {
          setCustomPrompts(serverPrompts.map((p) => ({ id: `s${p.id}`, serverId: p.id, kind: p.kind, text: p.text })));
          setOnline({ synced: true, auth: a, multiplayer: cfg.multiplayer, ...meta });
        }
      } catch {
        if (!cancelled) setOnline({ synced: false, auth: inTelegram || !cfg.authRequired ? a : null, multiplayer: cfg.multiplayer, ...meta });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // deep link into a room: t.me/<bot>/<app>?startapp=room_ABCDE or ?room=ABCDE
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (deepLinkHandled.current || !online.auth || !settings.language) return;
    deepLinkHandled.current = true;
    const sp = getStartParam();
    const url = new URL(window.location.href);
    const code = (/^room_([A-Z0-9]{5})$/i.exec(sp ?? '')?.[1] ?? url.searchParams.get('room') ?? '').toUpperCase();
    if (/^[A-Z0-9]{5}$/.test(code)) navigate({ name: 'room', code });
  }, [online.auth, settings.language, navigate]);

  const getRoom = useCallback(() => {
    if (!online.auth) return null;
    if (!roomRef.current) roomRef.current = new RoomClient(online.auth);
    return roomRef.current;
  }, [online.auth]);

  // ---- history ----
  const recordGame = useCallback(
    (state: GameState) => {
      if (state.rounds === 0) return;
      const now = Date.now();
      // Mafia stores the winning team ('town' | 'mafia'); other games store the winner's name.
      const winner =
        state.game === 'mafia'
          ? state.winner ?? null
          : state.winnerId
            ? state.players.find((p) => p.id === state.winnerId)?.name ?? null
            : null;
      const entry: HistoryEntry = {
        sessionId: state.sessionId,
        game: state.game,
        players: state.players.map((p) => p.name),
        winner,
        rounds: state.rounds,
        data: { log: state.log.slice(-200) },
        finished: state.game === 'eliminate' ? state.phase === 'winner' : state.game === 'mafia' ? state.phase === 'over' : true,
        createdAt: state.startedAt,
        updatedAt: now,
      };
      setHistory((h) => [entry, ...h.filter((x) => x.sessionId !== entry.sessionId)].slice(0, 100));
      if (online.synced) api(`/history/${entry.sessionId}`, { method: 'PUT', body: entry }).catch(() => {});
    },
    [online.synced],
  );

  const clearHistory = useCallback(async () => {
    setHistory([]);
    if (online.synced) await api('/history', { method: 'DELETE' }).catch(() => {});
  }, [online.synced]);

  const stats = useMemo(() => computeStats(history), [history]);

  // ---- custom prompts ----
  const addPrompt = useCallback(
    async (kind: 'truth' | 'dare', raw: string) => {
      const text = raw.replace(/\s+/g, ' ').trim().slice(0, 200);
      if (text.length < 3) {
        toastError('tooShort');
        return false;
      }
      if (customPrompts.some((p) => p.kind === kind && p.text.toLowerCase() === text.toLowerCase())) {
        toast(t('prompts.duplicate'), 'error');
        return false;
      }
      let serverId: number | undefined;
      if (online.synced) {
        try {
          serverId = (await api<{ id: number }>('/prompts', { method: 'POST', body: { kind, text } })).id;
        } catch (e) {
          if (e instanceof ApiError && e.status !== 0) {
            toastError(e.code);
            return false;
          }
        }
      }
      setCustomPrompts((ps) => [...ps, { id: serverId ? `s${serverId}` : `l${Date.now()}`, serverId, kind, text }]);
      toast(t('prompts.added'), 'success');
      return true;
    },
    [customPrompts, online.synced, t, toast, toastError],
  );

  const deletePrompt = useCallback(
    async (id: string) => {
      const p = customPrompts.find((x) => x.id === id);
      setCustomPrompts((ps) => ps.filter((x) => x.id !== id));
      if (p?.serverId && online.synced) await api(`/prompts/${p.serverId}`, { method: 'DELETE' }).catch(() => {});
    },
    [customPrompts, online.synced],
  );

  const value: AppCtx = {
    settings,
    updateSettings,
    lang,
    t,
    route,
    direction,
    navigate,
    back,
    home,
    canGoBack: stack.length > 1 || route.name !== 'home',
    toasts,
    toast,
    toastError,
    confirmReq,
    confirm,
    closeConfirm,
    history,
    recordGame,
    clearHistory,
    stats,
    customPrompts,
    addPrompt,
    deletePrompt,
    online,
    getRoom,
    user,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
