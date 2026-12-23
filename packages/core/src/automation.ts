import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ProjectRecord } from '@ai-knowledge/shared';
import { listProjects } from './db/database.js';
import { auditProjectDependencyDocs } from './deps.js';

export const MAX_DOC_LINES = 300;
export const MAX_AGENTS_LINES = 150;
export const STALE_DOC_DAYS = 90;

export interface DriftFinding {
  docPath: string;
  project: string;
  missingPath: string;
}

export interface SizeGuardWarning {
  target: string;
  kind: 'vault_doc' | 'agents_md';
  lineCount: number;
  limit: number;
}

export interface WeeklyDigest {
  generatedAt: string;
  staleDocs: Array<{
    path: string;
    title: string;
    lastReviewed: string | null;
    daysOld: number | null;
  }>;
  unusedDocs: Array<{ path: string; title: string }>;
  frequentEscalations: Array<{ level: string; count: number }>;
  sizeWarnings: SizeGuardWarning[];
  driftFindings: DriftFinding[];
  staleDependencies: Array<{
    project: string;
    name: string;
    version: string;
    existingDoc: string | null;
  }>;
}

export interface JobRecord {
  id: number;
  kind: string;
  status: string;
  payload_json: string;
  result_json: string | null;
  started_at: string;
  finished_at: string | null;
}

export type HealthStatus = 'healthy' | 'warning' | 'critical';

export interface KnowledgeHealthFactor {
  id: string;
  label: string;
  status: HealthStatus;
  penalty: number;
  count: number;
  detail: string;
}

export interface KnowledgeHealthSummary {
  score: number;
  status: HealthStatus;
  totalDocs: number;
  indexedProjects: number;
  pendingInboxCount: number;
  orphanCallRatePct: number;
  factors: KnowledgeHealthFactor[];
}

export interface KnowledgeSuggestion {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category: 'escalation_gap' | 'drift_fix' | 'stale_review' | 'size_split' | 'unused_prune';
  title: string;
  reason: string;
  project?: string;
  suggestedDocPath?: string;
  suggestedTemplate?: string;
}

export interface AutomationInsights {
  generatedAt: string;
  health: KnowledgeHealthSummary;
  suggestions: KnowledgeSuggestion[];
  digest: WeeklyDigest;
}

export interface SessionLogEntry {
  id: number;
  ts: string;
  client: string;
  project: string;
  taskExcerpt: string;
  level: string;
  planId: string | null;
  estTokens: number;
  baselineTokens: number;
  escalatedFrom: string | null;
  linkedMcpCalls: Array<{ tool: string; ts: string; estTokensOut: number }>;
}

const CODE_PATH_REF_REGEX =
  /\b((?:src|packages|apps|php|lib)\/[a-zA-Z0-9_./-]+\.(?:ts|tsx|js|jsx|mts|mjs|php|dart))\b/g;

export function detectDocDrift(
  db: DatabaseSync,
  vaultDir: string,
  projects?: ProjectRecord[],
): DriftFinding[] {
  const targetProjects = projects ?? listProjects(db);
  if (targetProjects.length === 0 || !fs.existsSync(vaultDir)) {
    return [];
  }

  const filesByProject = new Map<string, Set<string>>();
  for (const proj of targetProjects) {
    const rows = db
      .prepare('SELECT rel_path FROM files WHERE project_id = ?')
      .all(proj.id) as Array<{ rel_path: string }>;
    filesByProject.set(proj.name, new Set(rows.map((r) => r.rel_path)));
  }

  const docs = db.prepare('SELECT rel_path FROM docs').all() as Array<{ rel_path: string }>;
  const findings: DriftFinding[] = [];
  const seen = new Set<string>();

  for (const doc of docs) {
    const abs = path.join(vaultDir, doc.rel_path);
    if (!fs.existsSync(abs)) continue;
    const raw = fs.readFileSync(abs, 'utf8');

    CODE_PATH_REF_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null = CODE_PATH_REF_REGEX.exec(raw);
    while (match !== null) {
      const refPath = match[1];
      if (refPath) {
        const existsInAny = [...filesByProject.values()].some((set) => set.has(refPath));
        if (!existsInAny) {
          const projectLabel = targetProjects[0]?.name ?? 'unknown';
          const key = `${doc.rel_path}::${refPath}`;
          if (!seen.has(key)) {
            seen.add(key);
            findings.push({
              docPath: doc.rel_path,
              project: projectLabel,
              missingPath: refPath,
            });
          }
        }
      }
      match = CODE_PATH_REF_REGEX.exec(raw);
    }
  }

  return findings;
}

