import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ContextPlanSchema } from '@ai-knowledge/shared';
import type {
  ContextLevel,
  ContextPlan,
  PolicyCondition,
  PolicyConfig,
  ProjectRecord,
  RouteContextInput,
} from '@ai-knowledge/shared';
import { RetrievalCache } from './cache.js';
import { loadProjectPolicy, resolveClientProfile } from './policy.js';
import { buildRepoMap } from './repo-map.js';
import { searchCode, searchKnowledge } from './search.js';
import { extractSignals } from './signals.js';
import type { ExtractedSignals } from './signals.js';

const LEVEL_SEQUENCE: readonly ContextLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4'];

const DEFAULT_SKIP_PATTERNS = ['node_modules/**', 'dist/**', 'vendor/**', 'build/**', '.git/**'];

const routeCache = new RetrievalCache<ContextPlan>(250);

export function clearRouteCache(): void {
  routeCache.clear();
}

export function getRouteCacheStats(): { size: number; hits: number; misses: number } {
  return routeCache.stats();
}

function matchesCondition(cond: PolicyCondition, signals: ExtractedSignals): boolean {
  if (cond.task_type !== undefined && signals.task_type !== cond.task_type) {
    return false;
  }
  if (cond.task_type_in !== undefined && !cond.task_type_in.includes(signals.task_type)) {
    return false;
  }
  if (
    cond.no_project_symbols === true &&
    (signals.symbols.length > 0 || signals.explicit_paths.length > 0 || signals.has_stack_trace)
  ) {
    return false;
  }
  if (cond.has_stack_trace !== undefined && signals.has_stack_trace !== cond.has_stack_trace) {
    return false;
  }
  if (
    cond.explicit_paths_min !== undefined &&
    signals.explicit_paths.length < cond.explicit_paths_min
  ) {
    return false;
  }
  if (
    cond.resolved_symbols_min !== undefined &&
    signals.symbols.length < cond.resolved_symbols_min
  ) {
    return false;
  }
  if (
    cond.resolved_symbols_max !== undefined &&
    signals.symbols.length > cond.resolved_symbols_max
  ) {
    return false;
  }
  if (cond.scope !== undefined && signals.scope !== cond.scope) {
    return false;
  }
  return true;
}

export function evaluatePolicyLevel(
  policy: PolicyConfig,
  signals: ExtractedSignals,
): { level: ContextLevel; ruleName: string } {
  for (const rule of policy.rules) {
    if (matchesCondition(rule.when, signals)) {
      return { level: rule.level, ruleName: rule.name };
    }
  }
  return { level: policy.default_level, ruleName: 'default' };
}

function evaluateWebDecision(
  db: DatabaseSync,
  policy: PolicyConfig,
  signals: ExtractedSignals,
  codeHitCount: number,
  knowledgeHitCount: number,
): ContextPlan['web'] {
  const triggers = new Set(policy.web.triggers);
  const reasons: string[] = [];

  if (triggers.has('freshness_terms') && signals.freshness_terms.length > 0) {
    reasons.push(`freshness terms detected (${signals.freshness_terms.join(', ')})`);
  }

  // Check deps/ docs in vault for mentioned dependencies
  const missingDeps: string[] = [];
  const cacheHits: string[] = [];

  if (triggers.has('missing_dep_docs') && signals.dependency_mentions.length > 0) {
    for (const dep of signals.dependency_mentions) {
      const depDoc = db
        .prepare(
          "SELECT rel_path FROM docs WHERE rel_path LIKE ? AND status != 'deprecated' LIMIT 1",
        )
        .get(`deps/${dep}%`) as { rel_path: string } | undefined;
      if (depDoc) {
        cacheHits.push(depDoc.rel_path);
      } else {
        missingDeps.push(dep);
      }
    }
    if (missingDeps.length > 0) {
      reasons.push(`missing local dependency docs for: ${missingDeps.join(', ')}`);
    }
  }

  if (
    triggers.has('unknown_error') &&
    signals.error_strings.length > 0 &&
    codeHitCount === 0 &&
    knowledgeHitCount === 0
  ) {
    reasons.push(`error string not found in local repo/knowledge`);
  }

  if (reasons.length === 0) {
    return { needed: false, reason: null, cache_hits: cacheHits };
  }

  // Check web_cache for unexpired approved/cached entries before asking agent to browse
  const queryTerms = [
    ...signals.dependency_mentions,
    ...signals.freshness_terms,
    ...signals.error_strings,
  ];
  for (const term of queryTerms.slice(0, 3)) {
    const cached = db
      .prepare(
        `SELECT url FROM web_cache
         WHERE expires_at > datetime('now')
           AND (LOWER(title) LIKE LOWER(?) OR LOWER(summary) LIKE LOWER(?) OR LOWER(url) LIKE LOWER(?))
         LIMIT 2`,
      )
      .all(`%${term}%`, `%${term}%`, `%${term}%`) as Array<{ url: string }>;
    for (const row of cached) {
      if (!cacheHits.includes(row.url)) {
        cacheHits.push(row.url);
      }
    }
  }

  if (cacheHits.length > 0 && missingDeps.length === 0) {
    return {
      needed: false,
      reason: 'answered from local web_cache / deps docs',
      cache_hits: cacheHits,
    };
  }

  return {
    needed: true,
    reason: reasons.join('; '),
    cache_hits: cacheHits,
  };
}

