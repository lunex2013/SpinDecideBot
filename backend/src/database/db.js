import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DEFAULT_SETTINGS, sanitizeSettings, LANGUAGES } from '../lib/validate.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY,           -- Telegram user id
  first_name  TEXT,
  username    TEXT,
  language    TEXT,                          -- 'ru' | 'en' | 'uz' (shared by bot and Mini App)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data        TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS history (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id  TEXT NOT NULL,
  game        TEXT NOT NULL,
  players     TEXT NOT NULL,                 -- JSON array of names
  winner      TEXT,
  rounds      INTEGER NOT NULL DEFAULT 0,
  data        TEXT NOT NULL DEFAULT '{}',    -- JSON (log, eliminated order, ...)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, session_id)
);
CREATE INDEX IF NOT EXISTS history_user_time ON history(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS custom_prompts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('truth','dare')),
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS custom_prompts_user ON custom_prompts(user_id);
`;

export const LIMITS = { historyPerUser: 100, promptsPerUser: 300 };

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return createRepo(db);
}

function createRepo(db) {
  const now = () => Date.now();
  const st = {
    upsertUser: db.prepare(`
      INSERT INTO users (id, first_name, username, created_at, updated_at)
      VALUES (@id, @first_name, @username, @now, @now)
      ON CONFLICT(id) DO UPDATE SET first_name = excluded.first_name, username = excluded.username, updated_at = excluded.updated_at`),
    getUser: db.prepare('SELECT * FROM users WHERE id = ?'),
    setLang: db.prepare('UPDATE users SET language = ?, updated_at = ? WHERE id = ?'),
    getSettings: db.prepare('SELECT data FROM settings WHERE user_id = ?'),
    putSettings: db.prepare(`
      INSERT INTO settings (user_id, data, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`),
    listHistory: db.prepare('SELECT * FROM history WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?'),
    allHistory: db.prepare('SELECT game, rounds, data FROM history WHERE user_id = ?'),
    upsertHistory: db.prepare(`
      INSERT INTO history (user_id, session_id, game, players, winner, rounds, data, created_at, updated_at)
      VALUES (@user_id, @session_id, @game, @players, @winner, @rounds, @data, @now, @now)
      ON CONFLICT(user_id, session_id) DO UPDATE SET players = excluded.players, winner = excluded.winner,
        rounds = excluded.rounds, data = excluded.data, updated_at = excluded.updated_at`),
    trimHistory: db.prepare(`
      DELETE FROM history WHERE user_id = ? AND session_id NOT IN
        (SELECT session_id FROM history WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?)`),
    clearHistory: db.prepare('DELETE FROM history WHERE user_id = ?'),
    listPrompts: db.prepare('SELECT id, kind, text, created_at FROM custom_prompts WHERE user_id = ? ORDER BY id'),
    countPrompts: db.prepare('SELECT COUNT(*) AS n FROM custom_prompts WHERE user_id = ?'),
    findPrompt: db.prepare('SELECT id FROM custom_prompts WHERE user_id = ? AND kind = ? AND lower(text) = lower(?)'),
    addPrompt: db.prepare('INSERT INTO custom_prompts (user_id, kind, text, created_at) VALUES (?, ?, ?, ?)'),
    delPrompt: db.prepare('DELETE FROM custom_prompts WHERE id = ? AND user_id = ?'),
    countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
    countNewUsers: db.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?'),
    countActiveUsers: db.prepare('SELECT COUNT(*) AS n FROM users WHERE updated_at >= ?'),
    countGames: db.prepare('SELECT COUNT(*) AS n FROM history'),
    countGamesSince: db.prepare('SELECT COUNT(*) AS n FROM history WHERE created_at >= ?'),
  };

  const ensureUser = (u) => {
    st.upsertUser.run({ id: u.id, first_name: u.first_name ?? null, username: u.username ?? null, now: now() });
    return st.getUser.get(u.id);
  };

  const startedAt = now();

  return {
    raw: db,
    ensureUser,

    /** Bot-wide numbers for the admin /stats command. */
    globalStats() {
      const DAY = 24 * 60 * 60 * 1000;
      const t = now();
      const since = { day: t - DAY, week: t - 7 * DAY, month: t - 30 * DAY };
      const pick = (stmt, arg) => (arg === undefined ? stmt.get() : stmt.get(arg)).n;
      return {
        startedAt,
        users: pick(st.countUsers),
        newUsers: { day: pick(st.countNewUsers, since.day), week: pick(st.countNewUsers, since.week), month: pick(st.countNewUsers, since.month) },
        activeUsers: { day: pick(st.countActiveUsers, since.day), week: pick(st.countActiveUsers, since.week), month: pick(st.countActiveUsers, since.month) },
        games: pick(st.countGames),
        gamesToday: pick(st.countGamesSince, since.day),
      };
    },
    getUser: (id) => st.getUser.get(id) ?? null,

    getLanguage(id) {
      return st.getUser.get(id)?.language ?? null;
    },
    setLanguage(user, lang) {
      if (!LANGUAGES.includes(lang)) throw new Error('bad language');
      ensureUser(user);
      st.setLang.run(lang, now(), user.id);
      // keep Mini App settings in sync with the bot
      const s = this.getSettings(user.id);
      st.putSettings.run(user.id, JSON.stringify({ ...s, language: lang }), now());
    },

    getSettings(userId) {
      const row = st.getSettings.get(userId);
      let data = {};
      if (row) {
        try { data = JSON.parse(row.data); } catch { data = {}; }
      }
      const s = sanitizeSettings(data, DEFAULT_SETTINGS);
      if (!s.language) s.language = st.getUser.get(userId)?.language ?? null;
      return s;
    },
    putSettings(userId, input) {
      const merged = sanitizeSettings(input, this.getSettings(userId));
      st.putSettings.run(userId, JSON.stringify(merged), now());
      if (merged.language) st.setLang.run(merged.language, now(), userId);
      return merged;
    },

    listHistory(userId, limit = 30) {
      return st.listHistory.all(userId, Math.min(Math.max(1, limit), LIMITS.historyPerUser)).map((r) => ({
        sessionId: r.session_id,
        game: r.game,
        players: JSON.parse(r.players),
        winner: r.winner,
        rounds: r.rounds,
        data: JSON.parse(r.data),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    },
    saveHistory(userId, entry) {
      db.transaction(() => {
        st.upsertHistory.run({
          user_id: userId,
          session_id: entry.sessionId,
          game: entry.game,
          players: JSON.stringify(entry.players),
          winner: entry.winner ?? null,
          rounds: entry.rounds,
          data: JSON.stringify(entry.data ?? {}),
          now: now(),
        });
        st.trimHistory.run(userId, userId, LIMITS.historyPerUser);
      })();
    },
    clearHistory(userId) {
      st.clearHistory.run(userId);
    },
    stats(userId) {
      const out = { games: 0, eliminateGames: 0, todGames: 0, rounds: 0, truths: 0, dares: 0, done: 0, skipped: 0 };
      for (const r of st.allHistory.all(userId)) {
        out.games++;
        out.rounds += r.rounds;
        if (r.game === 'eliminate') out.eliminateGames++;
        if (r.game === 'tod') {
          out.todGames++;
          let data = {};
          try { data = JSON.parse(r.data); } catch { /* ignore */ }
          for (const l of data.log ?? []) {
            if (l.kind === 'truth') out.truths++;
            if (l.kind === 'dare') out.dares++;
            if (l.result === 'done') out.done++;
            if (l.result === 'skip') out.skipped++;
          }
        }
      }
      return out;
    },

    listPrompts(userId) {
      return st.listPrompts.all(userId).map((r) => ({ id: r.id, kind: r.kind, text: r.text, createdAt: r.created_at }));
    },
    addPrompt(userId, kind, text) {
      if (st.countPrompts.get(userId).n >= LIMITS.promptsPerUser) return { error: 'limit' };
      if (st.findPrompt.get(userId, kind, text)) return { error: 'duplicate' };
      const info = st.addPrompt.run(userId, kind, text, now());
      return { prompt: { id: Number(info.lastInsertRowid), kind, text, createdAt: now() } };
    },
    deletePrompt(userId, id) {
      return st.delPrompt.run(id, userId).changes > 0;
    },
  };
}
