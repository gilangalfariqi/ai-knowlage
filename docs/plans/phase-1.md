# Phase 1 Plan: Store, Indexer & CLI

## Objective

Build the local storage layer, incremental code indexer, symbol/import graph extractor, repo map generator, file watcher, security guardrails (path traversal + secret deny-list/redaction), and the `aik` CLI (`init`, `project add`, `project list`, `index [--watch]`, `reindex`, `repo-map`). Verify on `fixtures/sample-repo` and a real repository (`w:\ai-knowlage`), and check performance targets from brief Section 7.

---

## Files to Create / Modify

### Shared (`packages/shared`)

- `packages/shared/src/config.ts` — Zod schemas for `config.json` (`stateDir`, `vaultDir`, `daemon`, `embedding`, `adapters.antigravity.paths`), project record, and index report types.
- `packages/shared/src/index.ts` — Export new schemas and types.

### Core (`packages/core`)

- `packages/core/package.json` — Add Phase 1 runtime dependencies (`better-sqlite3`, `sqlite-vec`, `web-tree-sitter`, `tree-sitter-wasms`, `chokidar`, `ignore`, `zod`) and devDependency (`@types/better-sqlite3`).
- `packages/core/src/paths.ts` — Resolve `~/.ai-knowledge/` (overridable via `AIK_HOME` for tests), `index.db`, `config.json`, `token` (0600), and default vault `~/ai-knowledge-vault/`.
- `packages/core/src/security.ts` —
  - `assertPathInsideRoot(rootDir, targetPath)` using `fs.realpathSync` to prevent path traversal and symlink escapes.
  - `isDeniedPath(relPath)` enforcing brief Section 14 deny-list (`.env*`, `*.pem`, `*.key`, `id_rsa*`, `credentials*`, `*secret*`, `.git`, `node_modules`, `vendor`, `build`, `dist`).
  - `containsSecret(text)` scanning common secret patterns (AWS keys, GitHub/GitLab tokens, private key headers, JWTs, high-confidence `api_key`/`password`/`secret`/`token` assignments).
- `packages/core/src/tokens.ts` — Lightweight token estimator (`Math.ceil(text.length / 4)`) always labeled as estimate.
- `packages/core/src/db/migrations.ts` — Sequential SQL migrations (`schema_migrations`) creating all brief Section 6 tables: `projects`, `files`, `chunks`, `symbols`, `edges`, `docs`, `doc_chunks`, `chunks_fts`, `docs_fts`, optional `chunks_vec` (when `sqlite-vec` loads), `inbox`, `briefs`, `web_cache`, `router_log`, `mcp_calls`, `jobs`, `settings`.
- `packages/core/src/db/database.ts` — `openDatabase(dbPath)` opening `better-sqlite3` in WAL mode with foreign keys enabled, attempting `sqliteVec.load(db)` in `try/catch` (fail-open degradation to FTS5 + symbol), and applying pending migrations.
- `packages/core/src/scanner.ts` — Project file scanner respecting `.gitignore` (via `ignore`), deny-list, `realpath` containment, binary/oversized file skipping, and SHA-256 content hashing.
- `packages/core/src/parser.ts` —
  - `web-tree-sitter` loader using `tree-sitter-wasms` for priority languages: TypeScript, TSX, JavaScript, PHP, Dart.
  - Extracts symbols (functions, classes, methods, interfaces, types, constants) with line ranges and concise signatures, plus import/use/require specifiers for the import graph.
  - Fallback line/heading chunker for unsupported languages or if a WASM grammar fails to load.
  - Splits chunks exceeding ~500 estimated tokens into smaller line blocks.
- `packages/core/src/indexer.ts` —
  - `indexProject(db, project, options)` — Incremental hash-based indexing inside SQLite transactions: skips unchanged files, re-indexes modified/new files, drops chunks containing detected secrets (incrementing `skippedSecretChunks`), deletes removed files, updates `chunks_fts`, and resolves local relative imports into `edges`.
  - `reindexProject(db, project)` — Clears indexed rows for the project and rebuilds from scratch.
- `packages/core/src/repo-map.ts` —
  - `buildRepoMap(db, projectId, options)` — Ranks files by import-graph centrality (in-degree + weighted out-degree), formats a compact tree of files and symbol signatures, and truncates cleanly to `max_tokens`.
