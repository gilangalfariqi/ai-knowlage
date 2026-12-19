import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AikConfigSchema } from '@ai-knowledge/shared';
import type { AikConfig } from '@ai-knowledge/shared';

export interface AikPaths {
  stateDir: string;
  dbPath: string;
  configPath: string;
  tokenPath: string;
  defaultVaultDir: string;
}

export function resolveAikPaths(customHome?: string): AikPaths {
  const stateDir =
    customHome ?? process.env['AIK_HOME'] ?? path.join(os.homedir(), '.ai-knowledge');
  const defaultVaultDir =
    process.env['AIK_VAULT_DIR'] ?? path.join(os.homedir(), 'ai-knowledge-vault');

  return {
    stateDir,
    dbPath: path.join(stateDir, 'index.db'),
    configPath: path.join(stateDir, 'config.json'),
    tokenPath: path.join(stateDir, 'token'),
    defaultVaultDir,
  };
}

export const VAULT_SUBDIRS = [
  'concepts',
  'conventions',
  'architecture/adr',
  'playbooks',
  'prompts',
  'projects',
  'deps',
] as const;

export interface InitStateResult {
  paths: AikPaths;
  config: AikConfig;
  tokenCreated: boolean;
  vaultCreated: boolean;
}

export function initializeAikState(options?: {
  stateDir?: string;
  vaultDir?: string;
}): InitStateResult {
  const paths = resolveAikPaths(options?.stateDir);
  const vaultDir = options?.vaultDir ?? paths.defaultVaultDir;

  fs.mkdirSync(paths.stateDir, { recursive: true });

  let tokenCreated = false;
  if (!fs.existsSync(paths.tokenPath)) {
    const token = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(paths.tokenPath, `${token}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(paths.tokenPath, 0o600);
    } catch {
      // chmod may be a no-op on Windows filesystems
    }
    tokenCreated = true;
  }

  let config: AikConfig;
  if (fs.existsSync(paths.configPath)) {
    const raw = JSON.parse(fs.readFileSync(paths.configPath, 'utf8')) as unknown;
    config = AikConfigSchema.parse(raw);
  } else {
    config = AikConfigSchema.parse({ vaultDir });
    fs.writeFileSync(paths.configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  }

  const vaultExisted = fs.existsSync(config.vaultDir);
  fs.mkdirSync(config.vaultDir, { recursive: true });
  for (const sub of VAULT_SUBDIRS) {
    fs.mkdirSync(path.join(config.vaultDir, sub), { recursive: true });
  }

  return {
    paths,
    config,
    tokenCreated,
    vaultCreated: !vaultExisted,
  };
}
