# Phase 0 Spike Report

> Date: 2026-12-19
> Environment: Windows (`win32`), Node `v25.2.1`, pnpm `10.26.0`, Git `2.47.0`

## 1. Summary of Verified External Specifications

Full details are documented in `docs/adapters/`:

- [mcp-sdk.md](./adapters/mcp-sdk.md) — MCP TypeScript SDK v2 (`@modelcontextprotocol/server@2.6.0`, `@modelcontextprotocol/client@2.6.0`) supports both `2026-07-28` (stateless Streamable HTTP) and `2025-era` clients seamlessly via `createMcpHandler(..., { legacy: 'stateless' })` and `serveStdio(..., { legacy: 'serve' })`.
- [antigravity.md](./adapters/antigravity.md) — Rules (`AGENTS.md`, 24 KB per-file cap, 20k-token aggregate budget), Skills (`.agents/skills/<name>/SKILL.md`), Global MCP config (`~/.gemini/config/mcp_config.json`, Streamable HTTP via `"url"`).
- [claude-desktop.md](./adapters/claude-desktop.md) — Manual Windows config (`%APPDATA%\Claude\claude_desktop_config.json`) and `.mcpb` Desktop Extension bundle (`manifest_version: "0.4"`, `@anthropic-ai/mcpb` CLI).
- [stack-verification.md](./adapters/stack-verification.md) — `sqlite-vec` + `better-sqlite3` Windows compatibility, Node `v25.2.1` non-LTS risk for Phase 1 native builds, and `web-tree-sitter` WASM grammar sources.

---

## 2. Deviations & Updates from Brief Assumptions

| Area                                        | Brief Assumption                         | Verified Reality                                                                                                                                                                        | Action Taken / Planned                                                                                                        |
| ------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **MCP TypeScript SDK**                      | Monolithic `@modelcontextprotocol/sdk`   | Official stable line is now v2 split packages: `@modelcontextprotocol/server@2.6.0` + `@modelcontextprotocol/client@2.6.0` (v1 `@modelcontextprotocol/sdk@1.29.0` is maintenance-only). | Adopted v2 split packages with dual-era support (`2026-07-28` + `2025-era` stateless fallback).                               |
| **Antigravity Workflows (`/ctx`, `/wrap`)** | Separate workflow files alongside skills | Antigravity deprecated `.agents/workflows/*.md`; Skills (`.agents/skills/<name>/SKILL.md`) now provide first-class `/<name>` slash command invocation + semantic discovery.             | Phase 3 generators will emit `/ctx` and `/wrap` as Skills (`.agents/skills/ctx/SKILL.md` and `.agents/skills/wrap/SKILL.md`). |
| **Antigravity MCP Config Key**              | `serverUrl`                              | Current docs recommend `"url"` (`serverUrl` remains accepted as a legacy alias). Legacy HTTP+SSE (`2024-11-05`) is unsupported.                                                         | Documented `"url"` as primary key; daemon exposes Streamable HTTP at `http://127.0.0.1:4317/mcp`.                             |
| **Local Node.js Version**                   | Latest Node.js LTS                       | Host currently has Node `v25.2.1` (non-LTS Current).                                                                                                                                    | Phase 0 works cleanly; flagged for user before Phase 1 (`better-sqlite3` prebuilt binaries on Windows target LTS).            |
| **Git Repository**                          | Conventional commits in project repo     | `w:\ai-knowlage` is not yet a git repository.                                                                                                                                           | Deferred `git init` to user decision.                                                                                         |

---

## 3. Automated SDK Client Verification Results

All automated checks ran against the real Phase 0 dummy servers:

