import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ProjectRecord } from '@ai-knowledge/shared';
import { MIGRATIONS } from './migrations.js';

const require = createRequire(import.meta.url);

export interface DatabaseHandle {
  db: DatabaseSync;
  vecEnabled: boolean;
  vecVersion: string | null;
  close: () => void;
}

function tryLoadSqliteVec(db: DatabaseSync): { enabled: boolean; version: string | null } {
  try {
    const sqliteVec = require('sqlite-vec') as { load: (database: DatabaseSync) => void };
    sqliteVec.load(db);
    const row = db.prepare('SELECT vec_version() AS version').get() as
      { version?: unknown } | undefined;
    const version = typeof row?.version === 'string' ? row.version : null;

    // Optional vector table (populated when embedding provider != 'none' in Phase 5).
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_vec USING vec0(
        chunk_id INTEGER PRIMARY KEY,
        embedding float[768]
      );
    `);

    return { enabled: true, version };
  } catch {
    // Graceful degradation to FTS5 + symbol search per brief Section 4.
    return { enabled: false, version: null };
  }
}

export function openDatabase(dbPath: string): DatabaseHandle {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath, { allowExtension: true });
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA synchronous = NORMAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{
    version: number;
  }>;
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  const insertMigration = db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)');

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }
    db.exec('BEGIN');
    try {
      db.exec(migration.sql);
      insertMigration.run(migration.version, migration.name);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const vecStatus = tryLoadSqliteVec(db);

  return {
    db,
    vecEnabled: vecStatus.enabled,
    vecVersion: vecStatus.version,
    close: () => {
      db.close();
    },
  };
}

export function registerProject(db: DatabaseSync, name: string, rootPath: string): ProjectRecord {
  const realRoot = fs.realpathSync(rootPath);
  db.prepare(
    `INSERT INTO projects (name, root_path) VALUES (?, ?)
     ON CONFLICT(name) DO UPDATE SET root_path = excluded.root_path`,
  ).run(name, realRoot);

  const row = db
    .prepare('SELECT id, name, root_path, created_at, last_indexed_at FROM projects WHERE name = ?')
    .get(name) as ProjectRecord | undefined;

  if (!row) {
    throw new Error(`Failed to register project '${name}'`);
  }
  return row;
}

export function getProjectByName(db: DatabaseSync, name: string): ProjectRecord | undefined {
  return db
    .prepare('SELECT id, name, root_path, created_at, last_indexed_at FROM projects WHERE name = ?')
    .get(name) as ProjectRecord | undefined;
}

export function listProjects(db: DatabaseSync): ProjectRecord[] {
  return db
    .prepare('SELECT id, name, root_path, created_at, last_indexed_at FROM projects ORDER BY name')
    .all() as unknown as ProjectRecord[];
}
