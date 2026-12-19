import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { indexProject, indexVault, openDatabase, registerProject } from '@ai-knowledge/core';
import { startDaemonServer } from '@ai-knowledge/daemon';
import type { RunningDaemon } from '@ai-knowledge/daemon';
import { MCP_TOOL_ORDER, SaveBriefOutputSchema } from '@ai-knowledge/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_ENTRY = path.resolve(CURRENT_DIR, '..', 'dist', 'index.js');
const MANIFEST_PATH = path.resolve(CURRENT_DIR, '..', 'mcpb', 'manifest.json');
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

function getFirstTextBlock(content: unknown): string {
  if (!Array.isArray(content) || content.length === 0) {
    throw new Error('Expected non-empty content array');
  }
  const first = content[0] as { type?: unknown; text?: unknown };
  if (first.type !== 'text' || typeof first.text !== 'string') {
    throw new Error('Expected first content block to be text');
  }
  return first.text;
}

describe('@ai-knowledge/mcp-stdio shim & .mcpb manifest', () => {
  let tempVault: string;
  let dbHandle: ReturnType<typeof openDatabase>;
  let daemon: RunningDaemon;

  beforeAll(async () => {
    tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-stdio-vault-'));
    fs.mkdirSync(path.join(tempVault, 'conventions'), { recursive: true });
    fs.writeFileSync(
      path.join(tempVault, 'conventions', 'pricing.md'),
      [
        '---',
        'title: Pricing Rules',
        'type: convention',
        'tags: [pricing]',
        'read_when: When working on prices',
        'status: active',
        '---',
        '## Tax',
        'Default Indonesian VAT is 11 percent.',
      ].join('\n'),
      'utf8',
    );

    dbHandle = openDatabase(':memory:');
    const proj = registerProject(dbHandle.db, 'sample-repo', FIXTURE_REPO);
    await indexProject(dbHandle.db, proj);
    indexVault(dbHandle.db, tempVault);
    daemon = await startDaemonServer({ port: 0, db: dbHandle.db, vaultDir: tempVault });
  });

  afterAll(async () => {
    await daemon.close();
    dbHandle.close();
    fs.rmSync(tempVault, { recursive: true, force: true });
  });

  it('forwards search_knowledge, get_doc, repo_map, and save_brief over stdio to daemon with deterministic tool order', async () => {
    const client = new Client({
      name: 'claude-desktop-sim',
      version: '0.1.0',
    });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [DIST_ENTRY],
      env: {
        AIK_DAEMON_URL: daemon.url,
      },
    });

    await client.connect(transport);
    try {
      const listResult = await client.listTools();
      expect(listResult.tools.map((t) => t.name)).toEqual([...MCP_TOOL_ORDER]);

      const knowRes = await client.callTool({
        name: 'search_knowledge',
        arguments: { query: 'Indonesian VAT' },
      });
      const knowPayload = JSON.parse(getFirstTextBlock(knowRes.content)) as {
        hits: Array<{ path: string }>;
      };
      expect(knowPayload.hits[0]?.path).toBe('conventions/pricing.md');

      const docRes = await client.callTool({
        name: 'get_doc',
        arguments: { id_or_path: 'conventions/pricing.md', section: 'Tax' },
      });
      const docPayload = JSON.parse(getFirstTextBlock(docRes.content)) as { content: string };
      expect(docPayload.content).toContain('11 percent');

      const mapRes = await client.callTool({
        name: 'repo_map',
        arguments: { project: 'sample-repo', max_tokens: 1000 },
      });
      const mapPayload = JSON.parse(getFirstTextBlock(mapRes.content)) as { map: string };
      expect(mapPayload.map).toContain('OrderService');

      const briefRes = await client.callTool({
        name: 'save_brief',
        arguments: {
          project: 'sample-repo',
          title: 'Claude Desktop Plan',
          body_md: 'Plan created from Claude Desktop.',
          acceptance: ['Reviewed in Inbox'],
        },
      });
      const brief = SaveBriefOutputSchema.parse(JSON.parse(getFirstTextBlock(briefRes.content)));
      expect(brief.stored).toBe(true);
    } finally {
      await client.close();
    }
  });

  it('fails open with an informative error when daemon is offline', async () => {
    const client = new Client({
      name: 'claude-desktop-offline-sim',
      version: '0.1.0',
    });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [DIST_ENTRY],
      env: {
        AIK_DAEMON_URL: 'http://127.0.0.1:1',
      },
    });

    await client.connect(transport);
    try {
      const res = await client.callTool({
        name: 'search_knowledge',
        arguments: { query: 'anything' },
      });
      expect(res.isError).toBe(true);
      expect(getFirstTextBlock(res.content)).toContain('fail-open');
    } finally {
      await client.close();
    }
  });

  it('ships a valid .mcpb manifest v0.4 matching deterministic MCP_TOOL_ORDER', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {
      manifest_version: string;
      name: string;
      server: { type: string; entry_point: string };
      tools: Array<{ name: string }>;
    };
    expect(manifest.manifest_version).toBe('0.4');
    expect(manifest.name).toBe('ai-knowledge');
    expect(manifest.server.type).toBe('node');
    expect(manifest.server.entry_point).toBe('server/index.js');
    expect(manifest.tools.map((t) => t.name)).toEqual([...MCP_TOOL_ORDER]);
  });
});
