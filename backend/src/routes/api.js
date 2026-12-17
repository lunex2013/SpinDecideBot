import express from 'express';
import { GAME_IDS, MAX_CUSTOM_PROMPT_LENGTH, MAX_NAME_LENGTH } from '@spin-bot/shared';
import { authMiddleware, rateLimit } from '../lib/auth.js';
import { HttpError, cleanText } from '../lib/validate.js';

export function apiRouter({ config, repo, rooms }) {
  const r = express.Router();
  r.use(express.json({ limit: '64kb' }));
  r.use(rateLimit({ windowMs: 60_000, max: 240 }));

  // ---- public ----
  r.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.count() }));
  r.get('/config', (_req, res) =>
    res.json({
      botUsername: config.botUsername,
      appName: 'Spin Bot',
      webAppShortName: config.webAppShortName || null,
      multiplayer: true,
      authRequired: !config.devAuth,
    }),
  );

  // ---- authenticated ----
  const auth = authMiddleware(config, repo);

  r.post('/auth', auth, (req, res) => {
    res.json({
      user: { id: req.user.id, firstName: req.user.first_name ?? '', username: req.user.username ?? null },
      settings: repo.getSettings(req.user.id),
      startParam: req.user.startParam ?? null,
    });
  });

  r.get('/settings', auth, (req, res) => res.json(repo.getSettings(req.user.id)));
  r.put('/settings', auth, (req, res) => res.json(repo.putSettings(req.user.id, req.body)));

  r.get('/history', auth, (req, res) => {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    res.json(repo.listHistory(req.user.id, limit));
  });

  r.put('/history/:sessionId', auth, (req, res) => {
    const sessionId = String(req.params.sessionId);
    if (!/^[a-z0-9]{6,32}$/.test(sessionId)) throw new HttpError(400, 'badSession');
    const b = req.body ?? {};
    if (!GAME_IDS.includes(b.game)) throw new HttpError(400, 'badGame');
    if (!Array.isArray(b.players) || b.players.length > 50) throw new HttpError(400, 'badPlayers');
    const players = b.players.map((p) => cleanText(p, MAX_NAME_LENGTH)).filter(Boolean);
    const rounds = Number.isInteger(b.rounds) && b.rounds >= 0 && b.rounds < 100000 ? b.rounds : 0;
    const winner = b.winner ? cleanText(b.winner, MAX_NAME_LENGTH) : null;
    const log = Array.isArray(b.data?.log)
      ? b.data.log.slice(-200).map((l) => ({
          name: cleanText(l?.name, MAX_NAME_LENGTH),
          kind: ['truth', 'dare', 'out'].includes(l?.kind) ? l.kind : 'out',
          ...(['done', 'skip', 'next'].includes(l?.result) ? { result: l.result } : {}),
        }))
      : [];
    repo.saveHistory(req.user.id, { sessionId, game: b.game, players, winner, rounds, data: { log } });
    res.json({ ok: true });
  });

  r.delete('/history', auth, (req, res) => {
    repo.clearHistory(req.user.id);
    res.json({ ok: true });
  });

  r.get('/stats', auth, (req, res) => res.json(repo.stats(req.user.id)));

  r.get('/prompts', auth, (req, res) => res.json(repo.listPrompts(req.user.id)));
  r.post('/prompts', auth, (req, res) => {
    const kind = req.body?.kind;
    if (kind !== 'truth' && kind !== 'dare') throw new HttpError(400, 'badKind');
    const text = cleanText(req.body?.text, MAX_CUSTOM_PROMPT_LENGTH);
    if (text.length < 3) throw new HttpError(400, 'tooShort');
    const out = repo.addPrompt(req.user.id, kind, text);
    if (out.error) throw new HttpError(out.error === 'limit' ? 400 : 409, out.error);
    res.status(201).json(out.prompt);
  });
  r.delete('/prompts/:id', auth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) throw new HttpError(400, 'badId');
    if (!repo.deletePrompt(req.user.id, id)) throw new HttpError(404, 'notFound');
    res.json({ ok: true });
  });

  r.use((_req, _res, next) => next(new HttpError(404, 'notFound')));

  // eslint-disable-next-line no-unused-vars
  r.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.code });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'badJson' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'tooLarge' });
    console.error('[api] unexpected error', err);
    res.status(500).json({ error: 'internal' });
  });

  return r;
}
