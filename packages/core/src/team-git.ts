import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { validateVault } from './validator.js';
import type { VaultValidationReport } from './validator.js';
import { indexVault } from './vault.js';
import type { VaultIndexReport } from './vault.js';

const STALE_LOCK_MS = 5 * 60 * 1000;

/**
 * Atomic file-based lock to prevent concurrent state/index corruption across CLI & daemon.
 */
export function withStateLock<T>(lockPath: string, fn: () => T): T {
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  const acquire = () => {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeFileSync(fd, `${String(process.pid)}\n${new Date().toISOString()}\n`, 'utf8');
      fs.closeSync(fd);
      return true;
    } catch {
      return false;
    }
  };

  if (!acquire()) {
    // Check if existing lock is stale
    try {
      const stat = fs.statSync(lockPath);
      if (Date.now() - stat.mtimeMs > STALE_LOCK_MS) {
        fs.unlinkSync(lockPath);
      }
    } catch {
      // ignore race
    }
    if (!acquire()) {
      throw new Error(`State lock is currently held: ${lockPath}. Retry shortly.`);
    }
  }

  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // ignore if already removed
    }
  }
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export interface VaultSyncResult {
  vaultDir: string;
  isGitRepo: boolean;
  gitSynced: boolean;
  gitMessage: string;
  indexReport: VaultIndexReport;
}

/**
 * Safe team sync (`tk sync` equivalent): verifies clean working tree,
 * runs `git fetch` + `git pull --ff-only`, and rebuilds the local vault index.
 */
export function syncVaultRepo(db: DatabaseSync, vaultDir: string): VaultSyncResult {
  const isGitRepo = fs.existsSync(path.join(vaultDir, '.git'));
  let gitSynced = false;
  let gitMessage = 'Vault is not a Git repository; indexed local files only.';

  if (isGitRepo) {
    const status = runGit(vaultDir, ['status', '--porcelain']);
    if (status.length > 0) {
      throw new Error(
        'Vault working tree is not clean. Commit or stash local changes before running sync.',
      );
    }
    const remotes = runGit(vaultDir, ['remote']);
    if (remotes.length > 0) {
      runGit(vaultDir, ['fetch', '--prune']);
      gitMessage = runGit(vaultDir, ['pull', '--ff-only']);
      gitSynced = true;
    } else {
      gitMessage = 'No Git remote configured; skipped pull and indexed local vault.';
    }
  }

  const indexReport = indexVault(db, vaultDir);
  return {
    vaultDir,
    isGitRepo,
    gitSynced,
    gitMessage,
    indexReport,
  };
}

export interface PublishVaultOptions {
  branchName: string;
  commitMessage: string;
  dryRun?: boolean;
}

export interface PublishVaultResult {
  dryRun: boolean;
  branchName: string;
  validation: VaultValidationReport;
  committed: boolean;
  commitHash: string | null;
  changedFiles: string[];
  nextStepHint: string;
}

/**
 * Safe team publish (`tk publish` equivalent):
 * 1. Validates vault (blocks on secrets, PII, broken links, invalid frontmatter).
 * 2. Refuses to commit directly onto `main` / `master`.
 * 3. Creates/switches to a feature branch and commits validated changes (unless dryRun).
 */
export function publishVaultChanges(
  vaultDir: string,
  options: PublishVaultOptions,
): PublishVaultResult {
  if (!fs.existsSync(path.join(vaultDir, '.git'))) {
    throw new Error(`Vault '${vaultDir}' is not a Git repository. Run 'git init' first.`);
  }

  const cleanBranch = options.branchName.trim();
  if (
    cleanBranch.length === 0 ||
    cleanBranch === 'main' ||
    cleanBranch === 'master' ||
    !/^[a-zA-Z0-9/_-]+$/.test(cleanBranch)
  ) {
    throw new Error(
      `Invalid publish branch name '${options.branchName}'. Never publish directly to main/master.`,
    );
  }

  const validation = validateVault(vaultDir);
  if (!validation.valid) {
    throw new Error(
      `Vault validation failed with ${String(validation.errorCount)} error(s). Run 'aik validate' and fix before publishing.`,
    );
  }

  const porcelain = runGit(vaultDir, ['status', '--porcelain']);
  const changedFiles = porcelain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (options.dryRun || changedFiles.length === 0) {
    return {
      dryRun: Boolean(options.dryRun),
      branchName: cleanBranch,
      validation,
      committed: false,
      commitHash: null,
      changedFiles,
      nextStepHint:
        changedFiles.length === 0
          ? 'No pending vault changes to publish.'
          : `Dry-run passed. Re-run without --dry-run to commit on branch '${cleanBranch}'.`,
    };
  }

  runGit(vaultDir, ['checkout', '-B', cleanBranch]);
  runGit(vaultDir, ['add', '.']);
  runGit(vaultDir, ['commit', '-m', options.commitMessage]);
  const commitHash = runGit(vaultDir, ['rev-parse', '--short', 'HEAD']);

  return {
    dryRun: false,
    branchName: cleanBranch,
    validation,
    committed: true,
    commitHash,
    changedFiles,
    nextStepHint: `Push and open a PR: git -C "${vaultDir}" push -u origin ${cleanBranch}`,
  };
}