export function checkSizeGuards(
  db: DatabaseSync,
  vaultDir: string,
  projects?: ProjectRecord[],
): SizeGuardWarning[] {
  const warnings: SizeGuardWarning[] = [];

  if (fs.existsSync(vaultDir)) {
    const docs = db.prepare('SELECT rel_path FROM docs').all() as Array<{ rel_path: string }>;
    for (const doc of docs) {
      const abs = path.join(vaultDir, doc.rel_path);
      if (!fs.existsSync(abs)) continue;
      const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/).length;
      if (lines > MAX_DOC_LINES) {
        warnings.push({
          target: doc.rel_path,
          kind: 'vault_doc',
          lineCount: lines,
          limit: MAX_DOC_LINES,
        });
      }
    }
  }

  const targetProjects = projects ?? listProjects(db);
  for (const proj of targetProjects) {
    const agentsPath = path.join(proj.root_path, 'AGENTS.md');
    if (!fs.existsSync(agentsPath)) continue;
    const lines = fs.readFileSync(agentsPath, 'utf8').split(/\r?\n/).length;
    if (lines > MAX_AGENTS_LINES) {
      warnings.push({
        target: `${proj.name}/AGENTS.md`,
        kind: 'agents_md',
        lineCount: lines,
        limit: MAX_AGENTS_LINES,
      });
    }
  }

  return warnings;
}

export function generateWeeklyDigest(db: DatabaseSync, vaultDir: string): WeeklyDigest {
  const nowMs = Date.now();
  const projects = listProjects(db);

  const docs = db
    .prepare('SELECT rel_path, title, last_reviewed FROM docs ORDER BY rel_path')
    .all() as Array<{ rel_path: string; title: string; last_reviewed: string | null }>;

  const staleDocs: WeeklyDigest['staleDocs'] = [];
  for (const doc of docs) {
    if (!doc.last_reviewed) {
      staleDocs.push({
        path: doc.rel_path,
        title: doc.title,
        lastReviewed: null,
        daysOld: null,
      });
      continue;
    }
    const parsedMs = Date.parse(doc.last_reviewed);
    if (Number.isFinite(parsedMs)) {
      const daysOld = Math.floor((nowMs - parsedMs) / (1000 * 60 * 60 * 24));
      if (daysOld > STALE_DOC_DAYS) {
        staleDocs.push({
          path: doc.rel_path,
          title: doc.title,
          lastReviewed: doc.last_reviewed,
          daysOld,
        });
      }
    }
  }

  const logJsons = db.prepare('SELECT plan_json FROM router_log').all() as Array<{
    plan_json: string;
  }>;
  const usedDocPaths = new Set<string>();
  for (const row of logJsons) {
    try {
      const parsed = JSON.parse(row.plan_json) as { knowledge?: Array<{ doc?: string }> };
      for (const k of parsed.knowledge ?? []) {
        if (k.doc) usedDocPaths.add(k.doc);
      }
    } catch {
      // ignore malformed log json
    }
  }
  const unusedDocs = docs
    .filter((d) => !usedDocPaths.has(d.rel_path))
    .map((d) => ({ path: d.rel_path, title: d.title }));

  const escalationRows = db
    .prepare(
      `SELECT level, COUNT(*) AS cnt
       FROM router_log
       WHERE escalated_from IS NOT NULL
       GROUP BY level
       ORDER BY cnt DESC`,
    )
    .all() as Array<{ level: string; cnt: number }>;

  const staleDependencies: WeeklyDigest['staleDependencies'] = [];
  for (const proj of projects) {
    const audit = auditProjectDependencyDocs(db, proj.root_path);
    for (const item of audit.items) {
      if (item.status === 'stale') {
        staleDependencies.push({
          project: proj.name,
          name: item.name,
          version: item.version,
          existingDoc: item.existingDocPath,
        });
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    staleDocs,
    unusedDocs,
    frequentEscalations: escalationRows.map((r) => ({ level: r.level, count: r.cnt })),
    sizeWarnings: checkSizeGuards(db, vaultDir, projects),
    driftFindings: detectDocDrift(db, vaultDir, projects),
    staleDependencies,
  };
}

export type AutomationJobKind = 'drift_check' | 'size_guard' | 'weekly_digest' | 'full_audit';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'when',
  'yang',
  'dan',
  'di',
  'ke',
  'dari',
  'untuk',
  'pada',
  'atau',
  'fix',
  'add',
  'update',
  'check',
  'bug',
  'error',
]);

