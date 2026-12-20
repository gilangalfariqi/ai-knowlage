# Phase 7 Plan: Team Mode, Quality Gates, Retrieval Caching & Agensi.io Bundle

## Objective

Combine the strongest team-collaboration and quality-governance capabilities from the `Team Knowledge Hub (tk)` proposal into **AI Knowledge (`aik`)** — upgrading the document lifecycle (`verified_by`, `supersedes`, `applies_to`), adding a CI-ready `aik validate` gate (frontmatter, secrets + PII, broken links, duplicate detection), adding deterministic retrieval caching + metadata ranking boost for faster lookups, adding Team Git workflows (`aik sync --ff-only`, `aik publish` via clean worktree/branch, state lock), and building an **Agensi.io Marketplace Packager** (`pnpm pack:agensi`) that produces a clean, < 2 MB ZIP with `SKILL.md` at the root.

---

## Files to Create / Modify

### Shared (`packages/shared`)

- `packages/shared/src/schemas.ts` —
  - Extend `DocStatusSchema` with `'proposed' | 'verified' | 'approved'` (backward-compatible with `'draft' | 'active' | 'deprecated'`).
  - Extend `DocFrontmatterSchema` with optional `id`, `applies_to` (`string[]`), `verified_by`, and `supersedes`.

### Core (`packages/core`)

- `packages/core/src/security.ts` — Add `containsPii(text)` (detects common PII such as personal emails, phone/ID patterns, and connection strings with credentials) alongside `containsSecret(text)`.
- `packages/core/src/cache.ts` — Deterministic in-memory LRU cache (`RetrievalCache`) with automatic invalidation via `(projectLastIndexedAt, vaultDocCount)` fingerprint for sub-millisecond repeated lookups.
- `packages/core/src/validator.ts` —
  - `computeJaccardSimilarity(a, b)` — Lightweight deterministic token-set similarity for duplicate detection (no ML/embedding required).
  - `validateVault(vaultDir)` — CI-ready validator checking: YAML frontmatter schema, secrets & PII, broken local Markdown links, > 300-line size warnings, `verified`/`approved` without `verified_by`, and duplicate/near-duplicate docs (similarity ≥ 0.75).
- `packages/core/src/team-git.ts` —
  - `withStateLock(lockPath, fn)` — Atomic file lock (`wx` flag with stale-lock recovery) to prevent concurrent state corruption.
  - `syncVaultRepo(db, vaultDir)` — Safe `git fetch` + `git pull --ff-only` (via `execFileSync`, no shell interpolation) requiring clean working tree, followed by `indexVault`.
  - `publishVaultChanges(vaultDir, options)` — Runs `validateVault` first (blocks on errors), creates a new branch (never commits to `main`), stages & commits validated Markdown changes (supports `dryRun: true`).
- `packages/core/src/search.ts` & `packages/core/src/router.ts` —
  - Boost `searchKnowledge` results matching `applies_to` (active project) and `verified`/`approved`/`active` status; deprioritize `deprecated` docs.
  - Wire `RetrievalCache` into `routeContext` for instant repeated lookups.
- `packages/core/src/index.ts` — Export validator, cache, and team-git APIs.

### CLI (`packages/cli`)

- `packages/cli/src/commands.ts` — Add:
  - `aik validate [--vault <dir>] [--json]` (exits `1` when errors exist — CI gate ready)
  - `aik sync [--vault <dir>] [--json]` (git `ff-only` + rebuild vault index)
  - `aik publish --branch <name> [--message <msg>] [--dry-run] [--json]`
  - `aik status [--json]` (single-command hub health summary)

### Agensi.io Marketplace Packager (`marketplace/agensi/` & `scripts/pack-agensi.mjs`)

- `marketplace/agensi/SKILL.md` — Root `SKILL.md` with valid `name` & `description` frontmatter for Agensi.io submission.
- `marketplace/agensi/templates/` — Turnkey templates:
  - `knowledge-doc.md` (with `verified_by`, `applies_to`, `status: proposed`)
  - `policy-nextjs.yaml`, `policy-laravel.yaml`, `policy-flutter.yaml`
  - `vault-ci-validate.yml` (GitHub Actions CI gate running `aik validate`)
- `scripts/pack-agensi.mjs` + root `package.json` script `pack:agensi` — Produces `dist/ai-knowledge-agensi.zip` containing root `SKILL.md`, all 10 `.agents/skills/*/SKILL.md`, `bundles/ai-knowledge.mcpb`, `templates/`, and `references/` (< 2 MB, zero secrets/node_modules).

### Tests

- `packages/core/test/team-mode.test.ts` — Tests:
  - `validateVault` (valid doc, secret rejection, PII rejection, broken link detection, duplicate detection, `verified` without `verified_by` rejection)
  - `RetrievalCache` hit/invalidation & `applies_to` ranking boost
  - `withStateLock` mutual exclusion
  - `syncVaultRepo` (`ff-only`) & `publishVaultChanges` (`--dry-run` and real branch commit on a temp bare+clone Git repo)

---

## Dependencies & Justifications

- **Zero new external npm packages!** Uses Node built-ins (`node:child_process` `execFileSync`, `node:fs`, `node:zlib`).

---

## Verification Plan

1. `pnpm build && pnpm --filter @ai-knowledge/mcp-stdio build:mcpb && pnpm pack:agensi` — all succeed; verify `dist/ai-knowledge-agensi.zip` < 50 MB (target < 2 MB) with `SKILL.md` at ZIP root.
2. `pnpm typecheck && pnpm lint && pnpm format:check` — zero errors/warnings.
3. `pnpm test` — all existing 52 tests + new Phase 7 team-mode/validator/cache/git tests pass.
