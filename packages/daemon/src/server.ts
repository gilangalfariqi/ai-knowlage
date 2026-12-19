import { serve } from '@hono/node-server';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { initializeAikState, openDatabase } from '@ai-knowledge/core';
import { createDaemonApp } from './app.js';

export const DEFAULT_DAEMON_HOST = '127.0.0.1';
export const DEFAULT_DAEMON_PORT = 4317;

export interface StartDaemonOptions {
  port?: number;
  db?: DatabaseSync;
  vaultDir?: string;
  bearerToken?: string;
  uiDistDir?: string;
}

export interface RunningDaemon {
  host: string;
  port: number;
  url: string;
  bearerToken: string;
  close: () => Promise<void>;
}

export async function startDaemonServer(options?: StartDaemonOptions): Promise<RunningDaemon> {
  const port = options?.port ?? DEFAULT_DAEMON_PORT;

  let ownedDbHandle: ReturnType<typeof openDatabase> | null = null;
  let db: DatabaseSync;
  let vaultDir: string;

  if (options?.db && options.vaultDir) {
    db = options.db;
    vaultDir = options.vaultDir;
  } else {
    const init = initializeAikState();
    ownedDbHandle = openDatabase(init.paths.dbPath);
    db = ownedDbHandle.db;
    vaultDir = options?.vaultDir ?? init.config.vaultDir;
  }

  const {
    app,
    bearerToken,
    close: closeMcp,
  } = createDaemonApp({
    db,
    vaultDir,
    ...(options?.bearerToken !== undefined ? { bearerToken: options.bearerToken } : {}),
    ...(options?.uiDistDir !== undefined ? { uiDistDir: options.uiDistDir } : {}),
  });

  return new Promise<RunningDaemon>((resolve, reject) => {
    const server = serve(
      {
        fetch: app.fetch,
        hostname: DEFAULT_DAEMON_HOST,
        port,
      },
      (info: AddressInfo) => {
        resolve({
          host: DEFAULT_DAEMON_HOST,
          port: info.port,
          url: `http://${DEFAULT_DAEMON_HOST}:${String(info.port)}`,
          bearerToken,
          close: async () => {
            await closeMcp();
            await new Promise<void>((res, rej) => {
              server.close((err) => {
                if (err) {
                  rej(err);
                  return;
                }
                res();
              });
            });
            ownedDbHandle?.close();
          },
        });
      },
    );

    server.on('error', (err) => {
      ownedDbHandle?.close();
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

const isDirectEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectEntry) {
  const envPort = process.env['AIK_PORT'];
  const parsedPort = envPort ? Number.parseInt(envPort, 10) : DEFAULT_DAEMON_PORT;
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 ? parsedPort : DEFAULT_DAEMON_PORT;

  void startDaemonServer({ port }).then((running) => {
    process.stderr.write(
      `[ai-knowledge-daemon] listening on ${running.url} (MCP endpoint: ${running.url}/mcp)\n`,
    );

    const shutdown = () => {
      void running.close().finally(() => {
        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
}