function slugifyTopic(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'topic'
  );
}

export function computeKnowledgeHealth(
  db: DatabaseSync,
  digest: WeeklyDigest,
  projectsCount: number,
): KnowledgeHealthSummary {
  const totalDocsRow = db.prepare('SELECT COUNT(*) AS cnt FROM docs').get() as { cnt: number };
  const pendingInboxRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM inbox WHERE status = 'pending_review'")
    .get() as { cnt: number };
  const totalCallsRow = db.prepare('SELECT COUNT(*) AS cnt FROM mcp_calls').get() as {
    cnt: number;
  };
  const orphanCallsRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM mcp_calls WHERE plan_id IS NULL')
    .get() as { cnt: number };

  const totalDocs = totalDocsRow.cnt;
  const pendingInboxCount = pendingInboxRow.cnt;
  const totalCalls = totalCallsRow.cnt;
  const orphanCalls = orphanCallsRow.cnt;
  const orphanCallRatePct = totalCalls > 0 ? Math.round((orphanCalls / totalCalls) * 100) : 0;

  const driftPenalty = Math.min(30, digest.driftFindings.length * 6);
  const stalePenalty = Math.min(20, digest.staleDocs.length * 4);
  const sizePenalty = Math.min(15, digest.sizeWarnings.length * 5);
  const depPenalty = Math.min(15, digest.staleDependencies.length * 3);
  const inboxPenalty = Math.min(10, pendingInboxCount > 5 ? (pendingInboxCount - 5) * 2 : 0);
  const orphanPenalty = orphanCallRatePct > 30 ? 10 : orphanCallRatePct > 15 ? 5 : 0;

  const rawScore =
    100 - driftPenalty - stalePenalty - sizePenalty - depPenalty - inboxPenalty - orphanPenalty;
  const score = Math.max(0, Math.min(100, rawScore));
  const status: HealthStatus = score >= 80 ? 'healthy' : score >= 55 ? 'warning' : 'critical';

  const factors: KnowledgeHealthFactor[] = [
    {
      id: 'drift',
      label: 'Doc Drift',
      status:
        digest.driftFindings.length === 0
          ? 'healthy'
          : digest.driftFindings.length <= 2
            ? 'warning'
            : 'critical',
      penalty: driftPenalty,
      count: digest.driftFindings.length,
      detail: `${String(digest.driftFindings.length)} broken code path references`,
    },
    {
      id: 'stale_docs',
      label: 'Freshness (>90d)',
      status:
        digest.staleDocs.length === 0
          ? 'healthy'
          : digest.staleDocs.length <= 2
            ? 'warning'
            : 'critical',
      penalty: stalePenalty,
      count: digest.staleDocs.length,
      detail: `${String(digest.staleDocs.length)} docs need review`,
    },
    {
      id: 'size_guards',
      label: 'Size Guards',
      status: digest.sizeWarnings.length === 0 ? 'healthy' : 'warning',
      penalty: sizePenalty,
      count: digest.sizeWarnings.length,
      detail: `${String(digest.sizeWarnings.length)} files over line limit`,
    },
    {
      id: 'dependencies',
      label: 'Dependency Docs',
      status: digest.staleDependencies.length === 0 ? 'healthy' : 'warning',
      penalty: depPenalty,
      count: digest.staleDependencies.length,
      detail: `${String(digest.staleDependencies.length)} stale dependency guides`,
    },
    {
      id: 'orphan_calls',
      label: 'Routing Discipline',
      status: orphanCallRatePct <= 15 ? 'healthy' : orphanCallRatePct <= 30 ? 'warning' : 'critical',
      penalty: orphanPenalty,
      count: orphanCallRatePct,
      detail: `${String(orphanCallRatePct)}% orphan MCP calls`,
    },
  ];

  return {
    score,
    status,
    totalDocs,
    indexedProjects: projectsCount,
    pendingInboxCount,
    orphanCallRatePct,
    factors,
  };
}

