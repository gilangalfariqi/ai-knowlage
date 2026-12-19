# Phase 3 Plan: Context Router, Generators & Eval

## Objective

Implement the deterministic Context Router (`route_context`, `escalate_context`, `read_range`), Zod-validated `policy.yaml` engine, `router_log` persistence, Antigravity adapter generators (`AGENTS.md`, `ai-knowledge-router` skill, `/ctx` and `/wrap` skills, MCP config preview) with managed blocks, unified diff preview, backup, and `--dry-run`, plus 20 benchmark tasks (`eval/tasks/*.yaml`) and `aik eval` targeting ≥ 85% level accuracy and p95 latency < 150 ms.

---

## Files to Create / Modify

### Shared (`packages/shared`)

- `packages/shared/src/policy.ts` — Zod schemas for `policy.yaml` (`PolicyConfigSchema`, `PolicyRuleSchema`, `PolicyConditionSchema`, `ClientProfileSchema`, `DEFAULT_POLICY`).
- `packages/shared/src/schemas.ts` — Add `EscalateContextInputSchema`, `ReadRangeInputSchema`, `ReadRangeOutputSchema`, and update `MCP_TOOL_ORDER` to include `escalate_context` and `read_range` deterministically right after `route_context`.
- `packages/shared/src/index.ts` — Export policy & new tool schemas.

### Core (`packages/core`)

- `packages/core/package.json` — Add `yaml` (`^2.7.0`) for parsing `<project>/.ai-knowledge/policy.yaml` and `eval/tasks/*.yaml`.
- `packages/core/src/policy.ts` — `loadProjectPolicy(rootPath)` loading `<project>/.ai-knowledge/policy.yaml` if present, merging with `DEFAULT_POLICY`, and validating via `PolicyConfigSchema`.
- `packages/core/src/signals.ts` — Deterministic signal extractor (`extractSignals(db, project, task, hints)`):
  - `explicit_paths` (verified against indexed `files` table)
  - `symbols` (matched against indexed `symbols` table)
  - `has_stack_trace` & stack-trace file/line extraction (JS/TS, PHP, Python, Dart)
  - `error_strings`
  - `task_type` (ID + EN keyword rules for `bug | feature | refactor | question | review | deploy | docs | migration | audit | onboarding`)
  - `scope` (`single_file | single_module | cross_module | repo_wide`)
  - `freshness_terms` (ID + EN freshness/version/deprecation/CVE keywords)
  - `dependency_mentions` (matched against project manifests/lockfiles)
- `packages/core/src/router.ts` —
  - `routeContext(db, project, input)` — Evaluates ordered policy rules (first match wins), builds L0–L4 plan via retrieval/import-graph/repo-map, evaluates web decision (`web_cache` / `deps/` checked first), computes token budget + baseline estimate, persists to `router_log`, and returns `ContextPlan`.
  - `escalateContext(db, project, planId, reason)` — Looks up prior plan in `router_log`, steps up one level (`L0→L1→L2→L3→L4`), always enforces `needs_confirmation: true` at `L4`, and logs with `escalated_from`.
- `packages/core/src/read-range.ts` — `readFileRange(db, project, input)` — Enforces `assertPathInsideRoot` + `isDeniedPath` + secret check; resolves symbol line bounds or `[start, end]` with optional `context_lines`, truncates safely to `maxFileTokens`.
- `packages/core/src/eval.ts` — Eval runner (`runEvalSuite(db, project, tasksDir)`) loading YAML benchmark tasks and computing level accuracy, file precision/recall, web accuracy, estimated token stats, and p95 latency.
- `packages/core/src/index.ts` — Export policy, signals, router, read-range, and eval APIs.

### Generators (`packages/generators`)

