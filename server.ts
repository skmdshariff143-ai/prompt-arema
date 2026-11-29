import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPublicModelConfig, verifyModelsAtStartup } from './server/ai/modelConfig.ts';
import { createCloudRouter } from './server/routes/cloudRoutes.ts';
import { createForgeRouter } from './server/routes/forgeRoutes.ts';
import { createLegacyRouter } from './server/routes/legacyRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json(getPublicModelConfig());
  });

  app.use('/api/forge', createForgeRouter());
  app.use('/api/cloud', createCloudRouter());
  app.use(createLegacyRouter());

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  // Run startup model list verification without blocking boot if offline
  void verifyModelsAtStartup();

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Prompt Arena server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Prompt Arena server:', err);
  process.exit(1);
});
