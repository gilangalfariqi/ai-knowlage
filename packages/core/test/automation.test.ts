import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkSizeGuards,
  detectDocDrift,
  generateWeeklyDigest,
  getSessionsLog,
  listJobs,
  renderPostCommitHookScript,
  runAutomationJob,
} from '../src/automation.js';
import { openDatabase, registerProject } from '../src/db/database.js';
import { logMcpCall } from '../src/inbox.js';
import { indexProject } from '../src/indexer.js';
import { escalateContext, routeContext } from '../src/router.js';
import { indexVault } from '../src/vault.js';

describe('Phase 6 automation: drift, size guards, weekly digest, jobs & sessions', () => {
  it('detects doc drift, enforces size guards, builds weekly digest, records jobs, and correlates sessions', async () => {
    const tempProject = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-auto-proj-'));
    const tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-auto-vault-'));
    const handle = openDatabase(':memory:');
    try {
      fs.mkdirSync(path.join(tempProject, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tempProject, 'src', 'real.ts'),
        'export function realFn() { return 1; }\n',
        'utf8',
      );
      // Oversized AGENTS.md (> 150 lines)
      fs.writeFileSync(
        path.join(tempProject, 'AGENTS.md'),
        Array.from({ length: 160 }, (_, i) => `Line ${String(i + 1)}`).join('\n'),
        'utf8',
      );

      const proj = registerProject(handle.db, 'auto-demo', tempProject);
      await indexProject(handle.db, proj);

      // Vault doc: stale (> 90 days), oversized (> 300 lines), and references missing src/ghost.ts
      fs.mkdirSync(path.join(tempVault, 'conventions'), { recursive: true });
      const longLines = Array.from({ length: 305 }, (_, i) => `Detail line ${String(i + 1)}`);
      fs.writeFileSync(
        path.join(tempVault, 'conventions', 'old-guide.md'),
        [
          '---',
          'title: Old Guide',
          'type: convention',
          'tags: [legacy]',
          'read_when: When editing old code',
          'status: active',
          'last_reviewed: 2025-01-01',
          '---',
          'See `src/real.ts` and deleted `src/ghost.ts`.',
          ...longLines,
        ].join('\n'),
        'utf8',
      );
      indexVault(handle.db, tempVault);

      // Drift detects missing src/ghost.ts but not existing src/real.ts
      const drift = detectDocDrift(handle.db, tempVault, [proj]);
      expect(drift.some((d) => d.missingPath === 'src/ghost.ts')).toBe(true);
      expect(drift.some((d) => d.missingPath === 'src/real.ts')).toBe(false);

      // Size guard flags both old-guide.md (>300 lines) and AGENTS.md (>150 lines)
      const sizeWarnings = checkSizeGuards(handle.db, tempVault, [proj]);
      expect(sizeWarnings.some((w) => w.kind === 'vault_doc')).toBe(true);
      expect(sizeWarnings.some((w) => w.kind === 'agents_md')).toBe(true);

      // Route + escalate + linked MCP call -> verify sessions correlation & digest escalation count
      const plan1 = routeContext(handle.db, proj, {
        task: 'Fix src/real.ts',
        project: proj.name,
      });
      logMcpCall(handle.db, {
        client: 'antigravity',
        tool: 'read_range',
        planId: plan1.plan_id,
        estTokensOut: 120,
      });
      escalateContext(handle.db, proj, plan1.plan_id, 'need more context');

      const sessions = getSessionsLog(handle.db, 10);
      expect(sessions).toHaveLength(2);
      const original = sessions.find((s) => s.planId === plan1.plan_id);
      expect(original?.linkedMcpCalls).toHaveLength(1);
      expect(original?.linkedMcpCalls[0]?.tool).toBe('read_range');

      const digest = generateWeeklyDigest(handle.db, tempVault);
      expect(digest.staleDocs.some((d) => d.path === 'conventions/old-guide.md')).toBe(true);
      expect(digest.frequentEscalations.length).toBeGreaterThan(0);

      // Automation job persisted in jobs table
      const job = runAutomationJob(handle.db, tempVault, 'weekly_digest');
      expect(job.status).toBe('completed');
      expect(listJobs(handle.db, 5)).toHaveLength(1);

      // Opt-in git hook script preview
      const hook = renderPostCommitHookScript(proj.name);
      expect(hook).toContain('aik index --project "auto-demo"');
    } finally {
      handle.close();
      fs.rmSync(tempProject, { recursive: true, force: true });
      fs.rmSync(tempVault, { recursive: true, force: true });
    }
  });
});
