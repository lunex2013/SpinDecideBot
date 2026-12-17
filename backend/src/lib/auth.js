import { validateInitData } from './telegramAuth.js';
import { HttpError } from './validate.js';

/**
 * Resolve a Telegram user from an auth string:
 *   "tma <initData>"  — signed Telegram Mini App initData (production)
 *   "dev <id>"        — local development only (DEV_AUTH=true)
 */
export function resolveUser(authString, config) {
  if (typeof authString !== 'string') return null;
  const [scheme, ...rest] = authString.split(' ');
  const value = rest.join(' ');
  if (scheme === 'tma') {
    const r = validateInitData(value, config.botToken, config.initDataMaxAge);
    return r.ok ? { ...r.user, startParam: r.startParam } : null;
  }
  if (scheme === 'dev' && config.devAuth) {
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0) return { id, first_name: `Dev ${id}` };
  }
  return null;
}

export function authMiddleware(config, repo) {
  return (req, _res, next) => {
    const user = resolveUser(req.get('authorization'), config);
    if (!user) return next(new HttpError(401, 'unauthorized'));
    repo.ensureUser(user);
    req.user = user;
    next();
  };
}

/** Tiny fixed-window rate limiter (per IP + path group). */
export function rateLimit({ windowMs = 60_000, max = 120 } = {}) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, _res, next) => {
    const key = req.ip;
    const n = (hits.get(key) ?? 0) + 1;
    hits.set(key, n);
    if (n > max) return next(new HttpError(429, 'rateLimited'));
    next();
  };
}
