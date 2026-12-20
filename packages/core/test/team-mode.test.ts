import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RetrievalCache } from '../src/cache.js';
import { openDatabase, registerProject } from '../src/db/database.js';
import { indexProject } from '../src/indexer.js';
import { clearRouteCache, getRouteCacheStats, routeContext } from '../src/router.js';
import { searchKnowledge } from '../src/search.js';
import { publishVaultChanges, syncVaultRepo, withStateLock } from '../src/team-git.js';
import { computeJaccardSimilarity, validateVault } from '../src/validator.js';
import { indexVault } from '../src/vault.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

describe('Phase 7 Team Mode: validator, cache, status boost, lock & git sync/publish', () => {
  it('validates vault frontmatter, verified_by, secrets, PII, broken links, and duplicates', () => {
    const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-validate-test-'));
    try {
      fs.mkdirSync(path.join(vaultDir, 'conventions'), { recursive: true });

      // 1. Valid verified doc
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'good.md'),
        [
          '---',
          'id: kb-2026-0001',
          'title: Safe API Errors',
          'type: convention',
          'tags: [api, errors]',
          'applies_to: [sample-repo]',
          'read_when: When editing API handlers',
          'status: verified',
          'verified_by: "pnpm test -> 52/52 passed (2026-12-20)"',
          '---',
          'Always return JSON error payloads with status codes.',
        ].join('\n'),
        'utf8',
      );

      // 2. Near-duplicate of good.md
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'good-copy.md'),
        [
          '---',
          'title: Safe API Errors',
          'type: convention',
          'tags: [api]',
          'read_when: When editing API handlers',
          'status: proposed',
          '---',
          'Always return JSON error payloads with status codes.',
        ].join('\n'),
        'utf8',
      );

      // 3. Bad doc: verified without verified_by + PII + broken link
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'bad.md'),
        [
          '---',
          'title: Bad Doc',
          'type: note',
          'read_when: Never',
          'status: verified',
          '---',
          'Contact john.doe@company.io or postgres://admin:secretpass@db.internal:5432/app',
          'See [missing](./does-not-exist.md).',
        ].join('\n'),
        'utf8',
      );

      const report = validateVault(vaultDir);
      expect(report.totalDocs).toBe(3);
      expect(report.valid).toBe(false);
      expect(report.issues.some((i) => i.code === 'MISSING_VERIFICATION')).toBe(true);
      expect(report.issues.some((i) => i.code === 'PII_DETECTED')).toBe(true);
      expect(report.issues.some((i) => i.code === 'BROKEN_LINK')).toBe(true);
      expect(report.issues.some((i) => i.code === 'DUPLICATE_CONTENT')).toBe(true);
      expect(computeJaccardSimilarity('hello world test', 'hello world test')).toBe(1);
    } finally {
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });

  it('caches repeated routeContext lookups and boosts verified docs over deprecated docs', async () => {
    const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-boost-vault-'));
    const handle = openDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(vaultDir, 'conventions'), { recursive: true });
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'old-tax.md'),
        [
          '---',
          'title: Legacy Tax Rule',
          'type: convention',
          'read_when: When computing tax',
          'status: deprecated',
          '---',
          'Old tax calculation formula for Indonesian orders.',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'new-tax.md'),
        [
          '---',
          'title: Current Tax Rule',
          'type: convention',
          'read_when: When computing tax',
          'status: verified',
          'verified_by: "pnpm test -> pass"',
          '---',
          'Current tax calculation formula for Indonesian orders.',
        ].join('\n'),
        'utf8',
      );
      indexVault(handle.db, vaultDir);

      const hits = searchKnowledge(handle.db, 'tax calculation formula Indonesian', undefined, 5);
      expect(hits[0]?.path).toBe('conventions/new-tax.md');

      const proj = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
      await indexProject(handle.db, proj);
      clearRouteCache();

      const before = getRouteCacheStats();
      const p1 = routeContext(handle.db, proj, {
        task: 'Check src/lib/currency.ts',
        project: proj.name,
      });
      const p2 = routeContext(handle.db, proj, {
        task: 'Check src/lib/currency.ts',
        project: proj.name,
      });
      const after = getRouteCacheStats();

      expect(p1.plan_id).toBe(p2.plan_id);
      expect(after.hits).toBe(before.hits + 1);

      const lru = new RetrievalCache<number>(10);
      lru.set('a', 1);
      expect(lru.get('a')).toBe(1);
    } finally {
      handle.close();
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });

  it('enforces state lock and runs git sync + publish on a branch without touching main', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-git-vault-'));
    const lockPath = path.join(tmpDir, 'state.lock');
    const handle = openDatabase(':memory:');
    try {
      // Lock works and releases cleanly
      const val = withStateLock(lockPath, () => {
        expect(fs.existsSync(lockPath)).toBe(true);
        expect(() => withStateLock(lockPath, () => 1)).toThrow('State lock is currently held');
        return 42;
      });
      expect(val).toBe(42);
      expect(fs.existsSync(lockPath)).toBe(false);

      // Initialize temp git vault
      const vaultDir = path.join(tmpDir, 'vault');
      fs.mkdirSync(path.join(vaultDir, 'conventions'), { recursive: true });
      execFileSync('git', ['init', '-b', 'main'], { cwd: vaultDir });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: vaultDir });
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: vaultDir });
      execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: vaultDir });
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'init.md'),
        [
          '---',
          'title: Initial Doc',
          'type: convention',
          'read_when: Always',
          'status: proposed',
          '---',
          'Initial validated convention.',
        ].join('\n'),
        'utf8',
      );
      execFileSync('git', ['add', '.'], { cwd: vaultDir });
      execFileSync('git', ['commit', '-m', 'init'], { cwd: vaultDir });

      // Sync clean local vault
      const synced = syncVaultRepo(handle.db, vaultDir);
      expect(synced.isGitRepo).toBe(true);
      expect(synced.indexReport.indexedDocs).toBe(1);

      // Add a new doc and test publish dry-run + real feature branch commit
      fs.writeFileSync(
        path.join(vaultDir, 'conventions', 'team-rule.md'),
        [
          '---',
          'title: Team PR Rule',
          'type: convention',
          'read_when: Before opening PR',
          'status: proposed',
          '---',
          'Always run aik validate before opening a pull request.',
        ].join('\n'),
        'utf8',
      );

      expect(() =>
        publishVaultChanges(vaultDir, { branchName: 'main', commitMessage: 'bad' }),
      ).toThrow('Never publish directly to main/master');

      const dry = publishVaultChanges(vaultDir, {
        branchName: 'kb/team-rule',
        commitMessage: 'docs: add team rule',
        dryRun: true,
      });
      expect(dry.committed).toBe(false);
      expect(dry.changedFiles.length).toBeGreaterThan(0);

      const published = publishVaultChanges(vaultDir, {
        branchName: 'kb/team-rule',
        commitMessage: 'docs: add team rule',
        dryRun: false,
      });
      expect(published.committed).toBe(true);
      expect(published.commitHash).toBeTruthy();
    } finally {
      handle.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);
});
