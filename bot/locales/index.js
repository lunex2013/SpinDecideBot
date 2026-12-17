// Bot texts in three languages. Mini App texts live in frontend/src/translations.
export const LANGS = ['ru', 'en', 'uz'];

export const LANG_LABELS = { ru: '🇷🇺 Русский', en: '🇬🇧 English', uz: "🇺🇿 O'zbekcha" };

export const texts = {
  ru: {
    chooseLanguage: '🌐 Выбери язык / Choose language / Tilni tanlang:',
    languageSet: '✅ Язык изменён: Русский',
    welcome: (name) =>
      `🎡 <b>Добро пожаловать в Spin Bot, ${name}!</b>\n\n` +
      'Играй с друзьями и доверь выбор колесу!\n\n' +
      '<b>Что умеет Spin Bot:</b>\n' +
      '🎡 <b>Spin & Eliminate</b> — добавь друзей, крути колесо и выбывай по одному. Кто останется последним?\n' +
      '🔥 <b>Truth or Dare</b> — колесо выбирает участника, а он выбирает правду или действие.\n' +
      '🌐 Онлайн-комнаты — все видят одно и то же колесо на своих телефонах.\n\n' +
      'Нажми кнопку ниже, чтобы начать 👇',
    open: '🎡 Открыть Spin Bot',
    menu: '🏠 <b>Главное меню Spin Bot</b>\n\nВыбери действие:',
    help:
      '❓ <b>Помощь — Spin Bot</b>\n\n' +
      '<b>🎡 Spin & Eliminate</b>\n1. Добавь минимум 2 игроков.\n2. Нажми SPIN — колесо выберет игрока.\n3. Выбранный игрок выбывает.\n4. Последний оставшийся — победитель!\n\n' +
      '<b>🔥 Truth or Dare</b>\n1. Добавь минимум 2 игроков.\n2. Крути колесо — оно выберет, чья очередь.\n3. Игрок выбирает «Правда» или «Действие».\n4. Отметь «Выполнено», «Пропустить» или крути снова.\n\n' +
      '<b>Команды</b>\n/start — запуск бота\n/menu — главное меню\n/language — выбор языка\n/help — помощь\n\n' +
      'Есть вопрос? Напиши сюда сообщение — мы прочитаем.',
    btnHelp: '❓ Помощь',
    btnLanguage: '🌐 Язык',
    noWebApp: '⚠️ Mini App ещё не подключено: администратору нужно указать WEBAPP_URL в файле .env.',
    joinRoom: (code) => `🎮 Тебя пригласили в игровую комнату <b>${code}</b>! Нажми кнопку, чтобы присоединиться.`,
    btnJoin: '🎮 Войти в комнату',
    unknown: 'Я понимаю команды /start, /menu, /language и /help. Нажми кнопку ниже, чтобы играть 👇',
    commands: { start: 'Запустить бота', menu: 'Главное меню', language: 'Выбрать язык', help: 'Помощь' },
    menuButton: 'Spin Bot',
    supportSent: '📨 Сообщение отправлено в поддержку. Спасибо!',
  },
  en: {
    chooseLanguage: '🌐 Выбери язык / Choose language / Tilni tanlang:',
    languageSet: '✅ Language changed: English',
    welcome: (name) =>
      `🎡 <b>Welcome to Spin Bot, ${name}!</b>\n\n` +
      'Play with friends and let the wheel decide!\n\n' +
      '<b>What Spin Bot can do:</b>\n' +
      '🎡 <b>Spin & Eliminate</b> — add friends, spin the wheel and knock them out one by one. Who will be the last one standing?\n' +
      '🔥 <b>Truth or Dare</b> — the wheel picks a player, then they choose truth or dare.\n' +
      '🌐 Online rooms — everyone sees the same wheel on their own phone.\n\n' +
      'Tap the button below to start 👇',
    open: '🎡 Open Spin Bot',
    menu: '🏠 <b>Spin Bot main menu</b>\n\nChoose an action:',
    help:
      '❓ <b>Help — Spin Bot</b>\n\n' +
      '<b>🎡 Spin & Eliminate</b>\n1. Add at least 2 players.\n2. Tap SPIN — the wheel picks a player.\n3. The chosen player is out.\n4. The last one left wins!\n\n' +
      '<b>🔥 Truth or Dare</b>\n1. Add at least 2 players.\n2. Spin the wheel to see whose turn it is.\n3. The player picks Truth or Dare.\n4. Mark it Done, Skip it or spin again.\n\n' +
      '<b>Commands</b>\n/start — start the bot\n/menu — main menu\n/language — choose language\n/help — help\n\n' +
      'Got a question? Just send a message here — we will read it.',
    btnHelp: '❓ Help',
    btnLanguage: '🌐 Language',
    noWebApp: '⚠️ The Mini App is not connected yet: the admin needs to set WEBAPP_URL in the .env file.',
    joinRoom: (code) => `🎮 You have been invited to game room <b>${code}</b>! Tap the button to join.`,
    btnJoin: '🎮 Join the room',
    unknown: 'I understand /start, /menu, /language and /help. Tap the button below to play 👇',
    commands: { start: 'Start the bot', menu: 'Main menu', language: 'Choose language', help: 'Help' },
    menuButton: 'Spin Bot',
    supportSent: '📨 Your message has been sent to support. Thank you!',
  },
  uz: {
    chooseLanguage: '🌐 Выбери язык / Choose language / Tilni tanlang:',
    languageSet: "✅ Til o'zgartirildi: O'zbekcha",
    welcome: (name) =>
      `🎡 <b>Spin Bot'ga xush kelibsiz, ${name}!</b>\n\n` +
      "Do'stlaringiz bilan o'ynang va tanlovni g'ildirakka ishonib topshiring!\n\n" +
      '<b>Spin Bot imkoniyatlari:</b>\n' +
      "🎡 <b>Spin & Eliminate</b> — do'stlaringizni qo'shing, g'ildirakni aylantiring va birma-bir o'yindan chiqaring. Oxirida kim qoladi?\n" +
      "🔥 <b>Truth or Dare</b> — g'ildirak ishtirokchini tanlaydi, u esa haqiqat yoki vazifani tanlaydi.\n" +
      "🌐 Onlayn xonalar — hamma o'z telefonida bir xil g'ildirakni ko'radi.\n\n" +
      'Boshlash uchun pastdagi tugmani bosing 👇',
    open: "🎡 Spin Bot'ni ochish",
    menu: '🏠 <b>Spin Bot bosh menyusi</b>\n\nAmalni tanlang:',
    help:
      '❓ <b>Yordam — Spin Bot</b>\n\n' +
      "<b>🎡 Spin & Eliminate</b>\n1. Kamida 2 ta o'yinchi qo'shing.\n2. SPIN tugmasini bosing — g'ildirak o'yinchini tanlaydi.\n3. Tanlangan o'yinchi o'yindan chiqadi.\n4. Oxirgi qolgan o'yinchi g'olib bo'ladi!\n\n" +
      "<b>🔥 Truth or Dare</b>\n1. Kamida 2 ta o'yinchi qo'shing.\n2. Kimning navbati ekanini bilish uchun g'ildirakni aylantiring.\n3. O'yinchi «Haqiqat» yoki «Vazifa»ni tanlaydi.\n4. «Bajarildi», «O'tkazib yuborish» ni belgilang yoki yana aylantiring.\n\n" +
      '<b>Buyruqlar</b>\n/start — botni ishga tushirish\n/menu — bosh menyu\n/language — tilni tanlash\n/help — yordam\n\n' +
      "Savolingiz bormi? Shu yerga xabar yozing — biz o'qib chiqamiz.",
    btnHelp: '❓ Yordam',
    btnLanguage: '🌐 Til',
    noWebApp: "⚠️ Mini App hali ulanmagan: administrator .env faylida WEBAPP_URL ni ko'rsatishi kerak.",
    joinRoom: (code) => `🎮 Sizni <b>${code}</b> o'yin xonasiga taklif qilishdi! Qo'shilish uchun tugmani bosing.`,
    btnJoin: "🎮 Xonaga kirish",
    unknown: "Men /start, /menu, /language va /help buyruqlarini tushunaman. O'ynash uchun pastdagi tugmani bosing 👇",
    commands: { start: 'Botni ishga tushirish', menu: 'Bosh menyu', language: 'Tilni tanlash', help: 'Yordam' },
    menuButton: 'Spin Bot',
    supportSent: "📨 Xabaringiz qo'llab-quvvatlash xizmatiga yuborildi. Rahmat!",
  },
};

/** Map a Telegram language_code to one of our languages. */
export function detectLanguage(code) {
  const c = String(code || '').toLowerCase();
  if (c.startsWith('uz')) return 'uz';
  if (['ru', 'uk', 'be', 'kk', 'ky', 'tg'].some((p) => c.startsWith(p))) return 'ru';
  if (c) return 'en';
  return null;
}