interface ReadEntry {
  path: string;
  ranges: Array<[number, number]>;
  why: string;
}

function buildPlanForLevel(
  db: DatabaseSync,
  project: ProjectRecord,
  policy: PolicyConfig,
  client: string,
  task: string,
  signals: ExtractedSignals,
  level: ContextLevel,
  reason: string,
  escalatedFrom: string | null,
): ContextPlan {
  const profile = resolveClientProfile(policy, client);
  const knowledgeHits = searchKnowledge(db, task, undefined, level === 'L0' ? 5 : 3);
  const knowledge: ContextPlan['knowledge'] = knowledgeHits.map((hit) => ({
    doc: hit.path,
    section: hit.section,
    why: `matched knowledge (${hit.type}, score=${String(hit.score)})`,
  }));

  const readMap = new Map<string, ReadEntry>();
  const addRead = (filePath: string, range: [number, number], why: string) => {
    const existing = readMap.get(filePath);
    if (!existing) {
      readMap.set(filePath, { path: filePath, ranges: [range], why });
      return;
    }
    const dup = existing.ranges.some((r) => r[0] === range[0] && r[1] === range[1]);
    if (!dup) {
      existing.ranges.push(range);
    }
  };

  let estimatedTokens = knowledgeHits.reduce((sum, h) => sum + h.estimatedTokens, 0);
  let codeHitCount = 0;

  const getFileInfo = db.prepare(
    'SELECT id, rel_path, line_count, size_bytes FROM files WHERE project_id = ? AND rel_path = ?',
  );

  if (level === 'L1') {
    // 1. Stack trace locations
    for (const loc of signals.stack_trace_locations) {
      const start = Math.max(1, loc.line - 20);
      const end = loc.line + 25;
      addRead(loc.path, [start, end], `stack trace at line ${String(loc.line)}`);
      codeHitCount += 1;
    }

    // 2. Explicit paths
    for (const rel of signals.explicit_paths) {
      const info = getFileInfo.get(project.id, rel) as
        { id: number; rel_path: string; line_count: number; size_bytes: number } | undefined;
      const end = Math.min(info?.line_count ?? 120, 120);
      addRead(rel, [1, Math.max(1, end)], 'explicitly referenced path');
      codeHitCount += 1;
    }

    // 3. Resolved symbols
    for (const symName of signals.symbols) {
      const rows = db
        .prepare(
          `SELECT f.rel_path, s.start_line, s.end_line
           FROM symbols s
           JOIN files f ON f.id = s.file_id
           WHERE s.project_id = ? AND s.name = ?
           LIMIT 3`,
        )
        .all(project.id, symName) as Array<{
        rel_path: string;
        start_line: number;
        end_line: number;
      }>;
      for (const r of rows) {
        addRead(r.rel_path, [r.start_line, r.end_line], `matched symbol '${symName}'`);
        codeHitCount += 1;
      }
    }

    // 4. Direct imports + related test files for primary L1 files
    const primaryPaths = [...readMap.keys()];
    for (const rel of primaryPaths) {
      const directImports = db
        .prepare(
          `SELECT f2.rel_path, f2.line_count
           FROM edges e
           JOIN files f1 ON f1.id = e.from_file_id
           JOIN files f2 ON f2.id = e.to_file_id
           WHERE e.project_id = ? AND f1.rel_path = ?
           LIMIT 3`,
        )
        .all(project.id, rel) as Array<{ rel_path: string; line_count: number }>;
      for (const imp of directImports) {
        addRead(
          imp.rel_path,
          [1, Math.min(80, Math.max(1, imp.line_count))],
          `direct import of ${rel}`,
        );
      }

      const stem = rel.replace(/\.[^.]+$/, '');
      const testRow = db
        .prepare(
          `SELECT rel_path, line_count FROM files
           WHERE project_id = ? AND (rel_path LIKE ? OR rel_path LIKE ?)
           LIMIT 1`,
        )
        .get(project.id, `${stem}.test.%`, `${stem}.spec.%`) as
        { rel_path: string; line_count: number } | undefined;
      if (testRow) {
        addRead(
          testRow.rel_path,
          [1, Math.min(80, Math.max(1, testRow.line_count))],
          `related test for ${rel}`,
        );
      }
    }

    // Fallback to top-k code search if L1 had no resolved locations
    if (readMap.size === 0) {
      const hits = searchCode(db, project.id, task, 3);
      codeHitCount = hits.length;
      for (const hit of hits) {
        addRead(
          hit.path,
          [hit.startLine, hit.endLine],
          `hybrid match (score=${String(hit.score)})`,
        );
      }
    }

    estimatedTokens += readMap.size * 550;
  } else if (level === 'L2') {
    const hits = searchCode(db, project.id, task, 6);
    codeHitCount = hits.length;
    for (const hit of hits) {
      addRead(
        hit.path,
        [hit.startLine, hit.endLine],
        hit.symbol ? `hybrid match symbol '${hit.symbol}'` : `hybrid chunk match`,
      );
      estimatedTokens += hit.estimatedTokens;
    }
  } else if (level === 'L3') {
    const repoMap = buildRepoMap(db, project.id, {
      maxTokens: Math.min(2000, Math.floor(profile.budget_tokens * 0.2)),
    });
    estimatedTokens += repoMap.estimatedTokens;

    const hits = searchCode(db, project.id, task, 5);
    codeHitCount = hits.length;
    for (const hit of hits) {
      addRead(hit.path, [hit.startLine, hit.endLine], 'cross-module match');
      estimatedTokens += hit.estimatedTokens;

      const neighbors = db
        .prepare(
          `SELECT f2.rel_path, f2.line_count
           FROM edges e
           JOIN files f1 ON f1.id = e.from_file_id
           JOIN files f2 ON f2.id = e.to_file_id
           WHERE e.project_id = ? AND f1.rel_path = ?
           LIMIT 2`,
        )
        .all(project.id, hit.path) as Array<{ rel_path: string; line_count: number }>;
      for (const n of neighbors) {
        addRead(
          n.rel_path,
          [1, Math.min(60, Math.max(1, n.line_count))],
          `import neighbor of ${hit.path}`,
        );
        estimatedTokens += 350;
      }
    }
  } else if (level === 'L4') {
    const repoMap = buildRepoMap(db, project.id, {
      maxTokens: Math.min(3500, Math.floor(profile.budget_tokens * 0.3)),
    });
    estimatedTokens += repoMap.estimatedTokens;
  }

  // Baseline estimate = opening full matched files (or 5 average files for L4)
  let baselineTokens = 0;
  for (const rel of readMap.keys()) {
    const info = getFileInfo.get(project.id, rel) as { size_bytes: number } | undefined;
    baselineTokens += Math.ceil((info?.size_bytes ?? 2000) / 4);
  }
  if (baselineTokens < estimatedTokens) {
    baselineTokens = Math.round(estimatedTokens * 1.8);
  }

  const web = evaluateWebDecision(db, policy, signals, codeHitCount, knowledgeHits.length);
  const planId = `pl_${crypto.randomBytes(6).toString('hex')}`;
  const needsConfirmation = level === 'L4' && policy.full_scan.confirm;

  const plan = ContextPlanSchema.parse({
    plan_id: planId,
    level,
    reason,
    signals: {
      task_type: signals.task_type,
      scope: signals.scope,
      explicit_paths: signals.explicit_paths,
      symbols: signals.symbols,
    },
    read: [...readMap.values()],
    knowledge,
    skip: DEFAULT_SKIP_PATTERNS,
    web,
    budget_tokens: profile.budget_tokens,
    estimated_tokens: Math.min(estimatedTokens, profile.budget_tokens),
    needs_confirmation: needsConfirmation,
    escalate_if: [
      'symbol not found in planned ranges',
      'tests fail due to missing imports or context',
    ],
  });

  db.prepare(
    `INSERT INTO router_log (
       client, project, task_excerpt, level, plan_json,
       est_tokens, baseline_tokens, escalated_from
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    client,
    project.name,
    task.slice(0, 200),
    plan.level,
    JSON.stringify(plan),
    plan.estimated_tokens,
    baselineTokens,
    escalatedFrom,
  );

  return plan;
}

export function routeContext(
  db: DatabaseSync,
  project: ProjectRecord,
  input: RouteContextInput,
  client = 'antigravity',
): ContextPlan {
  const docCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM docs').get() as { cnt: number };
  const webCacheRow = db.prepare('SELECT COUNT(*) AS cnt FROM web_cache').get() as { cnt: number };
  const cacheKey = JSON.stringify([
    project.id,
    project.last_indexed_at ?? 'none',
    docCountRow.cnt,
    webCacheRow.cnt,
    client,
    input.task,
    input.hints?.files ?? [],
    input.hints?.stack_trace ?? '',
  ]);

  const cached = routeCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const policy = loadProjectPolicy(project.root_path);
  const signals = extractSignals(db, project, input);
  const { level, ruleName } = evaluatePolicyLevel(policy, signals);

  const reason = `rule '${ruleName}' matched (task_type=${signals.task_type}, scope=${signals.scope}, paths=${String(signals.explicit_paths.length)}, symbols=${String(signals.symbols.length)})`;
  const plan = buildPlanForLevel(
    db,
    project,
    policy,
    client,
    input.task,
    signals,
    level,
    reason,
    null,
  );
  routeCache.set(cacheKey, plan);
  return plan;
}

export function escalateContext(
  db: DatabaseSync,
  project: ProjectRecord,
  planId: string,
  reason: string,
  client = 'antigravity',
): ContextPlan {
  const rows = db
    .prepare(
      `SELECT task_excerpt, level, plan_json FROM router_log
       WHERE project = ?
       ORDER BY id DESC
       LIMIT 100`,
    )
    .all(project.name) as Array<{ task_excerpt: string; level: string; plan_json: string }>;

  const found = rows.find((r) => {
    try {
      const parsed = JSON.parse(r.plan_json) as { plan_id?: string };
      return parsed.plan_id === planId;
    } catch {
      return false;
    }
  });

  if (!found) {
    throw new Error(`Plan '${planId}' not found in router_log for project '${project.name}'.`);
  }

  const currentIdx = LEVEL_SEQUENCE.indexOf(found.level as ContextLevel);
  const nextLevel = LEVEL_SEQUENCE[Math.min(LEVEL_SEQUENCE.length - 1, currentIdx + 1)] ?? 'L4';

  const policy = loadProjectPolicy(project.root_path);
  const signals = extractSignals(db, project, {
    task: found.task_excerpt,
    project: project.name,
  });

  const escalationReason = `escalated from ${found.level} (${planId}) to ${nextLevel}: ${reason}`;
  return buildPlanForLevel(
    db,
    project,
    policy,
    client,
    found.task_excerpt,
    signals,
    nextLevel,
    escalationReason,
    planId,
  );
}
