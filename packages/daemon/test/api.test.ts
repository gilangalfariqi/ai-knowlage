import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  indexProject,
  openDatabase,
  proposeEntryToInbox,
  registerProject,
  saveBriefToInbox,
} from '@ai-knowledge/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDaemonServer } from '../src/server.js';
import type { RunningDaemon } from '../src/server.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');

describe('@ai-knowledge/daemon REST API (Phase 4)', () => {
  let tempVault: string;
  let dbHandle: ReturnType<typeof openDatabase>;
  let daemon: RunningDaemon;

  beforeAll(async () => {
    tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-api-vault-'));
    dbHandle = openDatabase(':memory:');
    const proj = registerProject(dbHandle.db, 'sample-repo', FIXTURE_REPO);
    await indexProject(dbHandle.db, proj);
    daemon = await startDaemonServer({
      port: 0,
      db: dbHandle.db,
      vaultDir: tempVault,
      bearerToken: 'test-secret-token-123',
    });
  });

  afterAll(async () => {
    await daemon.close();
    dbHandle.close();
    fs.rmSync(tempVault, { recursive: true, force: true });
  });

  it('enforces Bearer token auth (401) on mutating endpoints', async () => {
    const res = await fetch(`${daemon.url}/api/knowledge/reindex`, {
      method: 'POST',
    });
    expect(res.status).toBe(401);

    const okRes = await fetch(`${daemon.url}/api/knowledge/reindex`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${daemon.bearerToken}` },
    });
    expect(okRes.status).toBe(200);
  });

  it('runs Router Playground simulation and returns plan + reason', async () => {
    const res = await fetch(`${daemon.url}/api/router/simulate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        project: 'sample-repo',
        client: 'antigravity',
        task: 'Fix discount logic in src/lib/currency.ts',
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      plan: { level: string; reason: string; read: Array<{ path: string }> };
    };
    expect(data.plan.level).toBe('L1');
    expect(data.plan.reason).toContain('explicit-path');
    expect(data.plan.read.some((r) => r.path === 'src/lib/currency.ts')).toBe(true);
  });

  it('completes full Inbox -> Approve flow for both briefs and knowledge proposals', async () => {
    const briefInbox = saveBriefToInbox(dbHandle.db, {
      project: 'sample-repo',
      title: 'WhatsApp Invoice Flow',
      body_md: 'Send WhatsApp invoice after checkout.',
      acceptance: ['Includes order total'],
    });
    const entryInbox = proposeEntryToInbox(dbHandle.db, {
      type: 'convention',
      title: 'Discount Bounds Rule',
      body_md: 'TL;DR: Keep discount between 0 and 100.',
      tags: ['checkout'],
      sources: ['src/lib/currency.ts'],
    });

    // Approve brief with edited title
    const approveBriefRes = await fetch(`${daemon.url}/api/inbox/${briefInbox.inbox_id}/approve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${daemon.bearerToken}`,
      },
      body: JSON.stringify({ title: 'WhatsApp Invoice v2' }),
    });
    expect(approveBriefRes.status).toBe(200);
    const approvedBrief = (await approveBriefRes.json()) as {
      createdBriefId?: string;
      createdDocPath?: string;
    };
    expect(approvedBrief.createdBriefId).toBeTruthy();

    // Approve knowledge proposal
    const approveEntryRes = await fetch(`${daemon.url}/api/inbox/${entryInbox.inbox_id}/approve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${daemon.bearerToken}`,
      },
      body: JSON.stringify({}),
    });
    expect(approveEntryRes.status).toBe(200);

    // Brief appears in /api/briefs and entry appears in /api/knowledge
    const briefsRes = await fetch(`${daemon.url}/api/briefs`);
    const briefsJson = (await briefsRes.json()) as { briefs: Array<{ title: string }> };
    expect(briefsJson.briefs.some((b) => b.title === 'WhatsApp Invoice v2')).toBe(true);

    const docsRes = await fetch(`${daemon.url}/api/knowledge`);
    const docsJson = (await docsRes.json()) as { docs: Array<{ title: string }> };
    expect(docsJson.docs.some((d) => d.title === 'Discount Bounds Rule')).toBe(true);
  });

  it('serves Dashboard metrics and Adapter Health preview', async () => {
    const dashRes = await fetch(`${daemon.url}/api/dashboard`);
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as { totalPlans: number; projects: unknown[] };
    expect(dash.totalPlans).toBeGreaterThanOrEqual(1);
    expect(dash.projects.length).toBeGreaterThanOrEqual(1);

    const previewRes = await fetch(`${daemon.url}/api/projects/sample-repo/adapters/preview`, {
      method: 'POST',
    });
    expect(previewRes.status).toBe(200);
    const preview = (await previewRes.json()) as { dryRun: boolean; files: unknown[] };
    expect(preview.dryRun).toBe(true);
    expect(preview.files).toHaveLength(4);
  });
});
