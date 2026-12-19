# Phase 6 Plan: Automation, Hardening, Doctor & Final Evaluation

## Objective

Complete the remaining automation jobs (`jobs` table, drift detection, size guards, weekly digest, opt-in git hook script generator), `aik doctor` / `aik digest` / `aik mcp-stdio` CLI commands, the **Sessions** and **Automation** UI pages, user documentation (`README.md`), and the final evaluation report (`docs/evaluation-report.md`) comparing estimated token savings and remaining risks.

---

## Files to Create / Modify

### Core (`packages/core`)

- `packages/core/src/automation.ts` —
  - `detectDocDrift(db, vaultDir, project)` — Scans vault docs for referenced repo file paths and flags missing paths.
  - `checkSizeGuards(db, vaultDir, projects)` — Warns when any vault doc exceeds 300 lines or any project's `AGENTS.md` exceeds 150 lines.
  - `generateWeeklyDigest(db, vaultDir)` — Computes stale docs (> 90 days since `last_reviewed` or unreviewed), unused docs, frequently escalated router levels, size guard alerts, and stale dependency docs.
  - `runAutomationJob(db, vaultDir, kind)` & `listJobs(db, limit?)` — Persists job runs (`drift_check`, `size_guard`, `weekly_digest`) into `jobs`.
  - `renderPostCommitHookScript(projectName)` — Opt-in git hook script preview (never auto-installed without explicit user action).
  - `getSessionsLog(db, limit?)` — Correlates `router_log` plans with subsequent `mcp_calls` by `plan_id` and escalation links.
- `packages/core/src/index.ts` — Export automation & sessions APIs.

### Daemon (`packages/daemon`)

- `packages/daemon/src/api.ts` — Add:
  - `GET /api/sessions`
  - `GET /api/automation/digest`
  - `GET /api/automation/jobs`
  - `POST /api/automation/run` (Bearer auth required)

### CLI (`packages/cli`)

- `packages/cli/package.json` & `tsconfig.json` — Add `@ai-knowledge/mcp-stdio` dependency for `aik mcp-stdio`.
- `packages/cli/src/commands.ts` — Add:
  - `aik doctor` (checks state dir, SQLite/`sqlite-vec`, projects, vault, adapters, and localhost daemon reachability)
  - `aik digest` (prints weekly digest, size guards, and drift summary)
  - `aik mcp-stdio` (starts the stdio MCP shim directly)

### UI (`apps/ui`)

- `apps/ui/src/i18n/id.ts` — Add Bahasa Indonesia strings for **Sessions** and **Automation**.
- `apps/ui/src/lib/api.ts` — Add `getSessions`, `getAutomationDigest`, `listJobs`, `runAutomationJob`.
- `apps/ui/src/pages/SessionsPage.tsx` — Displays router log sessions, plan vs subsequent MCP calls (`plan_id`), escalations, and estimated token savings.
- `apps/ui/src/pages/AutomationPage.tsx` — Displays size guards, drift findings, weekly digest, job history, and on-demand job runner buttons.
- `apps/ui/src/components/Layout.tsx` & `apps/ui/src/App.tsx` — Wire `/sessions` and `/automation` routes.

### Documentation & Evaluation

- `README.md` — Complete installation, quickstart (`npx` / local CLI), Antigravity & Claude Desktop (`.mcpb`) setup, CLI reference, and security notes.
- `docs/evaluation-report.md` — Final evaluation report: 20-task benchmark metrics, estimated token reduction vs full-file baseline, real-repo indexing performance, and remaining risks.

### Tests

- `packages/core/test/automation.test.ts` — Tests drift detection, size guards (> 300 lines doc & > 150 lines `AGENTS.md`), weekly digest (> 90 days stale doc + escalated rules), `jobs` persistence, and `getSessionsLog` correlation.

---

## Dependencies & Justifications

- **Zero new external npm packages!**

---

## Risks & Mitigations

1. **False positives in drift detection**:
   - _Mitigation_: Only check explicit repo-relative paths matching known code extensions (`.ts`, `.tsx`, `.js`, `.php`, `.dart`) that look like project paths (`src/`, `packages/`, `php/`, `apps/`), avoiding URLs and generic examples.
2. **Git hooks modifying user `.git/hooks/` unexpectedly**:
   - _Mitigation_: Provide `renderPostCommitHookScript` as preview/opt-in only; never write into `.git/hooks/` automatically.

---

## Verification Plan

1. `pnpm build && pnpm --filter @ai-knowledge/mcp-stdio build:mcpb && pnpm typecheck && pnpm lint && pnpm format:check` — all green.
2. `pnpm test` — all unit, integration, API, UI, and automation tests pass.
3. Run `aik doctor` and `aik digest` in an isolated verification script and confirm clean output.