export function suggestKnowledgeTopics(
  db: DatabaseSync,
  digest: WeeklyDigest,
): KnowledgeSuggestion[] {
  const suggestions: KnowledgeSuggestion[] = [];

  for (const drift of digest.driftFindings.slice(0, 4)) {
    suggestions.push({
      id: `drift:${drift.docPath}:${drift.missingPath}`,
      priority: 'high',
      category: 'drift_fix',
      title: `Update broken reference in ${drift.docPath}`,
      reason: `Referenced file '${drift.missingPath}' was not found in the indexed repository.`,
      project: drift.project,
      suggestedDocPath: drift.docPath,
    });
  }

  const escalatedTasks = db
    .prepare(
      `SELECT project, task_excerpt, level
       FROM router_log
       WHERE escalated_from IS NOT NULL
       ORDER BY id DESC
       LIMIT 20`,
    )
    .all() as Array<{ project: string; task_excerpt: string; level: string }>;

  const topicBuckets = new Map<string, { project: string; count: number; sample: string }>();
  for (const row of escalatedTasks) {
    const words = row.task_excerpt
      .toLowerCase()
      .split(/[^a-z0-9_-]+/)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
    const keyWord = words[0];
    if (!keyWord) continue;
    const key = `${row.project}:${keyWord}`;
    const existing = topicBuckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      topicBuckets.set(key, { project: row.project, count: 1, sample: row.task_excerpt });
    }
  }

  const sortedTopics = [...topicBuckets.entries()].sort((a, b) => b[1].count - a[1].count);
  for (const [bucketKey, info] of sortedTopics.slice(0, 3)) {
    const keyword = bucketKey.split(':')[1] ?? 'workflow';
    const docPath = `conventions/${slugifyTopic(info.project)}-${slugifyTopic(keyword)}.md`;
    suggestions.push({
      id: `escalation:${bucketKey}`,
      priority: info.count >= 2 ? 'high' : 'medium',
      category: 'escalation_gap',
      title: `Document '${keyword}' convention for ${info.project}`,
      reason: `${String(info.count)} escalated task(s) touched '${keyword}' (e.g. "${info.sample.slice(0, 80)}").`,
      project: info.project,
      suggestedDocPath: docPath,
      suggestedTemplate: [
        '---',
        `title: "${info.project} — ${keyword} Convention"`,
        'type: convention',
        `tags: [${slugifyTopic(info.project)}, ${slugifyTopic(keyword)}]`,
        `read_when: When working on ${keyword} tasks in ${info.project}`,
        'status: proposed',
        '---',
        '',
        `TL;DR: Document the canonical architecture, key files, and edge cases for **${keyword}** in \`${info.project}\`.`,
        '',
        '## Key Files & Symbols',
        '- Add verified file paths and main entry points here.',
        '',
        '## Rules & Gotchas',
        `- Derived from escalated task: "${info.sample.replace(/"/g, "'")}"`,
        '',
      ].join('\n'),
    });
  }

  for (const warn of digest.sizeWarnings.slice(0, 3)) {
    suggestions.push({
      id: `size:${warn.target}`,
      priority: 'medium',
      category: 'size_split',
      title: `Split oversized document ${warn.target}`,
      reason: `${String(warn.lineCount)} lines exceeds the recommended ${String(warn.limit)}-line budget.`,
      ...(warn.kind === 'vault_doc' ? { suggestedDocPath: warn.target } : {}),
    });
  }

  for (const stale of digest.staleDocs.slice(0, 3)) {
    suggestions.push({
      id: `stale:${stale.path}`,
      priority: 'low',
      category: 'stale_review',
      title: `Review stale doc: ${stale.title}`,
      reason:
        stale.daysOld !== null
          ? `Last reviewed ${String(stale.daysOld)} days ago (threshold: ${String(STALE_DOC_DAYS)} days).`
          : 'No last_reviewed date recorded in frontmatter.',
      suggestedDocPath: stale.path,
    });
  }

  for (const unused of digest.unusedDocs.slice(0, 2)) {
    suggestions.push({
      id: `unused:${unused.path}`,
      priority: 'low',
      category: 'unused_prune',
      title: `Verify read_when trigger for ${unused.title}`,
      reason: 'This document has never been matched in recorded router logs.',
      suggestedDocPath: unused.path,
    });
  }

  return suggestions;
}

