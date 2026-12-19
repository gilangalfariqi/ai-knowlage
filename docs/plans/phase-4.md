# Phase 4 Plan: Localhost UI MVP & Daemon REST API

## Objective

Build the complete daemon REST API (with bearer-token authentication for write endpoints from `~/.ai-knowledge/token`) and the offline-first, desktop-first React 19 UI served directly by the daemon at `http://127.0.0.1:4317`, covering all 7 Phase 4 MVP pages (**Dashboard**, **Projects**, **Knowledge**, **Router Playground**, **Policy**, **Handoff/Inbox**, **Adapter Health**), centralized Bahasa Indonesia strings (`apps/ui/src/i18n/id.ts`), `Ctrl/Cmd+K` command palette, dark/light mode, CodeMirror 6 Markdown editor, Recharts visualizations, and automated e2e tests for the Inbox and Router Playground flows.

---

## Files to Create / Modify

### Core (`packages/core`)

- `packages/core/src/dashboard.ts` — Aggregations for Dashboard & Adapter Health:
  - `getDashboardMetrics(db)` — Estimated tokens saved (`baseline - actual`), level distribution (`L0`–`L4`), web-needed count, orphan-call rate (% of `mcp_calls` without `plan_id`), recent router logs, index freshness per project.
  - `getAdapterHealth(db, project, config)` — Checks whether `AGENTS.md` (with managed block & line count ≤ 150) and `.agents/skills/{ai-knowledge-router,ctx,wrap}/SKILL.md` exist and are up to date.
- `packages/core/src/inbox.ts` — Add Inbox management functions:
  - `listInboxItems(db, status?)`
  - `approveInboxItem(db, vaultDir, id, edits?)` — Promotes a `brief` item into `briefs` table (and writes `projects/<project>/brief-<id>.md` in vault), or promotes an `entry` item into a valid frontmatter Markdown file in the vault (`conventions/`, `architecture/adr/`, etc.) and re-indexes the vault.
  - `rejectInboxItem(db, id)` — Marks item `rejected` with `reviewed_at`.
- `packages/core/src/vault.ts` — Add `listDocs(db)` and `saveDoc(db, vaultDir, relPath, markdown)` (validates frontmatter + `realpath` containment, writes file, and re-indexes vault).
- `packages/core/src/policy.ts` — Add `readProjectPolicyYaml(rootPath)` and `saveProjectPolicyYaml(rootPath, yamlText)` (validates with `PolicyConfigSchema` before writing to `<project>/.ai-knowledge/policy.yaml`).
- `packages/core/src/index.ts` — Export all new Phase 4 helpers.

### Daemon (`packages/daemon`)

- `packages/daemon/src/auth.ts` — Bearer token loader/verifier reading `~/.ai-knowledge/token` (or injected token in tests), rejecting missing/invalid bearer tokens with `401` on write endpoints.
- `packages/daemon/src/api.ts` — REST API routes under `/api`:
  - `GET /api/bootstrap` — Same-origin localhost bootstrap returning daemon status and UI bearer token (blocked if cross-site `Sec-Fetch-Site` or invalid `Origin`).
  - `GET /api/dashboard` — Dashboard metrics & level distribution.
  - `GET /api/projects`, `POST /api/projects` (add), `POST /api/projects/:name/index`, `GET /api/projects/:name/repo-map`
  - `GET /api/projects/:name/policy`, `PUT /api/projects/:name/policy`
  - `GET /api/projects/:name/adapters/health`, `POST /api/projects/:name/adapters/preview`, `POST /api/projects/:name/adapters/apply`
  - `GET /api/knowledge`, `GET /api/knowledge/doc`, `PUT /api/knowledge/doc`, `POST /api/knowledge/reindex`
  - `POST /api/router/simulate` — Runs `routeContext` for Router Playground (returns full `ContextPlan` with `reason`, `read`, `knowledge`, `web`, `estimated_tokens`).
  - `GET /api/inbox`, `POST /api/inbox/:id/approve`, `POST /api/inbox/:id/reject`, `GET /api/briefs`
- `packages/daemon/src/app.ts` & `server.ts` — Mount `/api` routes and serve built static UI (`apps/ui/dist`) with SPA fallback to `index.html`.

### UI (`apps/ui`)

