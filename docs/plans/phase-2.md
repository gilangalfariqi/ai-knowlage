# Phase 2 Plan: Knowledge Vault, Hybrid Search, MCP Tools & `.mcpb`

## Objective

Implement the Markdown knowledge vault with YAML frontmatter validation and heading-based indexing, hybrid code & knowledge search (FTS5 BM25 + exact/prefix symbol matching merged via RRF `k=60`), SQLite persistence for `inbox`, `briefs`, and `mcp_calls`, full read/inbox MCP tools on the daemon (with deterministic `tools/list` ordering), the `packages/mcp-stdio` stdio → daemon HTTP shim, and `.mcpb` packaging for Claude Desktop.

---

## Files to Create / Modify

### Shared (`packages/shared`)

- `packages/shared/src/schemas.ts` — Add Zod schemas for:
  - `MCP_TOOL_ORDER` (deterministic Phase 2 ordering: `route_context`, `repo_map`, `search_code`, `search_knowledge`, `get_doc`, `get_brief`, `list_briefs`, `save_brief`, `propose_entry`)
  - `DocTypeSchema`, `DocStatusSchema`, `DocFrontmatterSchema`
  - `RepoMapInputSchema`, `SearchCodeInputSchema`, `SearchKnowledgeInputSchema`, `GetDocInputSchema`, `GetBriefInputSchema`, `ListBriefsInputSchema`, `ProposeEntryInputSchema`, `ProposeEntryOutputSchema`
- `packages/shared/src/index.ts` — Export all new schemas and types.

### Core (`packages/core`)

- `packages/core/src/vault.ts` —
  - Lightweight, dependency-free YAML frontmatter parser (handles strings, inline arrays `[a, b]`, block lists `- item`, quoted values, ISO dates) validated via `DocFrontmatterSchema`.
  - `indexVault(db, vaultDir)` — Scans `.md` files in vault, respects `realpath` containment, hashes content for incremental indexing, chunks by Markdown headings into `doc_chunks`, updates `docs` and `docs_fts`, removes deleted docs, and reports frontmatter validation errors without crashing.
  - `getDoc(db, vaultDir, idOrPath, section?)` — Fetches a document by numeric `id` or vault-relative `rel_path`, optionally sliced to a specific heading `section`.
- `packages/core/src/search.ts` —
  - `sanitizeFtsQuery(query)` — Converts free-text / code queries safely into FTS5 match expressions without syntax errors.
  - `reciprocalRankFusion(rankings, k = 60)` — Pure RRF combiner (ready to add vector rankings in Phase 5).
  - `searchCode(db, projectId, query, limit?)` — Combines FTS5 BM25 on `chunks_fts` with exact/prefix matches on `symbols` using RRF (`k=60`).
  - `searchKnowledge(db, query, filters?, limit?)` — FTS5 BM25 search on `docs_fts` joined with `docs` with optional `type`, `status`, `tags`, `project` filters.
- `packages/core/src/inbox.ts` —
  - `saveBriefToInbox(db, input)` — Inserts into `inbox` (`item_type = 'brief'`, `status = 'pending_review'`).
  - `proposeEntryToInbox(db, input)` — Inserts into `inbox` (`item_type = 'entry'`, `status = 'pending_review'`).
  - `listBriefs(db, project)` & `getBrief(db, id)` — Reads from `briefs` table.
  - `logMcpCall(db, entry)` — Records every MCP tool call into `mcp_calls` (`ts`, `client`, `tool`, `plan_id`, `est_tokens_out`).
- `packages/core/src/index.ts` — Export new vault, search, and inbox modules.

### Daemon (`packages/daemon`)

- `packages/daemon/package.json` & `tsconfig.json` — Add `@ai-knowledge/core` workspace dependency.
- `packages/daemon/src/mcp.ts` — Replace Phase 0 stubs with real Phase 2 MCP tool handlers (`repo_map`, `search_code`, `search_knowledge`, `get_doc`, `get_brief`, `list_briefs`, `save_brief`, `propose_entry`; `route_context` remains stub until Phase 3), strictly following `MCP_TOOL_ORDER` and logging every call to `mcp_calls`.
- `packages/daemon/src/app.ts` & `server.ts` — Accept `DaemonRuntimeContext` (`db`, `vaultDir`) or auto-open default `resolveAikPaths()` DB; keep `127.0.0.1` bind and `Origin` 403 guard.

### Stdio Shim & `.mcpb` (`packages/mcp-stdio`)

