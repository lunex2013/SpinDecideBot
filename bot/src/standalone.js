// Run SpinDecideBot as a separate process (optional). Normally the backend starts the bot itself.
// Usage: npm run bot   (set RUN_BOT=false for the backend in that case)
import { openDatabase } from '../../backend/src/database/db.js';
import { config } from '../../backend/src/config.js';
import { createBot } from './bot.js';

if (!config.botToken) {
  console.error('BOT_TOKEN is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
const repo = openDatabase(config.databasePath);
const bot = createBot({
  token: config.botToken,
  webAppUrl: config.webAppUrl,
  store: {
    getLanguage: (id) => repo.getLanguage(id),
    setLanguage: (user, lang) => repo.setLanguage(user, lang),
    touchUser: (user) => repo.ensureUser(user),
  },
});
await bot.launch();
console.log(`[bot] @${config.botUsername} is running (long polling)`);
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
