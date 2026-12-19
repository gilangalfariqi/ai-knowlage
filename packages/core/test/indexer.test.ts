import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDatabase, registerProject } from '../src/db/database.js';
import { indexProject, indexSingleFile, reindexProject } from '../src/indexer.js';
import { buildRepoMap } from '../src/repo-map.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

describe('indexer, symbol extraction, import graph & repo map', () => {
  it('indexes fixtures/sample-repo (TS + PHP), resolves imports, and builds repo map', async () => {
    const handle = openDatabase(':memory:');
    try {
      const project = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
      const report = await indexProject(handle.db, project);

      expect(report.totalScanned).toBeGreaterThanOrEqual(7);
      expect(report.indexedFiles).toBe(report.totalScanned);
      expect(report.skippedSecretChunks).toBe(0);
      expect(report.totalSymbols).toBeGreaterThanOrEqual(6);

      const symbolNames = (
        handle.db
          .prepare('SELECT name FROM symbols WHERE project_id = ?')
          .all(project.id) as Array<{ name: string }>
      ).map((r) => r.name);

      expect(symbolNames).toContain('calculateCheckout');
      expect(symbolNames).toContain('formatIdr');
      expect(symbolNames).toContain('OrderService');
      expect(symbolNames).toContain('OrderService::createOrderTotal');
      expect(symbolNames).toContain('PriceCalculator');

      // Import edge from checkout.ts -> currency.ts resolved to target file_id
      const resolvedEdges = handle.db
        .prepare(
          `SELECT f1.rel_path AS src, f2.rel_path AS dst
           FROM edges e
           JOIN files f1 ON f1.id = e.from_file_id
           JOIN files f2 ON f2.id = e.to_file_id
           WHERE e.project_id = ?`,
        )
        .all(project.id) as Array<{ src: string; dst: string }>;

      expect(
        resolvedEdges.some(
          (e) => e.src === 'src/features/checkout/checkout.ts' && e.dst === 'src/lib/currency.ts',
        ),
      ).toBe(true);

      // Repo map should rank highly imported files (currency.ts / checkout.ts) and include signatures
      const repoMap = buildRepoMap(handle.db, project.id, { maxTokens: 1500 });
      expect(repoMap.includedFiles).toBeGreaterThan(0);
      expect(repoMap.map).toContain('src/lib/currency.ts');
      expect(repoMap.map).toContain('calculateCheckout');
      expect(repoMap.estimatedTokens).toBeLessThanOrEqual(1500);

      // Incremental second pass should skip all unchanged files
      const secondReport = await indexProject(handle.db, project);
      expect(secondReport.indexedFiles).toBe(0);
      expect(secondReport.unchangedFiles).toBe(report.totalScanned);
    } finally {
      handle.close();
    }
  });

  it('skips secret files and drops chunks containing hardcoded secrets, and handles incremental edits/deletes', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-idx-test-'));
    const handle = openDatabase(':memory:');
    try {
      fs.writeFileSync(path.join(tempRepo, '.env'), 'DATABASE_URL=postgres://secret\n', 'utf8');
      fs.writeFileSync(
        path.join(tempRepo, 'app.ts'),
        [
          'export function safeHelper(x: number): number {',
          '  return x * 2;',
          '}',
          '',
          'export function leakedSecret(): string {',
          '  return "AKIA1234567890ABCDEF";',
          '}',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tempRepo, 'ephemeral.dart'),
        'class TempWidget {\n  void build() {}\n}\n',
        'utf8',
      );

      const project = registerProject(handle.db, 'temp-repo', tempRepo);
      const report = await indexProject(handle.db, project);

      // .env must be denied and never indexed
      expect(report.skippedDeniedFiles).toBe(1);
      // leakedSecret chunk must be dropped and counted
      expect(report.skippedSecretChunks).toBe(1);

      const storedContent = (
        handle.db
          .prepare('SELECT content FROM chunks WHERE project_id = ?')
          .all(project.id) as Array<{ content: string }>
      )
        .map((c) => c.content)
        .join('\n');
      expect(storedContent).toContain('safeHelper');
      expect(storedContent).not.toContain('AKIA1234567890ABCDEF');

      // Dart symbol extracted
      const dartSymbols = (
        handle.db
          .prepare('SELECT name FROM symbols WHERE project_id = ?')
          .all(project.id) as Array<{ name: string }>
      ).map((s) => s.name);
      expect(dartSymbols).toContain('TempWidget');

      // Single-file incremental update should be well under 2 seconds
      fs.writeFileSync(
        path.join(tempRepo, 'app.ts'),
        'export function safeHelper(x: number): number { return x * 3; }\n',
        'utf8',
      );
      const singleRes = await indexSingleFile(handle.db, project, 'app.ts');
      expect(singleRes.status).toBe('indexed');
      expect(singleRes.durationMs).toBeLessThan(2000);

      // Deleting ephemeral.dart should remove its DB records on next index
      fs.unlinkSync(path.join(tempRepo, 'ephemeral.dart'));
      const afterDelete = await indexProject(handle.db, project);
      expect(afterDelete.deletedFiles).toBe(1);

      // Full reindex rebuilds cleanly
      const rebuilt = await reindexProject(handle.db, project);
      expect(rebuilt.indexedFiles).toBe(1);
    } finally {
      handle.close();
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});
