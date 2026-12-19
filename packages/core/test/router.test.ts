import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase, registerProject } from '../src/db/database.js';
import { runEvalSuite } from '../src/eval.js';
import { indexProject } from '../src/indexer.js';
import { readFileRange } from '../src/read-range.js';
import { escalateContext, routeContext } from '../src/router.js';
import { PathTraversalError } from '../src/security.js';
import { indexVault } from '../src/vault.js';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_REPO = path.resolve(CURRENT_DIR, '..', '..', '..', 'fixtures', 'sample-repo');
const EVAL_TASKS_DIR = path.resolve(CURRENT_DIR, '..', '..', '..', 'eval', 'tasks');

describe('Context Router, Policy Rules, Escalation, read_range & Eval', () => {
  let tempVault: string;
  let handle: ReturnType<typeof openDatabase>;
  let project: ReturnType<typeof registerProject>;

  beforeAll(async () => {
    tempVault = fs.mkdtempSync(path.join(os.tmpdir(), 'aik-router-vault-'));
    fs.mkdirSync(path.join(tempVault, 'conventions'), { recursive: true });
    fs.writeFileSync(
      path.join(tempVault, 'conventions', 'currency.md'),
      [
        '---',
        'title: IDR Currency Formatting',
        'type: convention',
        'tags: [currency, idr]',
        'read_when: When formatting prices',
        'status: active',
        '---',
        '## Formatting',
        'Use Rp prefix and Indonesian thousands separator.',
      ].join('\n'),
      'utf8',
    );

    handle = openDatabase(':memory:');
    project = registerProject(handle.db, 'sample-repo', FIXTURE_REPO);
    await indexProject(handle.db, project);
    indexVault(handle.db, tempVault);
  });

  afterAll(() => {
    handle.close();
    fs.rmSync(tempVault, { recursive: true, force: true });
  });

  it('matches pure-question -> L0', () => {
    const plan = routeContext(handle.db, project, {
      task: 'How should we format IDR currency strings?',
      project: project.name,
    });
    expect(plan.level).toBe('L0');
    expect(plan.read).toHaveLength(0);
    expect(plan.knowledge.length).toBeGreaterThan(0);
  });

  it('matches has-trace -> L1 and extracts stack trace path', () => {
    const plan = routeContext(handle.db, project, {
      task: 'Fix crash in currency',
      project: project.name,
      hints: {
        stack_trace: 'RangeError: bad\n  at formatIdr (src/lib/currency.ts:3:11)',
      },
    });
    expect(plan.level).toBe('L1');
    expect(plan.read.some((r) => r.path === 'src/lib/currency.ts')).toBe(true);
  });

  it('matches explicit-path -> L1 and includes direct imports + related test', () => {
    const plan = routeContext(handle.db, project, {
      task: 'Inspect src/features/checkout/checkout.ts',
      project: project.name,
    });
    expect(plan.level).toBe('L1');
    const paths = plan.read.map((r) => r.path);
    expect(paths).toContain('src/features/checkout/checkout.ts');
    expect(paths).toContain('src/lib/currency.ts');
    expect(paths).toContain('src/features/checkout/checkout.test.ts');
  });

  it('matches resolved-symbols (<=3) -> L1', () => {
    const plan = routeContext(handle.db, project, {
      task: 'Improve applyPercentDiscount validation',
      project: project.name,
    });
    expect(plan.level).toBe('L1');
    expect(plan.read.some((r) => r.path === 'src/lib/currency.ts')).toBe(true);
  });

  it('matches default rule -> L2 for vague feature tasks', () => {
    const plan = routeContext(handle.db, project, {
      task: 'Add WhatsApp checkout notification for new orders',
      project: project.name,
    });
    expect(plan.level).toBe('L2');
    expect(plan.needs_confirmation).toBe(false);
  });

  it('matches cross-module -> L3', () => {
    const plan = routeContext(handle.db, project, {
      task: 'Unify currency rounding between TS and PHP modules',
      project: project.name,
    });
    expect(plan.level).toBe('L3');
  });

  it('matches repo-wide and audit-migrate -> L4 with needs_confirmation=true', () => {
    const wide = routeContext(handle.db, project, {
      task: 'Refactor the whole repo logging style',
      project: project.name,
    });
    expect(wide.level).toBe('L4');
    expect(wide.needs_confirmation).toBe(true);

    const audit = routeContext(handle.db, project, {
      task: 'Security audit of payment handling',
      project: project.name,
    });
    expect(audit.level).toBe('L4');
    expect(audit.needs_confirmation).toBe(true);
  });

  it('decides web.needed=true for freshness terms and respects web_cache hits', () => {
    const fresh = routeContext(handle.db, project, {
      task: 'Check latest Zod v4 breaking changes for schemas',
      project: project.name,
    });
    expect(fresh.web.needed).toBe(true);

    handle.db
      .prepare(
        `INSERT INTO web_cache (url, title, summary, source, status, expires_at)
         VALUES ('https://zod.dev/v4', 'Zod v4 breaking changes', 'Latest Zod v4 guide', 'web', 'approved', datetime('now', '+30 days'))`,
      )
      .run();

    const cached = routeContext(handle.db, project, {
      task: 'Check latest Zod v4 breaking changes for schemas',
      project: project.name,
    });
    expect(cached.web.needed).toBe(false);
    expect(cached.web.cache_hits).toContain('https://zod.dev/v4');
  });

  it('escalates context step-by-step (L1 -> L2 -> L3 -> L4 with needs_confirmation)', () => {
    const p1 = routeContext(handle.db, project, {
      task: 'Check src/lib/currency.ts',
      project: project.name,
    });
    expect(p1.level).toBe('L1');

    const p2 = escalateContext(handle.db, project, p1.plan_id, 'need callers');
    expect(p2.level).toBe('L2');

    const p3 = escalateContext(handle.db, project, p2.plan_id, 'spans modules');
    expect(p3.level).toBe('L3');

    const p4 = escalateContext(handle.db, project, p3.plan_id, 'repo-wide impact');
    expect(p4.level).toBe('L4');
    expect(p4.needs_confirmation).toBe(true);
  });

  it('reads symbol and line ranges safely via readFileRange and blocks path traversal', () => {
    const symRead = readFileRange(handle.db, project, {
      project: project.name,
      path: 'src/lib/currency.ts',
      symbol: 'applyPercentDiscount',
      context_lines: 1,
    });
    expect(symRead.symbol).toBe('applyPercentDiscount');
    expect(symRead.content).toContain('Discount percent must be between 0 and 100');

    expect(() =>
      readFileRange(handle.db, project, {
        project: project.name,
        path: '../../package.json',
      }),
    ).toThrow(PathTraversalError);
  });

  it('achieves >= 85% level accuracy and p95 < 150ms on the 20-task eval suite', () => {
    const summary = runEvalSuite(handle.db, project, EVAL_TASKS_DIR);
    expect(summary.totalTasks).toBe(20);
    expect(summary.levelAccuracy).toBeGreaterThanOrEqual(85);
    expect(summary.p95LatencyMs).toBeLessThan(150);
  });
});
