# AI Knowledge

Local-first **context brain** for AI coding agents: indexes repositories, manages a Markdown knowledge vault, routes minimal deterministic context (zero LLM tokens on the default path), and bridges **Claude Desktop** (planner) with **Antigravity** (executor) over MCP.

## Core Principles

1. **Markdown is the source of truth** (`~/ai-knowledge-vault/`). SQLite (`~/.ai-knowledge/index.db`) is a rebuildable cache (`aik reindex`).
2. **Deterministic Context Router** — zero LLM tokens on the default path; every decision includes a clear `reason`.
3. **Fail-open** — if the daemon is offline or optional extensions (`sqlite-vec`, Ollama) are unavailable, agents continue working cleanly.
4. **Human-in-the-loop** — MCP tools never overwrite canonical docs; briefs, lessons (`/wrap`), and web cache entries go to the Inbox for review.
5. **Local-only security** — bound strictly to `127.0.0.1`, `Origin` validation (`403`), Bearer token (`~/.ai-knowledge/token`, mode `0600`) for write endpoints, `realpath` containment against path traversal, secret deny-list, and `[UNTRUSTED WEB CONTENT]` tagging.

---

## Quickstart

### Requirements

- Node.js `>= 22.5` (built-in `node:sqlite` with FTS5, zero native C++ build tools required)
- `pnpm >= 10`

### Install & Build

```bash
pnpm install
pnpm build
pnpm --filter @ai-knowledge/mcp-stdio build:mcpb
```

### Initialize & Index a Project

```bash
node packages/cli/dist/index.js init
node packages/cli/dist/index.js project add /path/to/your-repo --name my-app
node packages/cli/dist/index.js index --project my-app
node packages/cli/dist/index.js index-vault
node packages/cli/dist/index.js generate my-app --dry-run
node packages/cli/dist/index.js generate my-app
```

### Start the Local Daemon & UI

```bash
node packages/cli/dist/index.js serve
```

- **Local UI**: `http://127.0.0.1:4317`
- **MCP Streamable HTTP**: `http://127.0.0.1:4317/mcp`
- **Health**: `http://127.0.0.1:4317/health`

---

## Connecting Clients

### Antigravity (Streamable HTTP)

Add to `~/.gemini/config/mcp_config.json` (`%USERPROFILE%\.gemini\config\mcp_config.json` on Windows):

```json
{
  "mcpServers": {
    "ai-knowledge": {
      "url": "http://127.0.0.1:4317/mcp"
    }
  }
}
```

Generated project adapters include `AGENTS.md` (managed block) and `.agents/skills/{ai-knowledge-router,ctx,wrap}/SKILL.md`.

### Claude Desktop (`.mcpb` or Stdio)

- **Option 1 (`.mcpb` Desktop Extension)**: Install `packages/mcp-stdio/dist/ai-knowledge.mcpb` via Claude Desktop → Settings → Desktop app → Advanced → Install Extension.
- **Option 2 (Manual `claude_desktop_config.json`)**: Point `"command": "node"` and `"args": ["<repo>/packages/mcp-stdio/dist/index.js"]`.

---

## CLI Commands (`aik`)

| Command                                            | Description                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| `aik init [--vault <dir>]`                         | Initialize `~/.ai-knowledge/` state, bearer token, DB, and vault folders |
| `aik project add <path> [--name <name>]`           | Register a local project repository                                      |
| `aik project list`                                 | List registered projects and last indexed timestamps                     |
| `aik index [--project <name>] [--watch]`           | Incremental hash-based code indexing (optional watcher)                  |
| `aik index-vault [--vault <dir>]`                  | Validate frontmatter and index Markdown knowledge vault                  |
| `aik reindex [--project <name>]`                   | Wipe and rebuild code index from scratch                                 |
| `aik repo-map --project <name> [--max-tokens <n>]` | Print centrality-ranked repo map                                         |
| `aik route "<task>" --project <name>`              | Simulate deterministic context routing plan (JSON)                       |
| `aik generate <project> [--dry-run]`               | Generate/update `AGENTS.md` and Antigravity skills with diff preview     |
| `aik eval [--project <name>] [--tasks-dir <dir>]`  | Run router benchmark tasks and print accuracy/latency                    |
| `aik deps --project <name>`                        | Audit lockfile dependencies against `deps/<pkg>@<ver>.md`                |
| `aik digest`                                       | Run weekly digest (stale docs, size guards, drift, escalations)          |
| `aik doctor`                                       | Check daemon, DB/`sqlite-vec`, vault, and project adapter health         |
| `aik serve [--port <n>]`                           | Start localhost daemon (HTTP API + MCP + UI)                             |

---

## Development & Verification

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```
