import crypto from 'node:crypto';
import { Telegraf, Markup } from 'telegraf';
import { texts, LANGS, LANG_LABELS, detectLanguage } from '../locales/index.js';

/**
 * SpinDecideBot — Telegram bot that launches the "Spin Bot" Mini App.
 *
 * @param {object} opts
 * @param {string} opts.token           BOT_TOKEN from BotFather (never sent to the frontend)
 * @param {string} opts.webAppUrl       Public HTTPS URL of the Mini App
 * @param {string} [opts.botUsername]
 * @param {string} [opts.supportChatId] Chat id that receives user messages (support)
 * @param {{getLanguage(id):string|null, setLanguage(user, lang):void, touchUser(user):void}} opts.store
 * @param {{domain:string, secret?:string}|null} [opts.webhook]
 */
export function createBot({ token, webAppUrl, store, webhook = null, supportChatId = process.env.SUPPORT_CHAT_ID, adminId = process.env.ADMIN_ID }) {
  const bot = new Telegraf(token);

  const langOf = (ctx) => {
    const saved = ctx.from ? store.getLanguage(ctx.from.id) : null;
    return saved || detectLanguage(ctx.from?.language_code) || 'en';
  };
  const t = (ctx) => texts[langOf(ctx)];

  const appUrl = (lang, extra = {}) => {
    if (!webAppUrl) return null;
    const u = new URL(webAppUrl);
    u.searchParams.set('lang', lang);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    return u.toString();
  };

  const languageKeyboard = () =>
    Markup.inlineKeyboard(LANGS.map((l) => Markup.button.callback(LANG_LABELS[l], `lang:${l}`)), { columns: 1 });

  const mainKeyboard = (ctx, extra) => {
    const lang = langOf(ctx);
    const tr = texts[lang];
    const url = appUrl(lang, extra);
    const rows = [];
    if (url) rows.push([Markup.button.webApp(tr.open, url)]);
    rows.push([Markup.button.callback(tr.btnHelp, 'help'), Markup.button.callback(tr.btnLanguage, 'language')]);
    return Markup.inlineKeyboard(rows);
  };

  const pendingStart = new Map(); // user id -> start payload awaiting language choice

  const sendWelcome = async (ctx, payload) => {
    const tr = t(ctx);
    const name = escapeHtml(ctx.from?.first_name || 'friend');
    await ctx.replyWithHTML(tr.welcome(name), mainKeyboard(ctx));
    const room = /^room_([A-Z0-9]{5})$/i.exec(payload || '');
    if (room && webAppUrl) {
      const code = room[1].toUpperCase();
      await ctx.replyWithHTML(
        tr.joinRoom(code),
        Markup.inlineKeyboard([[Markup.button.webApp(tr.btnJoin, appUrl(langOf(ctx), { room: code }))]]),
      );
    }
    if (!webAppUrl) await ctx.reply(tr.noWebApp);
    await setMenuButton(ctx).catch(() => {});
  };

  // Per-chat menu button (left of the input field) that opens the Mini App in the user's language.
  const setMenuButton = async (ctx) => {
    const url = appUrl(langOf(ctx));
    if (!url || !ctx.chat) return;
    await ctx.telegram.setChatMenuButton({
      chatId: ctx.chat.id,
      menuButton: { type: 'web_app', text: t(ctx).menuButton, web_app: { url } },
    });
  };

  bot.use(async (ctx, next) => {
    if (ctx.from && !ctx.from.is_bot) {
      try {
        store.touchUser(ctx.from);
      } catch (e) {
        console.error('[bot] store error', e.message);
      }
    }
    return next();
  });

  bot.start(async (ctx) => {
    const payload = ctx.payload;
    if (!store.getLanguage(ctx.from.id)) {
      // First launch: let the user choose the language.
      pendingStart.set(ctx.from.id, payload);
      return ctx.reply(texts.en.chooseLanguage, languageKeyboard());
    }
    return sendWelcome(ctx, payload);
  });

  bot.command('menu', (ctx) => ctx.replyWithHTML(t(ctx).menu, mainKeyboard(ctx)));
  bot.command('help', (ctx) => ctx.replyWithHTML(t(ctx).help, mainKeyboard(ctx)));
  bot.command('language', (ctx) => ctx.reply(texts.en.chooseLanguage, languageKeyboard()));

  // Admin-only statistics. Other users get the usual "unknown command" reply.
  bot.command('stats', async (ctx) => {
    if (!adminId || String(ctx.from?.id) !== String(adminId).trim() || !store.getStats) {
      return ctx.reply(t(ctx).unknown, mainKeyboard(ctx));
    }
    const s = store.getStats();
    const since = new Date(s.startedAt).toISOString().replace('T', ' ').slice(0, 16);
    return ctx.replyWithHTML(
      [
        '📊 <b>Статистика SpinDecideBot</b>',
        '',
        `👥 Всего пользователей: <b>${s.users}</b>`,
        '',
        '🆕 Новые пользователи:',
        `  • за 24 часа: <b>${s.newUsers.day}</b>`,
        `  • за 7 дней: <b>${s.newUsers.week}</b>`,
        `  • за 30 дней: <b>${s.newUsers.month}</b>`,
        '',
        '🔥 Активные пользователи:',
        `  • за 24 часа: <b>${s.activeUsers.day}</b>`,
        `  • за 7 дней: <b>${s.activeUsers.week}</b>`,
        `  • за 30 дней: <b>${s.activeUsers.month}</b>`,
        '',
        `🎮 Сыграно игр: <b>${s.games}</b> (за 24 часа: <b>${s.gamesToday}</b>)`,
        '',
        `<i>Данные с момента запуска сервера: ${since} UTC</i>`,
      ].join('\n'),
    );
  });

  bot.action('help', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.replyWithHTML(t(ctx).help, mainKeyboard(ctx));
  });
  bot.action('language', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply(texts.en.chooseLanguage, languageKeyboard());
  });

  bot.action(/^lang:(ru|en|uz)$/, async (ctx) => {
    const lang = ctx.match[1];
    store.setLanguage(ctx.from, lang);
    await ctx.answerCbQuery(texts[lang].languageSet);
    await ctx.editMessageText(texts[lang].languageSet).catch(() => {});
    if (pendingStart.has(ctx.from.id)) {
      const payload = pendingStart.get(ctx.from.id);
      pendingStart.delete(ctx.from.id);
      return sendWelcome(ctx, payload);
    }
    await setMenuButton(ctx).catch(() => {});
    return ctx.replyWithHTML(texts[lang].menu, mainKeyboard(ctx));
  });

  // Data sent from the Mini App via Telegram.WebApp.sendData (keyboard-button launches).
  bot.on('message', async (ctx, next) => {
    if (ctx.message?.web_app_data) return ctx.reply('✅');
    return next();
  });

  bot.on('text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) return ctx.reply(t(ctx).unknown, mainKeyboard(ctx));
    if (supportChatId) {
      await ctx.forwardMessage(supportChatId).catch((e) => console.error('[bot] support forward failed', e.message));
      return ctx.reply(t(ctx).supportSent);
    }
    return ctx.reply(t(ctx).unknown, mainKeyboard(ctx));
  });

  bot.catch((err, ctx) => console.error(`[bot] error for update ${ctx.update?.update_id}:`, err));

  const webhookPath = `/telegram/${crypto.createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
  const secretToken = webhook?.secret || crypto.createHash('sha256').update(`secret:${token}`).digest('hex').slice(0, 48);

  async function registerMeta() {
    for (const lang of LANGS) {
      const c = texts[lang].commands;
      const commands = Object.entries(c).map(([command, description]) => ({ command, description }));
      await bot.telegram.setMyCommands(commands, { language_code: lang });
      if (lang === 'en') await bot.telegram.setMyCommands(commands);
    }
    if (webAppUrl) {
      await bot.telegram.setChatMenuButton({
        menuButton: { type: 'web_app', text: 'Spin Bot', web_app: { url: webAppUrl } },
      });
    }
    await bot.telegram.setMyDescription?.(
      'Spin Bot — Spin & Eliminate and Truth or Dare for friends and parties. Press /start!',
    );
  }

  return {
    telegraf: bot,
    webhookPath,
    webhookCallback: bot.webhookCallback(webhookPath, { secretToken }),
    async launch() {
      await registerMeta().catch((e) => console.warn('[bot] could not register commands/menu:', e.message));
      if (webhook?.domain) {
        await bot.telegram.setWebhook(`${webhook.domain.replace(/\/$/, '')}${webhookPath}`, {
          secret_token: secretToken,
          allowed_updates: ['message', 'callback_query'],
        });
      } else {
        await bot.telegram.deleteWebhook().catch(() => {});
        // launch() resolves only when polling stops, so do not await it
        bot.launch({ allowedUpdates: ['message', 'callback_query'] }).catch((e) => console.error('[bot] polling stopped:', e.message));
      }
    },
    stop(reason) {
      try {
        bot.stop(reason);
      } catch {
        /* not running */
      }
    },
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
