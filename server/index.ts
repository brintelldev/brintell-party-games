import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express, { type Express } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { SqlitePartyStore } from './db.js';
import { attachPartySocket } from './socket.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = resolve(process.env.DB_PATH || join(__dirname, '..', 'data', 'party.db'));
const DEFAULT_STATIC_DIR = resolve(join(__dirname, '..', 'dist'));

export interface AppServerBundle {
  app: Express;
  httpServer: HttpServer;
  io: SocketIOServer;
  store: SqlitePartyStore;
}

export function createAppServer(options?: {
  dbPath?: string;
  staticDir?: string;
}): AppServerBundle {
  const dbPath = options?.dbPath ?? DEFAULT_DB_PATH;
  const staticDir = options?.staticDir ?? DEFAULT_STATIC_DIR;

  const store = new SqlitePartyStore(dbPath);
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'brintell-party-games',
      timestamp: new Date().toISOString(),
    });
  });

  if (existsSync(join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(join(staticDir, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const corsOrigin =
    process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? false : true);
  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: 64 * 1024,
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
    },
  });

  attachPartySocket(io, store);

  return { app, httpServer, io, store };
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const port = Number(process.env.PORT || 3001);
  const { httpServer, io, store } = createAppServer();

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[Brintell Party Games] Servidor online na porta ${port}`);
  });

  const shutdown = () => {
    const forceExit = setTimeout(() => {
      store.close();
      process.exit(1);
    }, 5000);
    forceExit.unref();

    io.close(() => {
      httpServer.close(() => {
        store.close();
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
