# Phase 0 Plan: Foundation & Spike

## Objective

Establish the `ai-knowledge` monorepo skeleton, local CI pipeline (`typecheck`, `lint`, `test`), a small TypeScript + PHP fixture repository (`fixtures/sample-repo`), and minimal dummy MCP servers (`route_context` and `save_brief` stubs) over both **Streamable HTTP** (`packages/daemon`) and **stdio** (`packages/mcp-stdio`), verified end-to-end with the official MCP TypeScript SDK client. Document all verified external specifications and adapter paths in `docs/adapters/` and summarize spike findings and deviations in `docs/spike-report.md`.

---

## Files to Create

### Root & Tooling

- `package.json` — Root workspace scripts (`typecheck`, `lint`, `test`, `format`, `format:check`, `build`).
- `pnpm-workspace.yaml` — Declares `apps/*` and `packages/*`.
- `tsconfig.base.json` — Shared strict TypeScript compiler options (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, ESM `NodeNext`).
- `tsconfig.json` — Root solution/project references config.
- `eslint.config.mjs` — ESLint flat config with `typescript-eslint` and Prettier compatibility.
- `.prettierrc` & `.prettierignore` — Code formatting configuration.
- `vitest.config.ts` — Vitest workspace/root test runner config.
- `.gitignore` — Ignores `node_modules`, `dist`, coverage, local `.env*`, and OS artifacts.

### Workspace Packages

- `packages/shared/` (`package.json`, `tsconfig.json`, `src/index.ts`, `src/schemas.ts`)
  - Shared Zod schemas and TypeScript types for `route_context` input/output (`ContextPlan`), `save_brief` input/output, and deterministic tool metadata constants.
- `packages/daemon/` (`package.json`, `tsconfig.json`, `src/index.ts`, `src/app.ts`, `src/mcp.ts`, `src/server.ts`, `test/mcp-http.test.ts`)
  - Hono HTTP server bound strictly to `127.0.0.1` (default port `4317`, configurable via `AIK_PORT`), `Origin` validation middleware (rejects invalid origins with `403`), `/health` endpoint, and `/mcp` Streamable HTTP endpoint exposing dummy `route_context` and `save_brief` tools in deterministic order.
- `packages/mcp-stdio/` (`package.json`, `tsconfig.json`, `src/index.ts`, `src/server.ts`, `test/mcp-stdio.test.ts`)
  - Stdio MCP server exposing the same dummy `route_context` and `save_brief` tools (with optional daemon HTTP forwarding in future phases; Phase 0 supports standalone stub + deterministic `tools/list`), plus a draft `.mcpb` `manifest.json` example documented in `docs/adapters/claude-desktop.md`.
- `packages/core/` (`package.json`, `tsconfig.json`, `src/index.ts`) — Placeholder package for Phase 1.
- `packages/generators/` (`package.json`, `tsconfig.json`, `src/index.ts`) — Placeholder package for Phase 3.
- `packages/cli/` (`package.json`, `tsconfig.json`, `src/index.ts`) — Placeholder CLI entrypoint (`aik`) for Phase 1+.
- `apps/ui/` (`package.json`, `tsconfig.json`, `src/i18n/id.ts`) — Placeholder UI package with centralized Bahasa Indonesia strings file.

### Fixtures, Eval & Documentation

- `fixtures/sample-repo/` — Minimal realistic TypeScript + PHP repository:
  - `package.json`, `composer.json`, `.gitignore`
  - `src/features/checkout/checkout.ts`, `src/features/checkout/checkout.test.ts`, `src/lib/currency.ts`
  - `php/src/OrderService.php`, `php/src/PriceCalculator.php`
  - `.env.example` (safe template) and `docs/README.md`
- `eval/tasks/.gitkeep` — Placeholder directory for Phase 3 benchmark tasks.
- `docs/decisions/.gitkeep` — Placeholder directory for ADRs.
- `docs/adapters/mcp-sdk.md` — Verified MCP specification & TypeScript SDK versions, v1 vs v2 split packages, and transport details.
- `docs/adapters/antigravity.md` — Verified Antigravity rules, skills (and deprecation of legacy workflows), `mcp_config.json` schema/paths, and configurable path strategy.
- `docs/adapters/claude-desktop.md` — Verified Windows `claude_desktop_config.json` path, `.mcpb` archive structure, `manifest.json` v0.4 spec, and installation flow.
- `docs/adapters/stack-verification.md` — Verified notes on Node.js runtime, `sqlite-vec` + `better-sqlite3` Windows compatibility, and maintained `web-tree-sitter` WASM grammar sources.
- `docs/spike-report.md` — Consolidated Phase 0 spike report, SDK client test results, brief deviations, 10-prompt consistency test template, and 5-task manual baseline template.