export function generateAutomationInsights(
  db: DatabaseSync,
  vaultDir: string,
): AutomationInsights {
  const projects = listProjects(db);
  const digest = generateWeeklyDigest(db, vaultDir);
  const health = computeKnowledgeHealth(db, digest, projects.length);
  const suggestions = suggestKnowledgeTopics(db, digest);
  return {
    generatedAt: new Date().toISOString(),
    health,
    suggestions,
    digest,
  };
}

export function runAutomationJob(
  db: DatabaseSync,
  vaultDir: string,
  kind: AutomationJobKind,
): JobRecord {
  const insertRes = db
    .prepare("INSERT INTO jobs (kind, status, payload_json) VALUES (?, 'running', '{}')")
    .run(kind);
  const jobId = Number(insertRes.lastInsertRowid);

  try {
    let result: unknown;
    if (kind === 'drift_check') {
      result = { findings: detectDocDrift(db, vaultDir) };
    } else if (kind === 'size_guard') {
      result = { warnings: checkSizeGuards(db, vaultDir) };
    } else if (kind === 'full_audit') {
      result = generateAutomationInsights(db, vaultDir);
    } else {
      result = generateWeeklyDigest(db, vaultDir);
    }

    db.prepare(
      "UPDATE jobs SET status = 'completed', result_json = ?, finished_at = datetime('now') WHERE id = ?",
    ).run(JSON.stringify(result), jobId);
  } catch (err) {
    db.prepare(
      "UPDATE jobs SET status = 'failed', result_json = ?, finished_at = datetime('now') WHERE id = ?",
    ).run(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), jobId);
  }

  return db
    .prepare(
      'SELECT id, kind, status, payload_json, result_json, started_at, finished_at FROM jobs WHERE id = ?',
    )
    .get(jobId) as unknown as JobRecord;
}

export function listJobs(db: DatabaseSync, limit = 25): JobRecord[] {
  return db
    .prepare(
      `SELECT id, kind, status, payload_json, result_json, started_at, finished_at
       FROM jobs
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit) as unknown as JobRecord[];
}

export function renderPostCommitHookScript(projectName: string): string {
  return [
    '#!/usr/bin/env sh',
    '# Optional AI Knowledge post-commit/post-merge hook (opt-in)',
    `aik index --project "${projectName}" >/dev/null 2>&1 || true`,
    `aik digest >/dev/null 2>&1 || true`,
    '',
  ].join('\n');
}

export function getSessionsLog(db: DatabaseSync, limit = 30): SessionLogEntry[] {
  const logs = db
    .prepare(
      `SELECT id, ts, client, project, task_excerpt, level, plan_json, est_tokens, baseline_tokens, escalated_from
       FROM router_log
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit) as Array<{
    id: number;
    ts: string;
    client: string;
    project: string;
    task_excerpt: string;
    level: string;
    plan_json: string;
    est_tokens: number;
    baseline_tokens: number;
    escalated_from: string | null;
  }>;

  const callsByPlan = db.prepare(
    'SELECT tool, ts, est_tokens_out FROM mcp_calls WHERE plan_id = ? ORDER BY id ASC',
  );

  return logs.map((row) => {
    let planId: string | null = null;
    try {
      const parsed = JSON.parse(row.plan_json) as { plan_id?: string };
      planId = parsed.plan_id ?? null;
    } catch {
      planId = null;
    }

    const linked = planId
      ? (callsByPlan.all(planId) as Array<{ tool: string; ts: string; est_tokens_out: number }>)
      : [];

    return {
      id: row.id,
      ts: row.ts,
      client: row.client,
      project: row.project,
      taskExcerpt: row.task_excerpt,
      level: row.level,
      planId,
      estTokens: row.est_tokens,
      baselineTokens: row.baseline_tokens,
      escalatedFrom: row.escalated_from,
      linkedMcpCalls: linked.map((c) => ({
        tool: c.tool,
        ts: c.ts,
        estTokensOut: c.est_tokens_out,
      })),
    };
  });
}
