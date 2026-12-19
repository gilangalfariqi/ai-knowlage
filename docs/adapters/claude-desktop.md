# Claude Desktop Adapter & `.mcpb` Reference

> Verified on 2026-12-19 against official Anthropic / Model Context Protocol documentation (`modelcontextprotocol/mcpb` and Claude Desktop docs).

## 1. Manual Configuration (`claude_desktop_config.json`)

For Phase 0 spike and local development before packaging `.mcpb`:

- **Windows path**: `%APPDATA%\Claude\claude_desktop_config.json`
  (e.g., `C:\Users\<username>\AppData\Roaming\Claude\claude_desktop_config.json`)
- **Quick access in UI**: Claude Desktop → Settings → **Developer** → **Edit Config**.

### Stdio Server Config Snippet (Phase 0 Spike)

```json
{
  "mcpServers": {
    "ai-knowledge": {
      "command": "node",
      "args": ["W:/ai-knowlage/packages/mcp-stdio/dist/index.js"],
      "env": {
        "AIK_DAEMON_URL": "http://127.0.0.1:4317"
      }
    }
  }
}
```

_(Note: Build `packages/mcp-stdio` with `pnpm build` before pointing Claude Desktop to `dist/index.js`, or invoke via `tsx` during local debugging.)_

---

## 2. `.mcpb` Bundle Specification (Desktop Extensions)

**MCPB** (Model Context Protocol Bundle, formerly DXT) is a standard ZIP archive with `.mcpb` extension containing a local MCP server, vendored dependencies, optional icon, and a required `manifest.json`.

- Official specification & JSON schema: `https://github.com/modelcontextprotocol/mcpb`
- Official CLI toolchain: `@anthropic-ai/mcpb` (`mcpb init`, `mcpb validate manifest.json`, `mcpb pack . ai-knowledge.mcpb`)

### Archive Layout

```text
ai-knowledge.mcpb (ZIP archive)
├── manifest.json       # Required
├── server/
│   └── index.js        # Bundled stdio entrypoint
├── node_modules/       # Vendored runtime dependencies (if not single-file bundled)
└── icon.png            # Optional (512x512px recommended)
```

### Target `manifest.json` Draft (`manifest_version: "0.4"`)

```json
{
  "$schema": "https://raw.githubusercontent.com/modelcontextprotocol/mcpb/main/schemas/mcpb-manifest-latest.schema.json",
  "manifest_version": "0.4",
  "name": "ai-knowledge",
  "display_name": "AI Knowledge",
  "version": "0.1.0",
  "description": "Local context brain for AI coding agents — read project context and save briefs to Inbox.",
  "author": {
    "name": "AI Knowledge"
  },
  "server": {
    "type": "node",
    "entry_point": "server/index.js",
    "mcp_config": {
      "command": "node",
      "args": ["${__dirname}/server/index.js"],
      "env": {
        "AIK_DAEMON_URL": "${user_config.daemon_url}"
      }
    }
  },
  "tools": [
    {
      "name": "route_context",
      "description": "Call this FIRST for any coding task in a registered project, before reading or searching multiple files."
    },
    {
      "name": "save_brief",
      "description": "Save a planning brief or specification into the AI Knowledge Inbox for human review."
    }
  ],
  "user_config": {
    "daemon_url": {
      "type": "string",
      "title": "AI Knowledge Daemon URL",
      "description": "Localhost URL of the running AI Knowledge daemon",
      "default": "http://127.0.0.1:4317",
      "required": false
    }
  },
  "compatibility": {
    "claude_desktop": ">=0.10.0",
    "platforms": ["win32", "darwin", "linux"],
    "runtimes": {
      "node": ">=20.0.0"
    }
  }
}
```

### Supported Template Variables

- `${__dirname}` — Absolute path where Claude Desktop unpacks the extension.
- `${user_config.<key>}` — Value entered by the user during extension install.
- `${HOME}` — User home directory.

### Installing `.mcpb` in Claude Desktop (Windows)

1. Open **Claude Desktop**.
2. Go to **Settings** → **Desktop app** (or **Extensions / Manage**).
3. Open **Advanced settings** → **Install Extension...** and select the `.mcpb` file.
4. _(Phase 2 deliverable)_: Full `.mcpb` packaging and validation via `@anthropic-ai/mcpb` will be implemented in Phase 2 per brief Section 16.
