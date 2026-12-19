#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { fileURLToPath } from 'node:url';
import { createStdioMcpServer } from './server.js';

export { createStdioMcpServer, DEFAULT_DAEMON_URL, STDIO_SERVER_INFO } from './server.js';
export type { StdioShimOptions } from './server.js';

const isDirectEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectEntry) {
  const handle = serveStdio(() => createStdioMcpServer(), {
    legacy: 'serve',
    onerror: (error) => {
      process.stderr.write(`[ai-knowledge-stdio] error: ${error.message}\n`);
    },
  });

  const shutdown = () => {
    void handle.close().finally(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
