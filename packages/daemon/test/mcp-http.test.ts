import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { indexProject, indexVault, openDatabase, registerProject } from '@ai-knowledge/core';
import {
  ContextPlanSchema,
  MCP_TOOL_ORDER,
  ProposeEntryOutputSchema,
  SaveBriefOutputSchema,
} from '@ai-knowledge/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDaemonServer } from '../src/server.js';
import type { RunningDaemon } from '../src/server.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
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

describe('@ai-knowledge/daemon MCP Streamable HTTP (Phase 2)', () => {
  let tempVault: string;
  let dbHandle: ReturnType<typeof openDatabase>;
  let daemon: RunningDaemon;

  beforeAll(async () => {
    tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-daemon-vault-'));
    fs.mkdirSync(path.join(tempVault, 'conventions'), { recursive: true });
    fs.writeFileSync(
      path.join(tempVault, 'conventions', 'checkout.md'),
      [
        '---',
        'title: Checkout Rules',
        'type: convention',
        'tags: [checkout, money]',
        'read_when: When modifying checkout or discounts',
        'status: active',
        '---',
        '## Discounts',
        'Discounts must stay between 0 and 100 percent.',
      ].join('\n'),
      'utf8',
    );

    dbHandle = openDatabase(':memory:');
    const proj = registerProject(dbHandle.db, 'sample-repo', FIXTURE_REPO);
    await indexProject(dbHandle.db, proj);
    indexVault(dbHandle.db, tempVault);
    dbHandle.db
      .prepare(
        "INSERT INTO briefs (id, project, title, body_md, acceptance_json, status) VALUES ('br_phase2', 'sample-repo', 'WhatsApp Receipt', 'Send receipt', '[\"Includes total\"]', 'active')",
      )
      .run();

    daemon = await startDaemonServer({ port: 0, db: dbHandle.db, vaultDir: tempVault });
  });

  afterAll(async () => {
    await daemon.close();
    dbHandle.close();
    fs.rmSync(tempVault, { recursive: true, force: true });
  });

  it('responds on /health bound to 127.0.0.1', async () => {
    expect(daemon.host).toBe('127.0.0.1');
    const res = await fetch(`${daemon.url}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string; phase: number };
    expect(body.status).toBe('ok');
    expect(body.phase).toBe(4);
  });

  it('rejects untrusted Origin headers with 403', async () => {
    const res = await fetch(`${daemon.url}/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(res.status).toBe(403);
  });

  it('serves deterministic MCP_TOOL_ORDER and executes all Phase 2 tools with mcp_calls logging', async () => {
    const client = new Client({
      name: 'phase2-http-test-client',
      version: '0.1.0',
    });
    const transport = new StreamableHTTPClientTransport(new URL(`${daemon.url}/mcp`));

    await client.connect(transport);
    try {
      const listResult = await client.listTools();
      expect(listResult.tools.map((t) => t.name)).toEqual([...MCP_TOOL_ORDER]);

      const routeRes = await client.callTool({
        name: 'route_context',
        arguments: {
          task: 'Fix discount calculation',
          project: 'sample-repo',
          hints: { files: ['src/features/checkout/checkout.ts'] },
        },
      });
      const plan = ContextPlanSchema.parse(JSON.parse(getFirstTextBlock(routeRes.content)));
      expect(plan.level).toBe('L1');

      const escalatedRes = await client.callTool({
        name: 'escalate_context',
        arguments: {
          plan_id: plan.plan_id,
          reason: 'need broader module context',
        },
      });
      const escalatedPlan = ContextPlanSchema.parse(
        JSON.parse(getFirstTextBlock(escalatedRes.content)),
      );
      expect(escalatedPlan.level).toBe('L2');

      const rangeRes = await client.callTool({
        name: 'read_range',
        arguments: {
          project: 'sample-repo',
          path: 'src/lib/currency.ts',
          symbol: 'formatIdr',
          plan_id: plan.plan_id,
        },
      });
      const rangePayload = JSON.parse(getFirstTextBlock(rangeRes.content)) as { content: string };
      expect(rangePayload.content).toContain('formatIdr');

      const mapRes = await client.callTool({
        name: 'repo_map',
        arguments: { project: 'sample-repo', max_tokens: 1500, plan_id: plan.plan_id },
      });
      const mapPayload = JSON.parse(getFirstTextBlock(mapRes.content)) as { map: string };
      expect(mapPayload.map).toContain('calculateCheckout');

      const codeRes = await client.callTool({
        name: 'search_code',
        arguments: { project: 'sample-repo', query: 'applyPercentDiscount', limit: 5 },
      });
      const codePayload = JSON.parse(getFirstTextBlock(codeRes.content)) as {
        hits: Array<{ path: string }>;
      };
      expect(codePayload.hits[0]?.path).toBe('src/lib/currency.ts');

      const knowRes = await client.callTool({
        name: 'search_knowledge',
        arguments: { query: 'Discounts', filters: { type: 'convention' } },
      });
      const knowPayload = JSON.parse(getFirstTextBlock(knowRes.content)) as {
        hits: Array<{ path: string }>;
      };
      expect(knowPayload.hits[0]?.path).toBe('conventions/checkout.md');

      const docRes = await client.callTool({
        name: 'get_doc',
        arguments: { id_or_path: 'conventions/checkout.md', section: 'Discounts' },
      });
      const docPayload = JSON.parse(getFirstTextBlock(docRes.content)) as { content: string };
      expect(docPayload.content).toContain('0 and 100 percent');

      const listBriefsRes = await client.callTool({
        name: 'list_briefs',
        arguments: { project: 'sample-repo' },
      });
      const briefsPayload = JSON.parse(getFirstTextBlock(listBriefsRes.content)) as {
        briefs: Array<{ id: string }>;
      };
      expect(briefsPayload.briefs[0]?.id).toBe('br_phase2');

      const getBriefRes = await client.callTool({
        name: 'get_brief',
        arguments: { id: 'br_phase2' },
      });
      const briefPayload = JSON.parse(getFirstTextBlock(getBriefRes.content)) as { title: string };
      expect(briefPayload.title).toBe('WhatsApp Receipt');

      const saveBriefRes = await client.callTool({
        name: 'save_brief',
        arguments: {
          project: 'sample-repo',
          title: 'Tax rate configuration',
          body_md: 'Make PHP tax rate configurable.',
          acceptance: ['Default remains 11%'],
        },
      });
      const saved = SaveBriefOutputSchema.parse(
        JSON.parse(getFirstTextBlock(saveBriefRes.content)),
      );
      expect(saved.stored).toBe(true);

      const proposeRes = await client.callTool({
        name: 'propose_entry',
        arguments: {
          type: 'note',
          title: 'Checkout note',
          body_md: 'Keep discount logic pure.',
          tags: ['checkout'],
          sources: ['src/features/checkout/checkout.ts'],
        },
      });
      const proposed = ProposeEntryOutputSchema.parse(
        JSON.parse(getFirstTextBlock(proposeRes.content)),
      );
      expect(proposed.stored).toBe(true);

      const webPutRes = await client.callTool({
        name: 'web_cache_put',
        arguments: {
          url: 'https://zod.dev/v4-notes',
          title: 'Zod v4 Release Notes',
          summary: 'Standard Schema support built in.',
          source: 'agent-web',
        },
      });
      expect(getFirstTextBlock(webPutRes.content)).toContain('[UNTRUSTED WEB CONTENT]');

      const webGetRes = await client.callTool({
        name: 'web_cache_get',
        arguments: { query: 'Zod v4' },
      });
      expect(getFirstTextBlock(webGetRes.content)).toContain('[UNTRUSTED WEB CONTENT]');

      const callCount = dbHandle.db.prepare('SELECT COUNT(*) AS cnt FROM mcp_calls').get() as {
        cnt: number;
      };
      expect(callCount.cnt).toBe(13);
    } finally {
      await client.close();
    }
  });
});
