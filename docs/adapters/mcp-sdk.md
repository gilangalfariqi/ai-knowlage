# MCP Specification & TypeScript SDK Reference

> Verified on 2026-12-19 via npm registry (`npm view`) and official Model Context Protocol documentation.

## 1. Verified Versions

| Package / Spec                 | Latest Verified Version                                                            | Role / Status                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **MCP Specification**          | `2026-07-28` (stateless Streamable HTTP); prior stable `2025-11-25` & `2025-03-26` | Streamable HTTP is the standard HTTP transport. Legacy HTTP+SSE (`2024-11-05`) is deprecated and unsupported by Antigravity.    |
| `@modelcontextprotocol/server` | `2.6.0`                                                                            | **Chosen for AI Knowledge** — official MCP TypeScript SDK v2 stable server package.                                             |
| `@modelcontextprotocol/client` | `2.6.0`                                                                            | **Chosen for tests** — official MCP TypeScript SDK v2 client package (`StreamableHTTPClientTransport`, `StdioClientTransport`). |
| `@modelcontextprotocol/sdk`    | `1.29.0`                                                                           | Legacy v1 monolithic maintenance line (targets `2025-11-25`). Kept as documented fallback if any client requires v1 behavior.   |

---

## 2. Transport Architecture Used

### Streamable HTTP (`packages/daemon`)

- Uses `WebStandardStreamableHTTPServerTransport` from `@modelcontextprotocol/server` directly inside Hono (`app.all('/mcp', ...)`).
- Runs in **stateless mode** (`sessionIdGenerator: undefined`), matching brief Section 8 ("protokol MCP stateless, jangan bergantung pada session") and MCP `2026-07-28`.
- Bound strictly to `127.0.0.1` (default port `4317`).
- Enforces `Origin` header validation (returns `403 Forbidden` for non-localhost origins).

### Stdio (`packages/mcp-stdio`)

- Uses `StdioServerTransport` from `@modelcontextprotocol/server` (or `@modelcontextprotocol/server/stdio`).
- Communicates over JSON-RPC on `stdin`/`stdout`. All diagnostic logs MUST go to `stderr`, never `stdout`, to avoid corrupting the JSON-RPC stream.

---

## 3. Deterministic `tools/list` Requirement

Per brief Section 4, the order of tools returned by `tools/list` MUST be deterministic to preserve prompt caching in MCP clients.

- Tools are registered from a single ordered registry (`TOOL_NAMES` / ordered registration function) shared by both HTTP and stdio servers.
- Phase 0 tool order:
  1. `route_context`
  2. `save_brief`
- Both `packages/daemon` and `packages/mcp-stdio` integration tests assert exact tool ordering.