- `packages/generators/package.json` & `tsconfig.json` — Depend on `@ai-knowledge/core` and `@ai-knowledge/shared`.
- `packages/generators/src/managed-block.ts` — Managed block merger (`<!-- ai-knowledge:begin -->` … `<!-- ai-knowledge:end -->`), unified line diff generator, and safe file writer with `.bak` backup + `--dry-run`.
- `packages/generators/src/templates.ts` — Generators for:
  - `AGENTS.md` (≤ 150 lines, mandatory routing rules + detected project commands + compact repo map)
  - `.agents/skills/ai-knowledge-router/SKILL.md`
  - `.agents/skills/ctx/SKILL.md` (`/ctx <task>` skill)
  - `.agents/skills/wrap/SKILL.md` (`/wrap` skill)
  - Antigravity MCP config preview snippet (`~/.gemini/config/mcp_config.json`)
- `packages/generators/src/index.ts` — `generateProjectAdapters(db, project, options)` returning diffs and writing files unless `dryRun: true`.

### Daemon, Stdio Shim & CLI

- `packages/daemon/src/mcp.ts` — Wire real `route_context`, `escalate_context`, and `read_range` (11 tools total in deterministic `MCP_TOOL_ORDER`).
- `packages/mcp-stdio/src/server.ts` & `packages/mcp-stdio/mcpb/manifest.json` — Add `escalate_context` and `read_range` in identical deterministic `MCP_TOOL_ORDER`.
- `packages/cli/package.json`, `tsconfig.json`, `src/commands.ts` — Add `aik route "<task>" --project <name>`, `aik generate <project> [--dry-run]`, and `aik eval [--project <name>] [--tasks-dir <dir>]`.

### Eval Tasks & Tests

- `eval/tasks/tasks.yaml` (20 benchmark tasks covering TS + PHP in `fixtures/sample-repo` across L0, L1, L2, L3, L4, and web triggers).
- `packages/core/test/router.test.ts` — Unit test for every default policy rule (`pure-question` L0, `has-trace` L1, `explicit-path` L1, `resolved-symbols` L1, `default` L2, `cross-module` L3, `repo-wide` L4, `audit-migrate` L4), web decision (`web_cache` hit vs miss), `escalateContext` (L1→L2→L3→L4 with `needs_confirmation`), `readFileRange` (symbol + line range + path traversal rejection), and `runEvalSuite` asserting level accuracy ≥ 85% and p95 < 150 ms.
- `packages/generators/test/generators.test.ts` — Managed block preservation, idempotency, `--dry-run` no writes, backup creation, `AGENTS.md` ≤ 150 lines, and generated skills frontmatter validity.
- Update `packages/daemon/test/mcp-http.test.ts` & `packages/mcp-stdio/test/mcp-stdio.test.ts` for the 11-tool deterministic `MCP_TOOL_ORDER`.

---

## Dependencies & Justifications

- `yaml` (`^2.7.0`) in `packages/core` — Official, zero-dependency YAML 1.2 parser/stringifier for `<project>/.ai-knowledge/policy.yaml` and `eval/tasks/*.yaml`.

---

## Risks & Mitigations

1. **Keyword ambiguity between L0 (`question`) and L1/L2 (code tasks)**:
   - _Mitigation_: `pure-question` only fires when `task_type === 'question'` AND `explicit_paths.length === 0` AND `symbols.length === 0` AND `!has_stack_trace`.
2. **Overwriting user content in `AGENTS.md`**:
   - _Mitigation_: Strictly modify only inside `<!-- ai-knowledge:begin -->` … `<!-- ai-knowledge:end -->`, create `.bak` backup before overwriting, and support `--dry-run` preview diff.
3. **Rule ordering regressions**:
   - _Mitigation_: Dedicated unit test for every rule in `DEFAULT_POLICY` + 20-task `aik eval` benchmark asserting ≥ 85% level accuracy.

---

## Verification Plan

1. `pnpm build && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test` — all green.
2. `pnpm --filter @ai-knowledge/mcp-stdio build:mcpb` — updated `.mcpb` builds cleanly.
3. Run `aik eval` on `fixtures/sample-repo` with 20 tasks — assert level accuracy ≥ 85% and `route_context` p95 < 150 ms.
4. Run `aik generate ai-knowledge --dry-run` and `aik generate ai-knowledge` (dogfooding on `w:\ai-knowlage`) — verify `AGENTS.md` (≤ 150 lines) and `.agents/skills/{ai-knowledge-router,ctx,wrap}/SKILL.md` are generated cleanly.
