import { config } from './config.js';
import { openDatabase } from './database/db.js';
import { createServer } from './app.js';

const repo = openDatabase(config.databasePath);

let bot = null;
if (config.runBot) {
  if (!config.botToken) {
    console.warn('[bot] BOT_TOKEN is not set — the Telegram bot is disabled, Mini App API still works.');
  } else if (!config.webAppUrl) {
    console.warn('[bot] WEBAPP_URL is not set — the bot needs a public HTTPS URL of the Mini App.');
  }
  if (config.botToken) {
    const { createBot } = await import('@spin-bot/bot');
    bot = createBot({
      token: config.botToken,
      webAppUrl: config.webAppUrl,
      webAppShortName: config.webAppShortName,
      botUsername: config.botUsername,
      adminId: config.adminId,
      store: {
        getStats: () => repo.globalStats(),
        getLanguage: (id) => repo.getLanguage(id),
        setLanguage: (user, lang) => repo.setLanguage(user, lang),
        touchUser: (user) => repo.ensureUser(user),
      },
      webhook: config.webhookDomain ? { domain: config.webhookDomain, secret: config.webhookSecret } : null,
    });
  }
}

const { server, rooms } = createServer({ config, repo, bot });

server.listen(config.port, async () => {
  console.log(`[server] Spin Bot backend listening on http://localhost:${config.port}`);
  if (config.devAuth) console.warn('[server] DEV_AUTH is ON — never enable it in production!');
  if (bot) {
    try {
      await bot.launch();
      console.log(`[bot] @${config.botUsername} is running (${config.webhookDomain ? 'webhook' : 'long polling'})`);
    } catch (e) {
      console.error('[bot] failed to start:', e.message);
    }
  }
});

const shutdown = (signal) => {
  console.log(`[server] ${signal} received, shutting down`);
  bot?.stop(signal);
  rooms.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