- `packages/mcp-stdio/package.json` — Add `@modelcontextprotocol/client` as runtime dependency (used to forward stdio tool calls to daemon Streamable HTTP `/mcp`), add `build:mcpb` script.
- `packages/mcp-stdio/src/shim.ts` — Stdio MCP server exposing `MCP_TOOL_ORDER` deterministically and forwarding each tool call to `${AIK_DAEMON_URL}/mcp` via `StreamableHTTPClientTransport` (with fail-open error response if daemon is unreachable).
- `packages/mcp-stdio/src/index.ts` — Wire `serveStdio` to `createStdioShimServer({ daemonUrl })`.
- `packages/mcp-stdio/mcpb/manifest.json` — Valid MCPB v0.4 manifest for Claude Desktop.
- `packages/mcp-stdio/scripts/pack-mcpb.mjs` — Bundles `src/index.ts` into a self-contained ESM file via `esbuild` and packages `manifest.json` + `server/index.js` into `dist/ai-knowledge.mcpb` (standard ZIP archive).

### CLI (`packages/cli`)

- `packages/cli/package.json` & `tsconfig.json` — Add `@ai-knowledge/daemon` dependency.
- `packages/cli/src/commands.ts` — Add `aik index-vault` (indexes vault markdown docs) and `aik serve [--port <n>]` (starts localhost daemon).

### Tests

- `packages/core/test/vault.test.ts` — Frontmatter validation (valid + invalid docs), heading chunking, `getDoc` (full + section), incremental vault reindex, deleted doc cleanup.
- `packages/core/test/search.test.ts` — `sanitizeFtsQuery`, RRF merging, `searchCode` (FTS5 + exact symbol boost), `searchKnowledge` (with type/tag/status filters), `inbox` & `briefs` persistence.
- `packages/daemon/test/mcp-http.test.ts` — Updated for full Phase 2 tool set: asserts exact deterministic `MCP_TOOL_ORDER`, tests `repo_map`, `search_code`, `search_knowledge`, `get_doc`, `save_brief`, `propose_entry`, `list_briefs`, `get_brief`, and verifies `mcp_calls` rows are logged.
- `packages/mcp-stdio/test/mcp-stdio.test.ts` — Starts real daemon HTTP server, connects via `StdioClientTransport` to stdio shim, verifies deterministic `tools/list` order, calls `search_knowledge`, `get_doc`, `repo_map`, and `save_brief` through the shim, plus tests fail-open behavior when daemon is offline and verifies `.mcpb` archive integrity.

---

## Dependencies & Justifications

- **Zero new external npm packages required!**
  - `@modelcontextprotocol/client` is already installed in `packages/mcp-stdio` (promoted from `devDependencies` to `dependencies` so the stdio shim forwards to daemon HTTP).
  - `esbuild` is already in the workspace (via Vite/Vitest/tsx); add as `devDependency` in `packages/mcp-stdio` for bundling the `.mcpb` single-file server entrypoint.
  - YAML frontmatter parsing uses a focused ~60-line parser in `packages/core/src/vault.ts` (strictly validated by Zod), avoiding extra YAML dependencies per brief Rule 0.6.
  - ZIP creation for `.mcpb` uses Node's built-in `zlib` (minimal standard ZIP writer in `pack-mcpb.mjs`), avoiding external zip dependencies and working identically on Windows/macOS/Linux.

---

## Risks & Mitigations

1. **FTS5 syntax errors on code queries** (e.g., `OrderService::createOrderTotal`, `foo-bar`, `a/b.ts`):
   - _Mitigation_: `sanitizeFtsQuery` extracts safe alphanumeric/underscore tokens and quotes each token for FTS5 `MATCH`, with unit tests for punctuation-heavy queries.
2. **Stdio shim connecting to offline daemon**:
   - _Mitigation_: Fail-open catch around `StreamableHTTPClientTransport` returns a clean MCP tool error (`isError: true`) instructing the user to start the daemon (`aik serve`), without crashing the stdio process.
3. **ZIP compatibility of `.mcpb` on Windows**:
   - _Mitigation_: Use standard uncompressed/deflate ZIP format with POSIX forward-slash entry paths (`manifest.json`, `server/index.js`) and verify archive extraction in automated test.

---

## Verification Plan

1. `pnpm build && pnpm typecheck && pnpm lint && pnpm format:check` — zero errors/warnings.
2. `pnpm --filter @ai-knowledge/mcp-stdio build:mcpb` — produces valid `packages/mcp-stdio/dist/ai-knowledge.mcpb`.
3. `pnpm test` — all unit & integration tests pass, including deterministic `tools/list` order, `search_knowledge`/`get_doc`/`repo_map`/`save_brief` over both HTTP and stdio shim, `mcp_calls` telemetry logging, and `.mcpb` archive verification.