| Check                                                                                                         | Command                            | Result                              |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------- |
| Build all workspaces                                                                                          | `pnpm build`                       | PASS (7/7 workspace packages built) |
| Strict TypeScript check                                                                                       | `pnpm typecheck`                   | PASS (0 errors)                     |
| ESLint (`strictTypeChecked`)                                                                                  | `pnpm lint`                        | PASS (0 errors, 0 warnings)         |
| Shared Zod schemas unit tests                                                                                 | `pnpm test` (`packages/shared`)    | PASS (4/4 tests)                    |
| Streamable HTTP MCP + Security (`127.0.0.1`, `Origin` 403, `tools/list` order, `route_context`, `save_brief`) | `pnpm test` (`packages/daemon`)    | PASS (3/3 tests)                    |
| Stdio MCP (`StdioClientTransport`, `tools/list` order, `route_context`, `save_brief`)                         | `pnpm test` (`packages/mcp-stdio`) | PASS (1/1 test)                     |

---

## 4. Pending Live Client Verification (Requires User Action)

Per brief Rule 0.7, the agent did not modify config files outside the project directory (`~/.gemini/config/mcp_config.json` or `%APPDATA%\Claude\claude_desktop_config.json`). Complete these two live checks to close Phase 0 DoD:

### A. Antigravity (Streamable HTTP)

1. Start the daemon in a terminal:
   ```powershell
   pnpm --filter @ai-knowledge/daemon dev
   ```
2. Add to `%USERPROFILE%\.gemini\config\mcp_config.json`:
   ```json
   {
     "mcpServers": {
       "ai-knowledge": {
         "url": "http://127.0.0.1:4317/mcp"
       }
     }
   }
   ```
3. Reload MCP servers in Antigravity (**Additional Options (...) > MCP Servers**) and verify `route_context` and `save_brief` appear in exact order and respond.

### B. Claude Desktop (Stdio)

1. Ensure build is up to date (`pnpm build`).
2. Add to `%APPDATA%\Claude\claude_desktop_config.json`:
   ```json
   {
     "mcpServers": {
       "ai-knowledge": {
         "command": "node",
         "args": ["W:/ai-knowlage/packages/mcp-stdio/dist/index.js"]
       }
     }
   }
   ```
3. Restart Claude Desktop and ask it to call `save_brief` for project `sample-repo`.

---

## 5. 10-Prompt Tool-Calling Consistency Log (Template for Live Test)

Record whether Antigravity invokes `route_context` before reading files across 10 representative prompts:

| #   | Prompt Type        | Sample Prompt                                          | Called `route_context` First? (Y/N) | Notes |
| --- | ------------------ | ------------------------------------------------------ | ----------------------------------- | ----- |
| 1   | Bug (with path)    | "Fix rounding in `src/lib/currency.ts`"                | _Pending_                           |       |
| 2   | Bug (stack trace)  | "TypeError in `calculateCheckout` line 18"             | _Pending_                           |       |
| 3   | Feature (vague)    | "Add voucher code support to checkout"                 | _Pending_                           |       |
| 4   | PHP bug            | "Tax calculation in `OrderService.php` rounds wrong"   | _Pending_                           |       |
| 5   | Question (general) | "How does our discount rounding convention work?"      | _Pending_                           |       |
| 6   | Cross-module       | "Unify currency formatting between TS and PHP"         | _Pending_                           |       |
| 7   | Refactor           | "Extract discount rules into a separate module"        | _Pending_                           |       |
| 8   | Review             | "Review `checkout.ts` for edge cases"                  | _Pending_                           |       |
| 9   | Freshness/Web      | "Check latest Zod v4 breaking changes for our schemas" | _Pending_                           |       |
| 10  | Repo-wide audit    | "Audit the whole repo for error handling patterns"     | _Pending_                           |       |

---

## 6. Manual Baseline Without AI Knowledge (5 Typical Tasks — Template)

Record 5 typical tasks performed without AI Knowledge (brief Section 15) for Phase 6 comparison:

| #   | Task Description | Files Opened | Approx. Agent Steps | Approx. Tokens / Time | Notes |
| --- | ---------------- | ------------ | ------------------- | --------------------- | ----- |
| 1   | _TBD by user_    |              |                     |                       |       |
| 2   | _TBD by user_    |              |                     |                       |       |
| 3   | _TBD by user_    |              |                     |                       |       |
| 4   | _TBD by user_    |              |                     |                       |       |
| 5   | _TBD by user_    |              |                     |                       |       |
