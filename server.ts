import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { serverConfig } from './server/config/env.ts';
import { attachAuthContext } from './server/modules/auth/authMiddleware.ts';
import { loadAttachedDatasetIntoStore } from './server/modules/database/externalDatasetLoader.ts';
import { apiRouter } from './server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const app = express();

  app.disable('x-powered-by');
  // Allow larger JSON payloads specifically for importing 120 restaurants & 3,000 dishes
  app.use(express.json({ limit: '15mb' }));
  app.use(attachAuthContext);

  loadAttachedDatasetIntoStore(__dirname);

  app.use('/api', apiRouter);

  if (!serverConfig.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(serverConfig.port, '0.0.0.0', () => {
    console.log(`Twiggy Genie server running on http://0.0.0.0:${serverConfig.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Twiggy Genie server:', err);
  process.exit(1);
});
