import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/commands.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

describe('@ai-knowledge/cli Phase 1 commands', () => {
  const prevHome = process.env['AIK_HOME'];
  const prevVault = process.env['AIK_VAULT_DIR'];
  let tempDir: string | undefined;

  afterEach(() => {
    if (prevHome === undefined) {
      delete process.env['AIK_HOME'];
    } else {
      process.env['AIK_HOME'] = prevHome;
    }
    if (prevVault === undefined) {
      delete process.env['AIK_VAULT_DIR'];
    } else {
      process.env['AIK_VAULT_DIR'] = prevVault;
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it('runs init, project add, index, repo-map, and reindex end-to-end', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-cli-test-'));
    const stateDir = path.join(tempDir, '.ai-knowledge');
    const vaultDir = path.join(tempDir, 'vault');
    process.env['AIK_HOME'] = stateDir;
    process.env['AIK_VAULT_DIR'] = vaultDir;

    const logs: string[] = [];
    const errors: string[] = [];
    const io = {
      stdout: (m: string) => {
        logs.push(m);
      },
      stderr: (m: string) => {
        errors.push(m);
      },
    };

    expect(await runCli(['init'], io)).toBe(0);
    expect(fs.existsSync(path.join(stateDir, 'config.json'))).toBe(true);
    expect(fs.existsSync(path.join(stateDir, 'token'))).toBe(true);
    expect(fs.existsSync(path.join(stateDir, 'index.db'))).toBe(true);
    expect(fs.existsSync(path.join(vaultDir, 'architecture', 'adr'))).toBe(true);

    expect(await runCli(['project', 'add', FIXTURE_REPO, '--name', 'sample'], io)).toBe(0);
    expect(await runCli(['project', 'list'], io)).toBe(0);
    expect(await runCli(['index', '--project', 'sample'], io)).toBe(0);
    expect(await runCli(['repo-map', '--project', 'sample', '--max-tokens', '1000'], io)).toBe(0);
    expect(await runCli(['reindex', '--project', 'sample'], io)).toBe(0);

    expect(errors).toEqual([]);
    const combined = logs.join('\n');
    expect(combined).toContain("Registered project 'sample'");
    expect(combined).toContain('src/features/checkout/checkout.ts');
  });
});
