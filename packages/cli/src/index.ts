#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { runCli } from './commands.js';

export const CLI_NAME = 'aik';
export const CLI_VERSION = '0.1.0';
export { runCli } from './commands.js';
export type { CliIo } from './commands.js';

const isDirectEntry =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectEntry) {
  void runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
