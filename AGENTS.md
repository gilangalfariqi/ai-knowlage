<!-- ai-knowledge:begin -->
## Context Routing (MANDATORY) — Project `ai-knowledge`

1. Call `route_context(task, project="ai-knowledge", hints?)` FIRST before reading or searching multiple files.
2. Follow the returned `read` list via `read_range` (pass `plan_id`); do NOT open paths listed in `skip`.
3. If context is insufficient, call `escalate_context(plan_id, reason)` instead of scanning the whole repository.
4. Only search the web when `web.needed` is `true`; check `web.cache_hits` first.
5. When `needs_confirmation` is `true` (L4 repo-wide / migration / audit), ask the user before proceeding.

### Project Commands
- Typecheck: `pnpm typecheck`
- Lint: `pnpm lint`
- Test: `pnpm test`
- Build: `pnpm build`

### Key Files & Symbols (Repo Map)
```text
packages/core/src/security.ts
  L40: class PathTraversalError extends Error
  L41: constructor(message: string)
  L47: function normalizeForComparison(filePath: string): string
  L56: function assertPathInsideRoot(rootDir: string, targetPath: string): string
  L92: function isDeniedPath(relPath: string): boolean
  L121: function containsSecret(text: string): boolean
packages/core/src/db/database.ts
  L10: interface DatabaseHandle
  L17: function tryLoadSqliteVec(db: DatabaseSync): { enabled: boolean; version: string | null }
  L40: function openDatabase(dbPath: string): DatabaseHandle
  L92: function registerProject(db: DatabaseSync, name: string, rootPath: string): ProjectRecord
  L109: function getProjectByName(db: DatabaseSync, name: string): ProjectRecord | undefined
  L115: function listProjects(db: DatabaseSync): ProjectRecord[]
packages/core/src/indexer.ts
  L12: function resolveRelativeImport(
  L55: function deleteFileRecords(db: DatabaseSync, fileId: number): void
  L66: function upsertParsedFile(
  L148: function resolveProjectEdges(db: DatabaseSync, projectId: number): void
  L175: async function indexProject(db: DatabaseSync, project: ProjectRecord): Promise<IndexReport>
  L265: async function indexSingleFile(
  L333: async function reindexProject(
packages/core/src/vault.ts
  L10: interface ParsedFrontmatterResult
  L17: interface VaultIndexError
  L22: interface VaultIndexReport
  L33: interface DocResult
  L49: function unquoteYamlValue(raw: string): string
  L60: function parseInlineArray(raw: string): string[]
  L75: function parseMarkdownFrontmatter(markdown: string): ParsedFrontmatterResult
  L166: interface HeadingChunk
  L174: function chunkMarkdownByHeading(
  L216: function deleteDocRecords(db: DatabaseSync, docId: number): void
  L221: function indexVault(db: DatabaseSync, vaultDir: string): VaultIndexReport
  L388: interface DocRow
  L401: function getDoc(
packages/core/src/index.ts
packages/core/src/tokens.ts
  L5: function estimateTokens(text: string): number
packages/core/src/router.ts
```
<!-- ai-knowledge:end -->
