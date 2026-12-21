import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { getDb } from './db.js';
import { seedDatabase } from './seed.js';
import { authRouter } from './routes/authRoutes.js';
import { commerceRouter } from './routes/commerceRoutes.js';
import { chatRouter } from './routes/chatRoutes.js';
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

  app.use('/api', authRouter);
  app.use('/api', commerceRouter);
  app.use('/api', chatRouter);

  // MCP Streamable HTTP endpoint
  app.use('/mcp', mcpRouter);

  // Serve built frontend in production if present
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}