- `packages/core/src/watcher.ts` —
  - `watchProject(db, project, callbacks)` — `chokidar` watcher ignoring `.gitignore`/deny-list directories, debouncing bursts, and invoking single-file incremental reindex (< 2s target).
- `packages/core/src/index.ts` — Re-export public Phase 1 APIs.

### CLI (`packages/cli`)

- `packages/cli/package.json` — Depend on `@ai-knowledge/core` and `@ai-knowledge/shared`.
- `packages/cli/src/commands.ts` — Command handlers for `init`, `project add`, `project list`, `index [--project] [--watch]`, `reindex [--project]`, `repo-map --project <name> [--max-tokens <n>]`.
- `packages/cli/src/index.ts` — Lightweight argument parser (zero extra CLI framework dependency needed yet) invoking handlers and printing structured human-readable output.

### Tests (`packages/core/test/` & `packages/cli/test/`)

- `packages/core/test/security.test.ts` — Path traversal (`../`, absolute outside path, symlink escape), deny-list files, and secret pattern detection.
- `packages/core/test/db.test.ts` — Migration idempotency, all required tables present, `sqlite-vec` load or graceful degradation, FTS5 queryability.
- `packages/core/test/indexer.test.ts` — Indexing `fixtures/sample-repo` (TS + PHP symbols, import edges, repo map), incremental reindex skipping unchanged files, deleting removed files, secret-chunk skipping, and single-file reindex latency (< 2s).
- `packages/cli/test/cli.test.ts` — End-to-end CLI flow (`init`, `project add`, `index`, `reindex`, `repo-map`) in an isolated temp `AIK_HOME`.

---

## Dependencies & Justifications

- `better-sqlite3` (`^13.0.3`) + `@types/better-sqlite3` — Required by brief Section 4 for synchronous, fast local SQLite + FTS5 storage.
- `sqlite-vec` (`^0.1.9`) — Required by brief Section 4 for optional vector search extension; wrapped in fail-open `try/catch`.
- `web-tree-sitter` (`^0.27.3`) & `tree-sitter-wasms` (`^0.1.13`) — Required by brief Section 4 for WASM-based symbol and import parsing across TS/TSX/JS, PHP, and Dart without native compiler toolchains.
- `chokidar` (`^5.0.0`) — Required by brief Section 4 for cross-platform file watching.
- `ignore` (`^7.0.5`) — Required by brief Section 4 for `.gitignore`-compliant scanning.
- Zero CLI parser library added (built-in `process.argv` parser keeps dependencies minimal per brief Rule 0.6).

---

## Risks & Mitigations

1. **`better-sqlite3` native addon on Windows + Node `v25.2.1`**:
   - _Mitigation_: Test `pnpm install` immediately after updating `packages/core/package.json`. Note pnpm v10 ignores build scripts by default unless configured via `pnpm.onlyBuiltDependencies` in root `package.json`; add `"better-sqlite3"` to `pnpm.onlyBuiltDependencies` so prebuild-install/build runs cleanly.
2. **`web-tree-sitter@0.27.3` vs `tree-sitter-wasms@0.1.13` WASM ABI compatibility**:
   - _Mitigation_: Verify actual parsing of TS, TSX, JS, PHP, and Dart in `packages/core/test/indexer.test.ts`. If any grammar has an ABI mismatch, adjust `web-tree-sitter` version to match `tree-sitter-wasms` or record fallback behavior clearly.
3. **Symlink tests on Windows**:
   - _Mitigation_: Creating symlinks on Windows without Developer Mode/Admin can throw `EPERM`. Handle `EPERM` gracefully in symlink unit test while always testing `..` traversal and out-of-root absolute paths unconditionally.

---

## Verification Plan

1. `pnpm build && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test` — all green.
2. Automated tests cover:
   - Path traversal rejection & secret-file/secret-chunk skipping.
   - `fixtures/sample-repo` indexing (TS + PHP symbols, import graph edges, repo map).
   - Incremental reindex (unchanged files skipped, modified file < 2s, deleted file removed).
   - CLI `aik init`, `aik project add`, `aik index`, `aik reindex`, `aik repo-map`.
3. Manual / real-repo verification:
   - Run `aik index` on `fixtures/sample-repo` and on this real repo (`w:\ai-knowlage`), recording file counts, symbol counts, and indexing time.
   - Run a synthetic 5,000-file benchmark (in temp dir, cleaned up after) to check the `< 60s` target from brief Section 7.
