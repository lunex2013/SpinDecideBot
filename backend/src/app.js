import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { apiRouter } from './routes/api.js';
import { createRoomServer } from './ws/rooms.js';

// fileURLToPath gives a correct path on Windows too (URL.pathname gives "/C:/..." which breaks there).
const FRONTEND_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');

/** Build the HTTP server (Express API + WebSocket rooms + optional static Mini App). */
export function createServer({ config, repo, bot = null }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // The Mini App is rendered inside Telegram's webview (iframe on Telegram Web),
      // so it must be frameable by Telegram origins.
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'script-src': ["'self'", 'https://telegram.org'],
          'connect-src': ["'self'", 'wss:', 'ws:'],
          'img-src': ["'self'", 'data:', 'https:'],
          'frame-ancestors': ["'self'", 'https://web.telegram.org', 'https://*.telegram.org'],
        },
      },
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  if (config.corsOrigin) {
    app.use('/api', (req, res, next) => {
      res.set('Access-Control-Allow-Origin', config.corsOrigin);
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }

  const server = http.createServer(app);
  const rooms = createRoomServer({ config });

  // Telegram webhook (only when WEBHOOK_DOMAIN is configured)
  if (bot && config.webhookDomain) {
    app.use(bot.webhookPath, bot.webhookCallback);
  }

  app.use('/api', apiRouter({ config, repo, rooms }));

  const indexHtml = path.join(FRONTEND_DIST, 'index.html');
  if (config.serveFrontend) {
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(FRONTEND_DIST, { index: false, maxAge: '1h' }));
      // Regex route works in both Express 4 and Express 5 ('*' crashes in Express 5).
      app.get(/.*/, (_req, res) => res.sendFile(indexHtml));
      console.log(`[server] serving Mini App from ${FRONTEND_DIST}`);
    } else {
      console.warn(`[server] Mini App build not found at ${indexHtml} — run "npm run build" in the frontend folder.`);
    }
  }

  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname === '/ws') rooms.handleUpgrade(req, socket, head);
    else socket.destroy();
  });

  return { app, server, rooms };
}