- `apps/ui/package.json` — Add React 19, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `@tanstack/react-query`, `react-router-dom`, `@codemirror/view`, `@codemirror/state`, `@codemirror/lang-markdown`, `@codemirror/basic-setup`, `recharts`, `lucide-react`, plus `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` for UI e2e tests.
- `apps/ui/vite.config.ts`, `apps/ui/index.html`, `apps/ui/tsconfig.json`
- `apps/ui/src/i18n/id.ts` — Complete centralized Bahasa Indonesia UI copy (navigation, labels, empty states, errors, "estimasi" disclaimers, "Kenapa?" explanations).
- `apps/ui/src/lib/api.ts` — Typed localhost API client with automatic bootstrap bearer token handling.
- `apps/ui/src/components/Layout.tsx` — Desktop-first sidebar shell, dark/light theme toggle, `Ctrl/Cmd+K` command palette modal.
- `apps/ui/src/components/MarkdownEditor.tsx` — CodeMirror 6 Markdown editor wrapper.
- `apps/ui/src/pages/`:
  - `DashboardPage.tsx` (KPI cards + Recharts bar chart of L0–L4 distribution + recent logs)
  - `ProjectsPage.tsx` (project list, register form, reindex button, repo map viewer)
  - `KnowledgePage.tsx` (doc list with tokens & `read_when`, CodeMirror 6 editor, save & reindex)
  - `PlaygroundPage.tsx` (task + hints input → level badge, "Kenapa?" reason card, `read`/`knowledge`/`web` lists, estimated tokens)
  - `PolicyPage.tsx` (policy YAML editor per project, save with Zod validation, inline test-case runner)
  - `HandoffPage.tsx` (Inbox pending queue with inline edit + Approve / Reject + active Briefs list)
  - `AdapterHealthPage.tsx` (daemon/MCP/rules/skills health status + diff preview modal + Apply button)
- `apps/ui/src/App.tsx` & `apps/ui/src/main.tsx`

### Tests

- `packages/daemon/test/api.test.ts` — Auth enforcement (`401` without bearer token on writes), full Inbox lifecycle (Claude Desktop `save_brief` → Inbox → Approve → appears in `briefs` + vault; `propose_entry` → Approve → appears in Knowledge vault), Router Playground simulation, Policy save/validate, Adapter Health + preview/apply.
- `apps/ui/test/flows.test.tsx` — UI component/flow e2e tests (jsdom + React Testing Library + TanStack Query + MemoryRouter) exercising the **Handoff/Inbox approve flow** and **Router Playground simulate flow** end-to-end against mocked/local API responses.

---

## Dependencies & Justifications

- `react` & `react-dom` (`^19.1.0`), `@types/react`, `@types/react-dom` — Required by brief Section 4.
- `vite` (`^6.3.0`), `@vitejs/plugin-react` (`^4.5.0`) — Required by brief Section 4.
- `tailwindcss` (`^4.1.0`), `@tailwindcss/vite` (`^4.1.0`) — Required by brief Section 4.
- `@tanstack/react-query` (`^5.75.0`) — Required by brief Section 4.
- `react-router-dom` (`^7.5.0`) — Required by brief Section 4.
- `codemirror`, `@codemirror/lang-markdown`, `@codemirror/state`, `@codemirror/view` — Required by brief Section 4 for Markdown editing.
- `recharts` (`^2.15.0`) — Required by brief Section 4 for Dashboard charts.
- `lucide-react` (`^0.511.0`) — Crisp offline SVG icons (standard companion for Tailwind/shadcn UI).
- `jsdom`, `@testing-library/react`, `@testing-library/user-event` (devDependencies in `apps/ui`) — Needed for Phase 4 DoD UI e2e tests.

---

## Risks & Mitigations

1. **ESLint / TypeScript strict checks on JSX/TSX in `apps/ui`**:
   - _Mitigation_: Configure `apps/ui/tsconfig.json` with `"jsx": "react-jsx"` and include `apps/ui/src/**/*.tsx` & `apps/ui/test/**/*.tsx` in `tsconfig.eslint.json`.
2. **CodeMirror 6 & Recharts rendering in jsdom tests**:
   - _Mitigation_: Focus `apps/ui/test/flows.test.tsx` on the exact DoD flows (Handoff/Inbox approve/reject and Router Playground simulation) where standard DOM interactions run fast and deterministically in jsdom, while testing `vite build` for full production bundle integrity.

---

## Verification Plan

1. `pnpm build` (including `vite build` for `apps/ui`) — zero errors.
2. `pnpm typecheck && pnpm lint && pnpm format:check` — zero errors/warnings.
3. `pnpm test` — all existing tests + new daemon REST API auth/Inbox/Playground tests + UI flow e2e tests pass.
4. Manual smoke check: start daemon serving built UI and probe `/` (`index.html`), `/api/bootstrap`, `/api/dashboard`, `/api/router/simulate`, and `/api/inbox` in one command.
