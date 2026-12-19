import { describe, expect, it } from 'vitest';
import { openDatabase, registerProject } from '../src/db/database.js';

const EXPECTED_TABLES = [
  'projects',
  'files',
  'chunks',
  'symbols',
  'edges',
  'docs',
  'doc_chunks',
  'chunks_fts',
  'docs_fts',
  'inbox',
  'briefs',
  'web_cache',
  'router_log',
  'mcp_calls',
  'jobs',
  'settings',
];

describe('SQLite store & migrations', () => {
  it('creates all required schema tables and supports FTS5 + sqlite-vec (or graceful fallback)', () => {
    const handle = openDatabase(':memory:');
    try {
      const rows = handle.db
        .prepare("SELECT name FROM sqlite_master WHERE type IN ('table', 'view')")
        .all() as Array<{ name: string }>;
      const names = new Set(rows.map((r) => r.name));

      for (const table of EXPECTED_TABLES) {
        expect(names.has(table)).toBe(true);
      }

      if (handle.vecEnabled) {
        expect(names.has('chunks_vec')).toBe(true);
        expect(handle.vecVersion).toBeTruthy();
      }

      handle.db
        .prepare(
          'INSERT INTO chunks_fts (content, symbol_name, rel_path, project_id, chunk_id) VALUES (?, ?, ?, ?, ?)',
        )
        .run('calculateCheckout discount subtotal', 'calculateCheckout', 'checkout.ts', 1, 1);

      const hits = handle.db
        .prepare("SELECT symbol_name FROM chunks_fts WHERE chunks_fts MATCH 'discount'")
        .all() as Array<{ symbol_name: string }>;
      expect(hits).toHaveLength(1);
      expect(hits[0]?.symbol_name).toBe('calculateCheckout');
    } finally {
      handle.close();
    }
  });

  it('registers projects idempotently by name', () => {
    const handle = openDatabase(':memory:');
    try {
      const p1 = registerProject(handle.db, 'sample', process.cwd());
      const p2 = registerProject(handle.db, 'sample', process.cwd());
      expect(p1.id).toBe(p2.id);
      expect(p1.name).toBe('sample');
    } finally {
      handle.close();
    }
  });
});
