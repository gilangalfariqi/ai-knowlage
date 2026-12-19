# Antigravity Adapter Reference

> Verified on 2026-12-19 against Antigravity's installed built-in documentation (`agy-customizations` and `migrate-workflows` skills).

## 1. File Locations & Discovery

Antigravity discovers customizations in two scopes:

| Type                       | Workspace Path (Project-Specific)                                                                                             | Global Path (Machine-Local)                                                                    | Notes                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rules**                  | `AGENTS.md` or `GEMINI.md` (at repo root or any ancestor directory from CWD); also `.agents/rules/*.md`, `.agents/rules.json` | `~/.gemini/config/`                                                                            | Standalone `AGENTS.md` / `GEMINI.md` are always active for their directory scope. Frontmatter is optional.                                            |
| **Skills**                 | `.agents/skills/<name>/SKILL.md` (also `.agent/`, `_agents/`, `_agent/`)                                                      | `~/.gemini/config/skills/<name>/SKILL.md`                                                      | **Replaces legacy workflows.** Provides both `/<name>` slash command invocation and automatic semantic discovery.                                     |
| **Workflows (Deprecated)** | `.agents/workflows/*.md` (deprecated)                                                                                         | `~/.gemini/config/workflows/*.md` / `global_workflows/*.md` (deprecated)                       | **Deviation from brief**: Antigravity deprecated standalone workflows in favor of Skills (`SKILL.md`). Generate `/ctx` and `/wrap` as Skills instead. |
| **MCP Config**             | Plugin-scoped: `plugins/<plugin_name>/mcp_config.json`                                                                        | `~/.gemini/config/mcp_config.json` (`%USERPROFILE%\.gemini\config\mcp_config.json` on Windows) | Global config applies to all sessions.                                                                                                                |

### Loading Precedence (Highest to Lowest)

1. Workspace Project (hierarchical walk from CWD up to repo root)
2. Declared Workspace Configurations (`skills.json` / `plugins.json`)
3. Global Discovery (`~/.gemini/config/`)
4. Built-in Customizations
5. Global Declared Configurations

---

## 2. Rules (`AGENTS.md`) Constraints

- **Per-file size limit**: `24,000` bytes (24 KB), truncated on line boundaries if exceeded.
- **Aggregate rules budget**: `20,000` tokens across always-on and global rules (`defaultRulesBudget`). Over-budget rules are demoted to file path pointers.
- **Deduplication**: Rules are deduplicated by resolved file path per conversation turn.
- **Implication for AI Knowledge**: Keeping generated `AGENTS.md` under ~150 lines (per brief Section 10) comfortably stays well within the 24 KB limit and preserves the rules budget.

---

## 3. Skills (`SKILL.md`) Format (including `/ctx` and `/wrap`)

Directory structure:

```text
.agents/skills/<skill-name>/
├── SKILL.md          # Required: YAML frontmatter + instructions
├── scripts/          # Optional
└── references/       # Optional
```

Required YAML frontmatter:

```markdown
---
name: ai-knowledge-router
description: >-
  Use at the start of ANY coding task (bug fix, feature, refactor, review)
  in a registered project, before reading or searching files.
---
```

- Skills are loaded via **progressive disclosure**: only `name` and `description` are injected by default; full body loads when triggered by the model or invoked via `/<name>` slash command.
- Because legacy workflows are deprecated, `/ctx` and `/wrap` will be generated as `.agents/skills/ctx/SKILL.md` and `.agents/skills/wrap/SKILL.md` so users can invoke them directly as `/ctx` and `/wrap`.

---

## 4. MCP Configuration (`mcp_config.json`)

Antigravity supports **Stdio** and **Streamable HTTP** transports. Legacy HTTP+SSE (MCP spec `2024-11-05`) is **not supported**.

### Streamable HTTP Example (Recommended for AI Knowledge Daemon)

File: `~/.gemini/config/mcp_config.json` (`%USERPROFILE%\.gemini\config\mcp_config.json` on Windows)

```json
{
  "mcpServers": {
    "ai-knowledge": {
      "url": "http://127.0.0.1:4317/mcp"
    }
  }
}
```

- Primary key: `"url"` (preferred in current docs; legacy `"serverUrl"` is still accepted).
- Inspect active MCP servers and discovered tools in Antigravity UI via **Additional Options (...) > MCP Servers**.

---

## 5. Configurable Path Strategy

Per brief Section 10, all Antigravity generator paths MUST remain configurable under `adapters.antigravity.paths` in `~/.ai-knowledge/config.json`:

```json
{
  "adapters": {
    "antigravity": {
      "paths": {
        "rules": "AGENTS.md",
        "skillsDir": ".agents/skills",
        "mcpConfig": "~/.gemini/config/mcp_config.json"
      }
    }
  }
}
```
