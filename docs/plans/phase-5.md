# Phase 5 Plan: Embeddings, Web Cache & Dependency Docs

## Objective

Add the pluggable embedding provider interface (`none` default | `ollama` | `gemini`), vector storage/KNN retrieval via `sqlite-vec` integrated into 3-signal RRF (`k=60`) hybrid search (with zero degradation when `provider=none`), `web_cache_get` / `web_cache_put` MCP tools with `[UNTRUSTED WEB CONTENT]` tagging and Inbox review, lockfile dependency version tracking (`pnpm-lock.yaml`, `package-lock.json`, `composer.lock`, `pubspec.lock`) with stale `deps/<pkg>@<ver>.md` detection, and the **Web Cache** page in the localhost UI.

---

## Files to Create / Modify

### Shared (`packages/shared`)

- `packages/shared/src/schemas.ts` —
  - Add `WebCacheGetInputSchema`, `WebCachePutInputSchema`, `WebCacheEntrySchema`.
  - Append `web_cache_get` and `web_cache_put` to `MCP_TOOL_ORDER` deterministically (13 tools total).
- `packages/shared/src/index.ts` — Export new schemas and types.

### Core (`packages/core`)

- `packages/core/src/embeddings.ts` —
  - `EmbeddingProviderInterface` (`name`, `dimensions`, `embed(texts)`).
  - `NoneEmbeddingProvider` (default; returns `null`, zero network calls, zero errors).
  - `OllamaEmbeddingProvider` (calls local `http://127.0.0.1:11434/api/embed`, default model `nomic-embed-text`, fail-open on error).
  - `GeminiEmbeddingProvider` (calls Gemini embedding REST API using `GEMINI_API_KEY` env var, fail-open if key missing or request fails).
  - `createEmbeddingProvider(config)` factory + `indexChunkEmbeddings(db, projectId, provider)` + `searchChunksByVector(db, projectId, queryVector, limit)` using `chunks_vec` (`sqlite-vec` KNN).
- `packages/core/src/search.ts` — Extend `searchCode` with optional `queryVector?: Float32Array | null` so vector KNN rankings plug cleanly into the 3-list RRF (`[ftsIds, symbolChunkIds, vectorIds]`, `k=60`); when `queryVector` is absent (`provider=none`), behavior is 100% identical to Phase 2/3.
- `packages/core/src/web-cache.ts` —
  - `UNTRUSTED_WEB_BANNER = '[UNTRUSTED WEB CONTENT]'`
  - `webCachePut(db, input, ttlDays = 30)` — Stores/upserts in `web_cache` with `status = 'untrusted'`, queues a review item in `inbox`, never writes directly to canonical vault.
  - `webCacheGet(db, input)` — Searches unexpired `web_cache` by exact URL or substring query, prefixing untrusted summaries with `[UNTRUSTED WEB CONTENT]`.
  - `listWebCache(db)`, `approveWebCacheEntry(db, id)`, `deleteWebCacheEntry(db, id)`.
- `packages/core/src/deps.ts` —
  - `parseLockfileDependencies(projectRootPath)` — Extracts pinned `name@version` pairs from `pnpm-lock.yaml`, `package-lock.json`, `composer.lock`, and `pubspec.lock`.
  - `auditProjectDependencyDocs(db, projectRootPath)` — Compares lockfile versions against `docs` entries under `deps/<pkg>@<ver>.md`, classifying each as `up_to_date`, `stale` (lockfile version differs from stored doc version), or `missing`.
- `packages/core/src/index.ts` — Export embeddings, web-cache, and deps modules.

### Daemon, Stdio Shim, CLI & UI

- `packages/daemon/src/mcp.ts`, `packages/mcp-stdio/src/server.ts`, `packages/mcp-stdio/mcpb/manifest.json` — Register `web_cache_get` and `web_cache_put` in deterministic `MCP_TOOL_ORDER`.
- `packages/daemon/src/api.ts` — Add `/api/web-cache` (`GET`, `POST /:id/approve`, `DELETE /:id`) and `/api/projects/:name/deps` (`GET`).
- `packages/cli/src/commands.ts` — Add `aik deps --project <name>` to inspect lockfile dependency doc coverage and stale alerts.
- `apps/ui/src/i18n/id.ts`, `apps/ui/src/lib/api.ts`, `apps/ui/src/components/Layout.tsx`, `apps/ui/src/App.tsx`, `apps/ui/src/pages/WebCachePage.tsx` — Add **Web Cache** page to localhost UI (showing untrusted warnings, Approve, and Delete actions).

### Tests

- `packages/core/test/embeddings.test.ts` — Verifies `provider=none` works with zero errors, verifies mock/custom embedding provider writes to `chunks_vec` (`sqlite-vec`) and boosts results via 3-signal RRF, verifies fail-open when provider fails, and asserts 20-task `runEvalSuite` remains ≥ 85% (100%) with `provider=none`.
- `packages/core/test/web-cache-deps.test.ts` — Verifies `webCachePut` / `webCacheGet` (`[UNTRUSTED WEB CONTENT]` marker, Inbox entry created, approve/delete lifecycle) and lockfile parsing (`pnpm-lock.yaml`, `package-lock.json`, `composer.lock`, `pubspec.lock`) + stale doc detection when lockfile version changes.
- Update `packages/daemon/test/mcp-http.test.ts` & `packages/mcp-stdio/test/mcp-stdio.test.ts` for the 13-tool deterministic `MCP_TOOL_ORDER`.

---

## Dependencies & Justifications

- **Zero new external npm packages!** Uses built-in `fetch`, `sqlite-vec` (already installed in Phase 1), and `yaml` (already installed in Phase 3).

---

## Risks & Mitigations

1. **`sqlite-vec` vector dimension mismatch**: `chunks_vec` was created with `float[768]` in Phase 1 migration.
   - _Mitigation_: Normalize/pad or project vectors to 768 dimensions (matching `nomic-embed-text` and Gemini `text-embedding-004` default 768 dims) before inserting/querying `chunks_vec`, and wrap all `chunks_vec` operations in fail-open `try/catch`.
2. **Prompt injection via web cache**:
   - _Mitigation_: Always store web cache separately from canonical vault with `status='untrusted'`, tag all untrusted MCP responses with `[UNTRUSTED WEB CONTENT]`, and require human approval.

---

## Verification Plan

1. `pnpm build && pnpm --filter @ai-knowledge/mcp-stdio build:mcpb && pnpm typecheck && pnpm lint && pnpm format:check` — all green.
2. `pnpm test` — all unit, integration, API, UI, embedding (`none` + vector RRF), web cache, and lockfile dependency tests pass.
3. Confirm 20-task eval suite maintains 100% level accuracy when `embedding.provider = 'none'`.
