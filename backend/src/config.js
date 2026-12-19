// Central configuration. All secrets come from environment variables (see ../../.env.example).
const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

export const config = {
  port: Number(process.env.PORT) || 3000,
  botToken: process.env.BOT_TOKEN || '',
  botUsername: (process.env.BOT_USERNAME || 'SpinDecideBot').replace(/^@/, ''),
  webAppUrl: process.env.WEBAPP_URL || '',
  /** Short name of the Mini App registered with /newapp in BotFather (for t.me/<bot>/<short> links). */
  webAppShortName: process.env.WEBAPP_SHORT_NAME || '',
  databasePath: process.env.DATABASE_PATH || new URL('../data/spinbot.sqlite', import.meta.url).pathname,
  /** Max age of Telegram initData in seconds. */
  initDataMaxAge: Number(process.env.INIT_DATA_MAX_AGE) || 86400,
  /** Run the Telegram bot inside the backend process (long polling or webhook). */
  runBot: bool(process.env.RUN_BOT, true),
  /** If set, the bot uses a webhook at <WEBHOOK_DOMAIN>/telegram/<secret path> instead of long polling. */
  webhookDomain: process.env.WEBHOOK_DOMAIN || '',
  webhookSecret: process.env.WEBHOOK_SECRET || '',
  /** Development only: allow requests without Telegram initData (local browser testing). */
  devAuth: bool(process.env.DEV_AUTH, false),
  corsOrigin: process.env.CORS_ORIGIN || '',
  serveFrontend: bool(process.env.SERVE_FRONTEND, true),
  /** Telegram user id that may use the /stats command. */
  adminId: (process.env.ADMIN_ID || '').trim(),
};
