# AI Knowledge

> **Local-first Context Brain & Team Knowledge Hub for AI Coding Agents**
> Cut agent token usage by ~65–80% with deterministic L0–L4 context routing, hybrid code & knowledge search, human-in-the-loop Inbox governance, and native MCP integration for **Antigravity** and **Claude Desktop**.

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933.svg)](https://nodejs.org/)
[![MCP Spec](https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20Stdio-111827.svg)](https://modelcontextprotocol.io/)

---

## Why AI Knowledge?

AI coding agents burn tokens and lose consistency when they repeatedly grep entire repositories or rely on stale wikis. **AI Knowledge** runs 100% locally on your machine with **zero API keys required**:

- **Deterministic Context Router (0 LLM tokens on default path)** — Classifies tasks into **L0–L4** using verified file paths, AST symbols, stack traces, import graphs, and Zod-validated `policy.yaml` rules. Every routing decision explains **why**.
- **Tree-sitter Code Indexer & Repo Map** — Incremental SHA-256 indexing for **TypeScript, TSX, JavaScript, PHP, and Dart** (plus Markdown/line fallback) with centrality-ranked repo maps and scoped `read_range` reads.
- **Git-Backed Markdown Knowledge Vault + Team Mode** — Markdown is the single source of truth; SQLite (`node:sqlite` + FTS5 + optional `sqlite-vec`) is a rebuildable cache. Supports evidence lifecycle (`proposed → verified → approved → deprecated`), CI validation (`aik validate`), and safe Git PR workflows (`aik sync`, `aik publish`).
- **Two-Tool Bridge: Claude Desktop ↔ Antigravity** — Plan & brainstorm in **Claude Desktop** (`.mcpb` one-click bundle) → save briefs to Inbox → review/approve in the **Localhost Studio UI** → execute in **Antigravity** via `/ctx` and capture lessons via `/wrap`.
- **18 Curated Engineering Agent Skills** — Covers deterministic context routing (`ai-knowledge-router`, `ctx`, `wrap`), security (`security-hardening`, `cloudflare-edge-security`), code review & architecture (`pr-code-review`, `adr-writer`, `incident-postmortem`, `migration-planner`, `api-contract-sync`, `ponytail`), UI/UX & backend craft (`anti-slop-frontend`, `ux-accessibility-craft`, `anti-slop-backend`, `backend-resilience-patterns`), and quality (`systematic-debugging`, `tdd-verification`, `perf-profiler`).

---

## Architecture

```text
+-----------------------+        MCP (stdio / .mcpb)        +-----------------------------+
|   Claude Desktop      | --------------------------------> |  packages/mcp-stdio (Shim)  |
|   (Planner / PRD)     |                                   +--------------+--------------+
+-----------------------+                                                  |
                                                                           v Streamable HTTP
+-----------------------+        MCP (Streamable HTTP)      +--------------+--------------+
|   Antigravity IDE     | --------------------------------> |   packages/daemon (Hono)    |
|   (Executor / Coder)  |                                   |   http://127.0.0.1:4317     |
+-----------------------+                                   |   • /mcp (13 stable tools)  |
                                                            |   • /api (Bearer auth)      |
+-----------------------+        Browser (localhost)        |   • / (React 19 Studio UI)  |
|   Developer / Team    | --------------------------------> +--------------+--------------+
+-----------------------+                                                  |
                                                                           v
                                                            +--------------+--------------+
                                                            |   packages/core             |
                                                            |   • node:sqlite + FTS5      |
                                                            |   • sqlite-vec (optional)   |
                                                            |   • web-tree-sitter (WASM)  |
                                                            |   • Context Router + Cache  |
                                                            |   • Vault Validator & Git   |
                                                            +-----------------------------+
```

---

## Verified Benchmarks

Measured on Windows (`win32`, Node `v25.2.1`, `embedding.provider = "none"`):

| Metric                                        | Measured Result                 | Target     |
| --------------------------------------------- | ------------------------------- | ---------- |
| **Router Eval Accuracy** (20 TS + PHP tasks)  | **100% (20/20)**                | ≥ 85%      |
| **Web Decision Accuracy**                     | **100% (20/20)**                | —          |
| **Router p95 Latency**                        | **16.03 ms** (< 1 ms cached)    | < 150 ms   |
| **Full Index (5,000 TS files, no embedding)** | **8.81 s**                      | < 60 s     |
| **Single-File Incremental Reindex**           | **206.88 ms**                   | < 2,000 ms |
| **Estimated Token Savings (L0–L2 tasks)**     | **~65%–80% (estimate)**         | —          |
| **Automated Test Suite**                      | **17 files / 55 tests passing** | 100% green |

---

## Quickstart

### Prerequisites

- **Node.js `>= 22.5`** (uses built-in `node:sqlite` + FTS5 — **zero native C++ / `node-gyp` compilation required**)
- **`pnpm >= 10`**

### 1. Clone, Install & Build

```bash
git clone <your-repo-url>
cd ai-knowledge
pnpm install
pnpm build
pnpm --filter @ai-knowledge/mcp-stdio build:mcpb
```

### 2. Initialize, Register & Index a Project

```bash
node packages/cli/dist/index.js init
node packages/cli/dist/index.js project add /path/to/your-repo --name my-app
node packages/cli/dist/index.js index --project my-app
node packages/cli/dist/index.js index-vault
node packages/cli/dist/index.js generate my-app --dry-run
node packages/cli/dist/index.js generate my-app
```

### 3. Start the Local Daemon & Studio UI

```bash
node packages/cli/dist/index.js serve
```

- **Localhost Studio UI**: `http://127.0.0.1:4317` (Dashboard with Token & Cost Savings ROI, live `EN / ID` language toggle, `Ctrl+K` Command Palette with Vault search & quick actions, Projects, Knowledge CodeMirror editor, Router Playground, Policy editor, Handoff/Inbox, Sessions, Web Cache, Automation, Adapter Health)
- **MCP Streamable HTTP**: `http://127.0.0.1:4317/mcp`
- **Health Endpoint**: `http://127.0.0.1:4317/health`

---

## Client Integrations

### Antigravity IDE (Streamable HTTP)

Add `ai-knowledge` to `~/.gemini/config/mcp_config.json` (`%USERPROFILE%\.gemini\config\mcp_config.json` on Windows):

```json
{
  "mcpServers": {
    "ai-knowledge": {
      "url": "http://127.0.0.1:4317/mcp"
    }
  }
}
```

Running `aik generate <project>` installs a managed block in `AGENTS.md` (≤ 150 lines) and workspace skills in `.agents/skills/{ai-knowledge-router,ctx,wrap}/SKILL.md`.

### Claude Desktop (1-Click `.mcpb` or Manual Config)

- **1-Click `.mcpb` Extension**: Open Claude Desktop → Settings → Desktop app → Advanced → **Install Extension...** → select `packages/mcp-stdio/dist/ai-knowledge.mcpb`.
- **Manual `claude_desktop_config.json`**:
  ```json
  {
    "mcpServers": {
      "ai-knowledge": {
        "command": "node",
        "args": ["/absolute/path/to/packages/mcp-stdio/dist/index.js"],
        "env": { "AIK_DAEMON_URL": "http://127.0.0.1:4317" }
      }
    }
  }
  ```

### Non-MCP CLI Agents (Claude Code, Codex, OpenCode, Copilot CLI)

Every core command supports `--json` output for direct terminal usage:

```bash
aik route "Fix discount rounding" --project my-app
aik validate --vault ~/ai-knowledge-vault --json
aik status --json
```

---

## Optional Local Embeddings (Ollama)

By default, `embedding.provider` is `"none"` (zero network, zero API key, 100% eval accuracy). To add **3-signal semantic vector search** (BM25 + exact symbol + `sqlite-vec` KNN via RRF `k=60`):

1. Install [Ollama](https://ollama.com) and pull a lightweight local embedding model (~274 MB):
   ```bash
   ollama pull nomic-embed-text
   ```
2. Update `~/.ai-knowledge/config.json`:
   ```json
   "embedding": {
     "provider": "ollama",
     "model": "nomic-embed-text"
   }
   ```
3. Fail-open: if Ollama is stopped later, AI Knowledge automatically degrades to FTS5 + symbol search without errors.

---

## CLI Reference (`aik`)

| Command                                            | Description                                                                               |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `aik init [--vault <dir>]`                         | Initialize `~/.ai-knowledge/` state, `0600` bearer token, SQLite DB, and vault folders    |
| `aik project add <path> [--name <name>]`           | Register a local project repository                                                       |
| `aik project list`                                 | List registered projects and index freshness                                              |
| `aik index [--project <name>] [--watch]`           | Incremental hash-based code indexing (optional file watcher)                              |
| `aik index-vault [--vault <dir>]`                  | Validate frontmatter and index Markdown vault                                             |
| `aik reindex [--project <name>]`                   | Drop and rebuild code index from scratch                                                  |
| `aik repo-map --project <name> [--max-tokens <n>]` | Print centrality-ranked file & symbol map                                                 |
| `aik route "<task>" --project <name>`              | Run deterministic context router and print plan JSON                                      |
| `aik generate <project> [--dry-run]`               | Generate/update `AGENTS.md` and Antigravity skills with diff preview & `.bak` backup      |
| `aik eval [--project <name>] [--tasks-dir <dir>]`  | Run YAML router benchmark tasks and print accuracy/latency                                |
| `aik deps --project <name>`                        | Audit lockfiles (`pnpm`, `npm`, `composer`, `pubspec`) against `deps/<pkg>@<ver>.md`      |
| `aik validate [--vault <dir>] [--json]`            | CI gate: check frontmatter, `verified_by`, secrets, PII, broken links, and duplicates     |
| `aik sync [--vault <dir>] [--json]`                | Team mode: safe `git pull --ff-only` on clean vault + rebuild index                       |
| `aik publish --branch <name> [--dry-run] [--json]` | Team mode: validate vault, create feature branch (never commits to `main`), commit for PR |
| `aik status [--json]`                              | Hub summary: projects, vault docs, pending inbox, estimated tokens saved                  |
| `aik digest`                                       | Run weekly digest (stale docs > 90d, size guards, doc drift, escalations)                 |
| `aik doctor`                                       | Diagnose state dir, SQLite/`sqlite-vec`, daemon reachability, and adapter health          |
| `aik serve [--port <n>]`                           | Start localhost daemon (MCP Streamable HTTP + REST API + React UI)                        |

---

## Security & Privacy Model

- **Loopback-only**: Daemon binds strictly to `127.0.0.1`; non-localhost `Origin` headers are rejected with `403`.
- **Bearer Auth**: Mutating REST endpoints require `Authorization: Bearer <token>` stored at `~/.ai-knowledge/token` (mode `0600`, compared with `crypto.timingSafeEqual`).
- **Path Traversal Guard**: All file reads/writes pass `fs.realpathSync` containment checks inside registered roots.
- **Secret & PII Defense**: `.env*`, `*.pem`, `*.key`, `id_rsa*`, `credentials*`, `*secret*` are never indexed; chunks containing secrets are dropped and counted; `aik validate` blocks secrets and PII.
- **Untrusted Web Isolation**: Web cache entries are stored separately, tagged `[UNTRUSTED WEB CONTENT]`, and never auto-promoted to canonical docs.

---

## Packaging & Distribution

```bash
# Build Claude Desktop one-click extension (.mcpb)
pnpm --filter @ai-knowledge/mcp-stdio build:mcpb

# Build Agensi.io marketplace skill bundle (.zip with root SKILL.md, < 500 KB)
pnpm pack:agensi
```

---

## Development

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
```

## License

Licensed under the [MIT License](./LICENSE) — Copyright (c) 2026 Gilang Alfariqi.
