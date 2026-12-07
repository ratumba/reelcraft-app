import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StudioStore } from './store.js';
import { createApiRouter } from './routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

export async function createApp({ dataDir, maxUploadStorageBytes } = {}) {
  const resolvedDataDir = dataDir || process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
  const store = new StudioStore(resolvedDataDir, { maxUploadStorageBytes });
  await store.init();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(compression());
  app.use(express.json({ limit: '4mb' }));

  // Health endpoint for Fly.io & Docker checks
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'reelcraft-cloud-studio',
      version: '1.0.0',
      region: process.env.FLY_REGION || 'local',
      machineId: process.env.FLY_MACHINE_ID || null,
      uptimeSeconds: Math.round(process.uptime()),
      stats: store.stats()
    });
  });

  // API routes
  app.use('/api', createApiRouter(store));

  // Uploaded media files
  app.use(
    '/uploads',
    express.static(store.uploadsDir, {
      maxAge: '7d',
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    })
  );

  // Static studio frontend
  app.use(
    express.static(PUBLIC_DIR, {
      maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
    })
  );

  // SPA fallback
  app.get('*', (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    let status = Number(err.status || err.statusCode) || 500;
    if (err.code === 'LIMIT_FILE_SIZE' || err.type === 'entity.too.large') {
      status = 413;
    } else if (err.name === 'MulterError' || err.type === 'entity.parse.failed') {
      status = 400;
    }

    if (status >= 500) {
      console.error('Unhandled server error:', err);
      return res.status(status).json({ error: 'Internal server error' });
    }

    res.status(status).json({
      error: err.message || 'Request failed'
    });
  });

  return { app, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = process.env.HOST || '0.0.0.0';

  createApp()
    .then(({ app }) => {
      const server = app.listen(PORT, HOST, () => {
        console.log(`ReelCraft Cloud Studio listening on http://${HOST}:${PORT}`);
      });

      const shutdown = (signal) => {
        console.log(`Received ${signal}, shutting down cleanly...`);
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(1), 8000).unref();
      };

      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Failed to start ReelCraft Cloud Studio:', err);
      process.exit(1);
    });
}
