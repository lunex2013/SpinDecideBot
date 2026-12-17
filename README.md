# SpinDecideBot + Spin Bot Mini App

Telegram-бот **@SpinDecideBot** и Mini App **Spin Bot**: игры *Spin & Eliminate* и *Truth or Dare*, 3 языка (RU / EN / UZ), онлайн-комнаты через WebSocket.

## Структура
```
shared/     общий игровой движок (используется и фронтендом, и сервером) + тесты
backend/    Express API, SQLite (database/), WebSocket-комнаты (ws/), проверка initData (lib/)
bot/        Telegraf-бот (src/), тексты бота на 3 языках (locales/)
frontend/   React + TypeScript + Vite: components/ pages/ games/ translations/ styles/ assets/
```

## 1. Установка
Нужен Node.js 20+.
```bash
npm install
```

## 2. Создание бота в BotFather
1. Откройте @BotFather → `/newbot` → имя `Spin Bot`, username `SpinDecideBot` (или свободный вариант).
2. Скопируйте токен.
3. (Необязательно) `/newapp` → выберите бота → укажите URL Mini App и короткое имя (например `app`).

## 3. Токен
```bash
cp .env.example .env
```
Впишите `BOT_TOKEN`, `BOT_USERNAME`, `WEBAPP_URL` (публичный HTTPS-адрес). Токен хранится только на сервере.

## 4–5. Запуск
Продакшен (один процесс: API + WebSocket + бот + собранный фронтенд):
```bash
npm run build
npm start
```
Разработка: `npm run dev:backend` и `npm run dev:frontend` (Vite на :5173 проксирует /api и /ws на :3000).
Для теста в обычном браузере без Telegram задайте `DEV_AUTH=true` (только локально!).

## 6. Подключение Mini App к Telegram
Telegram открывает только HTTPS. Локально используйте туннель, например `cloudflared tunnel --url http://localhost:3000` или `ngrok http 3000`, и пропишите полученный адрес в `WEBAPP_URL`. При запуске бот сам регистрирует команды /start /help /language /menu и кнопку меню «Spin Bot». В боте: `/start` → выбор языка → кнопка «Открыть Spin Bot».

## 7. Публикация
Любой хостинг с Node.js и постоянным диском (VPS, Render, Railway, Fly.io):
`npm install && npm run build && npm start`, переменные из `.env` задайте в панели хостинга, SQLite-файл держите на постоянном диске (`DATABASE_PATH`). Для webhook задайте `WEBHOOK_DOMAIN`. Онлайн-комнаты хранятся в памяти одного процесса; для нескольких серверов вынесите их в Redis.

## Тесты
```bash
npm test
```
Движок (честность выбора, геометрия колеса, выбывание), API, проверка подписи initData, синхронизация комнат, переводы (100 вопросов и 100 заданий на каждом языке).
