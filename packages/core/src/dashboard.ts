import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ProjectRecord } from '@ai-knowledge/shared';

export interface DashboardMetrics {
  totalPlans: number;
  estimatedTokensUsed: number;
  estimatedBaselineTokens: number;
  estimatedTokensSaved: number;
  levelDistribution: Array<{ level: string; count: number }>;
  webNeededCount: number;
  totalMcpCalls: number;
  orphanCallCount: number;
  orphanCallRatePct: number;
  pendingInboxCount: number;
  totalDocs: number;
  projects: Array<{
    name: string;
    rootPath: string;
    lastIndexedAt: string | null;
    fileCount: number;
    symbolCount: number;
  }>;
  recentLogs: Array<{
    id: number;
    ts: string;
    client: string;
    project: string;
    taskExcerpt: string;
    level: string;
    estTokens: number;
    baselineTokens: number;
    escalatedFrom: string | null;
  }>;
}

export function getDashboardMetrics(db: DatabaseSync): DashboardMetrics {
  const agg = db
    .prepare(
      `SELECT
         COUNT(*) AS total_plans,
         COALESCE(SUM(est_tokens), 0) AS used_tokens,
         COALESCE(SUM(baseline_tokens), 0) AS baseline_tokens
       FROM router_log`,
    )
    .get() as { total_plans: number; used_tokens: number; baseline_tokens: number };

  const levelRows = db
    .prepare('SELECT level, COUNT(*) AS cnt FROM router_log GROUP BY level')
    .all() as Array<{ level: string; cnt: number }>;
  const levelMap = new Map(levelRows.map((r) => [r.level, r.cnt]));
  const levelDistribution = ['L0', 'L1', 'L2', 'L3', 'L4'].map((level) => ({
    level,
    count: levelMap.get(level) ?? 0,
  }));

  const webNeededRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM router_log WHERE plan_json LIKE '%"needed":true%'`)
    .get() as { cnt: number };

  const mcpAgg = db
    .prepare(
      `SELECT
         COUNT(*) AS total_calls,
         SUM(CASE WHEN plan_id IS NULL AND tool IN ('read_range', 'search_code', 'repo_map') THEN 1 ELSE 0 END) AS orphan_calls
       FROM mcp_calls`,
    )
    .get() as { total_calls: number; orphan_calls: number | null };

  const totalMcpCalls = mcpAgg.total_calls;
  const orphanCallCount = mcpAgg.orphan_calls ?? 0;
  const orphanCallRatePct =
    totalMcpCalls === 0 ? 0 : Math.round((orphanCallCount / totalMcpCalls) * 10000) / 100;

  const inboxRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM inbox WHERE status = 'pending_review'")
    .get() as { cnt: number };

  const docRow = db.prepare('SELECT COUNT(*) AS cnt FROM docs').get() as { cnt: number };

  const projectRows = db
    .prepare(
      `SELECT
         p.name,
         p.root_path,
         p.last_indexed_at,
         (SELECT COUNT(*) FROM files f WHERE f.project_id = p.id) AS file_count,
         (SELECT COUNT(*) FROM symbols s WHERE s.project_id = p.id) AS symbol_count
       FROM projects p
       ORDER BY p.name`,
    )
    .all() as Array<{
    name: string;
    root_path: string;
    last_indexed_at: string | null;
    file_count: number;
    symbol_count: number;
  }>;

  const recentRows = db
    .prepare(
      `SELECT id, ts, client, project, task_excerpt, level, est_tokens, baseline_tokens, escalated_from
       FROM router_log
       ORDER BY id DESC
       LIMIT 20`,
    )
    .all() as Array<{
    id: number;
    ts: string;
    client: string;
    project: string;
    task_excerpt: string;
    level: string;
    est_tokens: number;
    baseline_tokens: number;
    escalated_from: string | null;
  }>;

  return {
    totalPlans: agg.total_plans,
    estimatedTokensUsed: agg.used_tokens,
    estimatedBaselineTokens: agg.baseline_tokens,
    estimatedTokensSaved: Math.max(0, agg.baseline_tokens - agg.used_tokens),
    levelDistribution,
    webNeededCount: webNeededRow.cnt,
    totalMcpCalls,
    orphanCallCount,
    orphanCallRatePct,
    pendingInboxCount: inboxRow.cnt,
    totalDocs: docRow.cnt,
    projects: projectRows.map((p) => ({
      name: p.name,
      rootPath: p.root_path,
      lastIndexedAt: p.last_indexed_at,
      fileCount: p.file_count,
      symbolCount: p.symbol_count,
    })),
    recentLogs: recentRows.map((r) => ({
      id: r.id,
      ts: r.ts,
      client: r.client,
      project: r.project,
      taskExcerpt: r.task_excerpt,
      level: r.level,
      estTokens: r.est_tokens,
      baselineTokens: r.baseline_tokens,
      escalatedFrom: r.escalated_from,
    })),
  };
}

export interface AdapterHealthCheck {
  name: string;
  relPath: string;
  exists: boolean;
  ok: boolean;
  detail: string;
}

export interface ProjectAdapterHealth {
  project: string;
  rootPath: string;
  checks: AdapterHealthCheck[];
  allHealthy: boolean;
}

export function getProjectAdapterHealth(
  project: ProjectRecord,
  options?: { rulesFile?: string; skillsDir?: string },
): ProjectAdapterHealth {
  const rulesFile = options?.rulesFile ?? 'AGENTS.md';
  const skillsDir = (options?.skillsDir ?? '.agents/skills').replaceAll('\\', '/');

  const checks: AdapterHealthCheck[] = [];

  const agentsPath = path.join(project.root_path, rulesFile);
  if (fs.existsSync(agentsPath)) {
    const content = fs.readFileSync(agentsPath, 'utf8');
    const lines = content.split(/\r?\n/).length;
    const hasMarkers =
      content.includes('<!-- ai-knowledge:begin -->') &&
      content.includes('<!-- ai-knowledge:end -->');
    const ok = hasMarkers && lines <= 150;
    checks.push({
      name: 'AGENTS.md (Rules)',
      relPath: rulesFile,
      exists: true,
      ok,
      detail: !hasMarkers
        ? 'Blok terkelola ai-knowledge belum ditemukan'
        : lines > 150
          ? `${String(lines)} baris (melebihi batas rekomendasi 150 baris)`
          : `${String(lines)} baris, blok terkelola valid`,
    });
  } else {
    checks.push({
      name: 'AGENTS.md (Rules)',
      relPath: rulesFile,
      exists: false,
      ok: false,
      detail: 'Belum terpasang',
    });
  }

  for (const skill of ['ai-knowledge-router', 'ctx', 'wrap']) {
    const rel = `${skillsDir}/${skill}/SKILL.md`;
    const full = path.join(project.root_path, rel);
    const exists = fs.existsSync(full);
    let ok = false;
    let detail = 'Belum terpasang';
    if (exists) {
      const content = fs.readFileSync(full, 'utf8');
      ok = content.includes(`name: ${skill}`);
      detail = ok ? 'Terpasang dan frontmatter valid' : 'Frontmatter skill tidak sesuai';
    }
    checks.push({
      name: `Skill /${skill}`,
      relPath: rel,
      exists,
      ok,
      detail,
    });
  }

  return {
    project: project.name,
    rootPath: project.root_path,
    checks,
    allHealthy: checks.every((c) => c.ok),
  };
}