---

## Dependencies & Justifications

Every dependency is kept strictly minimal for Phase 0:

### Runtime Dependencies

- `zod` (`packages/shared`, `packages/daemon`, `packages/mcp-stdio`) — Required by brief (Section 4) for all schema validation and MCP tool input schemas.
- `@modelcontextprotocol/server` (`packages/daemon`, `packages/mcp-stdio`) — Official MCP TypeScript SDK v2 stable server package (provides `McpServer`, `WebStandardStreamableHTTPServerTransport`, and `StdioServerTransport`). Chosen over legacy monolithic `@modelcontextprotocol/sdk` v1.x because v2 is the current stable line supporting stateless Streamable HTTP natively. _(Fallback: if v2 has compatibility issues with zod or Node runtime during install/test, document and pin `@modelcontextprotocol/sdk` v1.x instead.)_
- `hono` & `@hono/node-server` (`packages/daemon`) — Required by brief (Section 4) as the lightweight localhost HTTP framework; integrates cleanly with `WebStandardStreamableHTTPServerTransport` via Web Standard `Request`/`Response`.

### Dev Dependencies (Root / Test)

- `typescript`, `@types/node` — TypeScript strict typechecking.
- `tsx` — Lightweight TypeScript runner for running the daemon/stdio server directly during Phase 0 spike without complex bundler setup.
- `vitest` — Required by brief (Section 4) for unit and integration testing.
- `@modelcontextprotocol/client` (devDependency in `packages/daemon` and `packages/mcp-stdio`) — Official MCP TypeScript SDK v2 client used in automated tests to verify both Streamable HTTP and stdio servers.
- `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier`, `prettier` — Required by brief (Section 4) for linting and formatting.

---

## Risks & Mitigations

1. **MCP SDK v2 vs Client Compatibility**: Antigravity and Claude Desktop may negotiate `2025-03-26` or `2025-11-25` while SDK v2 targets `2026-07-28`.
   - _Mitigation_: Verify negotiated protocol version and actual client compatibility during testing; if any incompatibility arises, fall back cleanly to `@modelcontextprotocol/sdk` v1.x (which supports `2025-03-26` / `2025-11-25` Streamable HTTP and stdio) and record the finding in `docs/adapters/mcp-sdk.md`.
2. **Node.js v25.2.1 (Non-LTS) on Local Machine**: The host currently runs Node `v25.2.1` instead of Node LTS (v22/v24).
   - _Mitigation_: Phase 0 has no native addons; flag this clearly for Phase 1 because `better-sqlite3` prebuilt binaries on Windows typically target LTS releases.
3. **Live Client Verification Outside Project Directory**: Brief Rule 0.7 forbids modifying files outside the project directory (such as `~/.gemini/config/mcp_config.json` or `%APPDATA%\Claude\claude_desktop_config.json`).
   - _Mitigation_: Verify both transports programmatically using the official MCP SDK client in automated tests, and provide exact, verified configuration snippets + step-by-step manual verification checklists in `docs/spike-report.md` for the user to run in Antigravity and Claude Desktop.
4. **No Git Repository Initialized Yet**: Workspace `w:\ai-knowlage` does not currently have `.git`.
   - _Mitigation_: Leave `git init` to the user (or ask at end of Phase 0) rather than creating commits unprompted.

---

## Verification Plan

1. **Static Checks**:
   - `pnpm typecheck` passes with zero errors across all workspaces.
   - `pnpm lint` passes with zero errors/warnings.
   - `pnpm format:check` passes.
2. **Automated Tests (`pnpm test`)**:
   - Schema validation unit tests in `packages/shared`.
   - Streamable HTTP integration test in `packages/daemon`: starts Hono server on ephemeral localhost port (`127.0.0.1`), verifies `Origin` rejection (`403` for untrusted origin), connects with official MCP SDK client (`StreamableHTTPClientTransport`), asserts deterministic `tools/list` ordering (`route_context`, `save_brief`), and invokes both tools with valid inputs.
   - Stdio integration test in `packages/mcp-stdio`: spawns stdio MCP server via official MCP SDK client (`StdioClientTransport`), asserts deterministic `tools/list` ordering, and invokes both `route_context` and `save_brief`.
3. **Manual Verification Checklist (for User)**:
   - Start daemon (`pnpm --filter @ai-knowledge/daemon dev`) and connect Antigravity via `~/.gemini/config/mcp_config.json`.
   - Configure Claude Desktop via `%APPDATA%\Claude\claude_desktop_config.json` pointing to `packages/mcp-stdio`.
   - Run 10-prompt tool-calling consistency check and 5-task baseline in `docs/spike-report.md`.
