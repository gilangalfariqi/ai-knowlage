import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { Hono } from 'hono';
import { createApiRouter } from './api.js';
import { loadOrCreateBearerToken } from './auth.js';
import { createMcpServer } from './mcp.js';

const ALLOWED_LOCAL_ORIGINS = new Set(['http://127.0.0.1', 'http://localhost', 'http://[::1]']);

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const normalizedBase = `${parsed.protocol}//${parsed.hostname}`;
    return ALLOWED_LOCAL_ORIGINS.has(normalizedBase);
  } catch {
    return false;
  }
}

export interface DaemonAppOptions {
  db: DatabaseSync;
  vaultDir: string;
  bearerToken?: string;
  uiDistDir?: string;
}

export interface DaemonAppBundle {
  app: Hono;
  bearerToken: string;
  close: () => Promise<void>;
}

function resolveDefaultUiDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, '..', '..', '..', 'apps', 'ui', 'dist');
}

export function createDaemonApp(options: DaemonAppOptions): DaemonAppBundle {
  const app = new Hono();
  const bearerToken = loadOrCreateBearerToken(options.bearerToken);
  const uiDistDir = options.uiDistDir ?? resolveDefaultUiDistDir();

  const mcpHandler = createMcpHandler(
    (ctx) => {
      const clientHeader = ctx.requestInfo?.headers.get('x-aik-client') ?? 'mcp-http';
      return createMcpServer({
        db: options.db,
        vaultDir: options.vaultDir,
        clientName: clientHeader,
      });
    },
    {
      legacy: 'stateless',
    },
  );

  // Security (brief Section 14): reject invalid Origin headers with 403.
  app.use('*', async (c, next) => {
    const origin = c.req.header('origin');
    if (!isAllowedOrigin(origin)) {
      return c.json({ error: 'Forbidden origin' }, 403);
    }
    await next();
    return undefined;
  });

  app.get('/health', (c) =>
    c.json({
      status: 'ok',
      service: 'ai-knowledge-daemon',
      version: '0.1.0',
      phase: 4,
    }),
  );

  app.all('/mcp', (c) => mcpHandler.fetch(c.req.raw));

  app.route('/api', createApiRouter({ db: options.db, vaultDir: options.vaultDir, bearerToken }));

  // Serve built React UI statically with SPA fallback
  app.get('*', (c) => {
    if (!fs.existsSync(uiDistDir)) {
      return c.text(
        'AI Knowledge UI not built yet. Run pnpm --filter @ai-knowledge/ui build.',
        404,
      );
    }
    const reqPath = new URL(c.req.url).pathname;
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const candidate = path.resolve(uiDistDir, rel);
    const insideDist = candidate.startsWith(path.resolve(uiDistDir));

    const targetFile =
      insideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(uiDistDir, 'index.html');

    if (!fs.existsSync(targetFile)) {
      return c.text('Not found', 404);
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const data = fs.readFileSync(targetFile);
    return new Response(data, {
      status: 200,
      headers: { 'content-type': contentType },
    });
  });

  return {
    app,
    bearerToken,
    close: () => mcpHandler.close(),
  };
}
