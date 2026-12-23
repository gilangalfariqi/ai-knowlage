export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        root_path TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_indexed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        rel_path TEXT NOT NULL,
        language TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        line_count INTEGER NOT NULL,
        indexed_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(project_id, rel_path)
      );

      CREATE INDEX IF NOT EXISTS idx_files_project_id ON files(project_id);

      CREATE TABLE IF NOT EXISTS chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        symbol_name TEXT,
        kind TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        content TEXT NOT NULL,
        est_tokens INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_file_id ON chunks(file_id);
      CREATE INDEX IF NOT EXISTS idx_chunks_project_id ON chunks(project_id);

      CREATE TABLE IF NOT EXISTS symbols (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        signature TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_symbols_project_name ON symbols(project_id, name);
      CREATE INDEX IF NOT EXISTS idx_symbols_file_id ON symbols(file_id);

      CREATE TABLE IF NOT EXISTS edges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        from_file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        to_file_id INTEGER REFERENCES files(id) ON DELETE CASCADE,
        raw_specifier TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'import'
      );

      CREATE INDEX IF NOT EXISTS idx_edges_project_from ON edges(project_id, from_file_id);
      CREATE INDEX IF NOT EXISTS idx_edges_project_to ON edges(project_id, to_file_id);

      CREATE TABLE IF NOT EXISTS docs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rel_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        read_when TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        owner TEXT NOT NULL DEFAULT '',
        last_reviewed TEXT,
        sources_json TEXT NOT NULL DEFAULT '[]',
        content_hash TEXT NOT NULL,
        est_tokens INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS doc_chunks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
        heading TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        content TEXT NOT NULL,
        est_tokens INTEGER NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
        content,
        symbol_name,
        rel_path,
        project_id UNINDEXED,
        chunk_id UNINDEXED,
        tokenize = 'unicode61'
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(
        title,
        heading,
        content,
        tags,
        doc_id UNINDEXED,
        doc_chunk_id UNINDEXED,
        tokenize = 'unicode61'
      );

      CREATE TABLE IF NOT EXISTS inbox (
        id TEXT PRIMARY KEY,
        item_type TEXT NOT NULL,
        project TEXT,
        title TEXT NOT NULL,
        body_md TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'pending_review',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        reviewed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS briefs (
        id TEXT PRIMARY KEY,
        project TEXT NOT NULL,
        title TEXT NOT NULL,
        body_md TEXT NOT NULL,
        acceptance_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS web_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'untrusted',
        fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS router_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL DEFAULT (datetime('now')),
        client TEXT NOT NULL,
        project TEXT NOT NULL,
        task_excerpt TEXT NOT NULL,
        level TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        est_tokens INTEGER NOT NULL,
        baseline_tokens INTEGER NOT NULL,
        escalated_from TEXT
      );

      CREATE TABLE IF NOT EXISTS mcp_calls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL DEFAULT (datetime('now')),
        client TEXT NOT NULL,
        tool TEXT NOT NULL,
        plan_id TEXT,
        est_tokens_out INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        result_json TEXT,
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        finished_at TEXT
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: 'ai_usage_events',
    sql: `
      CREATE TABLE IF NOT EXISTS ai_usage_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL DEFAULT (datetime('now')),
        provider TEXT NOT NULL DEFAULT 'gemini',
        model TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'antigravity',
        project TEXT,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        est_cost_usd REAL NOT NULL DEFAULT 0,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ok',
        note TEXT NOT NULL DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_ai_usage_ts ON ai_usage_events(ts DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_usage_model ON ai_usage_events(provider, model);
    `,
  },
];
