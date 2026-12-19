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

export type AutomationJobKind = 'drift_check' | 'size_guard' | 'weekly_digest';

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
