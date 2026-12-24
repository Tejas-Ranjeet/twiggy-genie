import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { getDb } from './db.js';
import { seedDatabase } from './seed.js';
import { authRouter } from './routes/authRoutes.js';
import { commerceRouter } from './routes/commerceRoutes.js';
import { chatRouter } from './routes/chatRoutes.js';
import { groupRouter } from './routes/groupRoutes.js';
import { intelligenceRouter } from './routes/intelligenceRoutes.js';
import { voiceRouter } from './routes/voiceRoutes.js';
import { mcpRouter } from './mcp/http.js';

export function createApp() {
  const db = getDb();
  const counts = seedDatabase(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'twiggy-genie',
      seeded: counts,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/featured', (req, res) => {
    const city = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : 'Bengaluru';
    const cuisine = typeof req.query.cuisine === 'string' && req.query.cuisine.trim() && req.query.cuisine !== 'All'
      ? req.query.cuisine.trim()
      : null;

    const sql = cuisine
      ? 'SELECT id, name, city, cuisine, rating, open_hours, price_band FROM restaurants WHERE is_open = 1 AND LOWER(city) = LOWER(?) AND LOWER(cuisine) = LOWER(?) ORDER BY rating DESC LIMIT 4'
      : 'SELECT id, name, city, cuisine, rating, open_hours, price_band FROM restaurants WHERE is_open = 1 AND LOWER(city) = LOWER(?) ORDER BY rating DESC LIMIT 4';
    const rows = cuisine ? db.prepare(sql).all(city, cuisine) : db.prepare(sql).all(city);
    res.json({ restaurants: rows });
  });

  app.use('/api', authRouter);
  app.use('/api', commerceRouter);
  app.use('/api', chatRouter);
  app.use('/api', groupRouter);
  app.use('/api', voiceRouter);
  app.use('/api', intelligenceRouter);

  // MCP Streamable HTTP endpoint
  app.use('/mcp', mcpRouter);

  // Serve built frontend in production if present
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}
