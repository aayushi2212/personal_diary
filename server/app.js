import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { FONTS, INK_COLORS } from './constants.js';
import { getDbEngine } from './db.js';
import authRoutes from './routes/auth.js';
import diaryRoutes from './routes/diaries.js';
import pageRoutes from './routes/pages.js';
import trashRoutes from './routes/trash.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, db: getDbEngine() });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({ fonts: FONTS, inkColors: INK_COLORS });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/diaries', diaryRoutes);
  app.use('/api/diaries/:diaryId/pages', pageRoutes);
  app.use('/api/trash', trashRoutes);

  // Serve built frontend in production (or whenever dist/ exists)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
