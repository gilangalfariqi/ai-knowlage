import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export interface AiUsageEventInput {
  provider?: string;
  model: string;
  source?: string;
  project?: string | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs?: number;
  status?: 'ok' | 'error';
  note?: string;
}

export interface AiUsageEventRecord {
  id: number;
  ts: string;
  provider: string;
  model: string;
  source: string;
  project: string | null;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estCostUsd: number;
  latencyMs: number;
  status: string;
  note: string;
}

export interface ModelUsageAggregate {
  provider: string;
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estCostUsd: number;
  avgLatencyMs: number;
  lastUsedAt: string;
}

export interface AiTelemetrySummary {
  updatedAt: string;
  geminiConfigured: boolean;
  activeModel: string | null;
  activeProvider: string | null;
  totalEvents: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalEstCostUsd: number;
  mcpRoutedTokensUsed: number;
  mcpRoutedTokensSaved: number;
  mcpTotalCalls: number;
  byModel: ModelUsageAggregate[];
  recentEvents: AiUsageEventRecord[];
}

export interface SkillCatalogEntry {
  id: string;
  name: string;
  description: string;
  category: string;
  relPath: string;
  lineCount: number;
  content: string;
}

// Reference USD per 1M tokens (input, output) for cost estimation
const MODEL_PRICING_PER_M: Array<{ match: RegExp; input: number; output: number }> = [
  { match: /gemini.*flash.*lite/i, input: 0.075, output: 0.3 },
  { match: /gemini.*flash/i, input: 0.15, output: 0.6 },
  { match: /gemini.*pro/i, input: 1.25, output: 5.0 },
  { match: /gemini/i, input: 0.35, output: 1.05 },
  { match: /claude.*opus/i, input: 15.0, output: 75.0 },
  { match: /claude.*sonnet/i, input: 3.0, output: 15.0 },
  { match: /claude.*haiku/i, input: 0.8, output: 4.0 },
];

export function estimateModelCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const rate = MODEL_PRICING_PER_M.find((p) => p.match.test(model)) ?? {
    input: 0.5,
    output: 1.5,
  };
  const cost = (inputTokens / 1_000_000) * rate.input + (outputTokens / 1_000_000) * rate.output;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function recordAiUsageEvent(
  db: DatabaseSync,
  input: AiUsageEventInput,
): AiUsageEventRecord {
  const provider = (input.provider ?? 'gemini').trim().toLowerCase() || 'gemini';
  const model = input.model.trim();
  const source = (input.source ?? 'antigravity').trim() || 'antigravity';
  const project = input.project?.trim() || null;
  const inputTokens = Math.max(0, Math.round(input.inputTokens));
  const outputTokens = Math.max(0, Math.round(input.outputTokens));
  const totalTokens = inputTokens + outputTokens;
  const estCostUsd = estimateModelCostUsd(model, inputTokens, outputTokens);
  const latencyMs = Math.max(0, Math.round(input.latencyMs ?? 0));
  const status = input.status ?? 'ok';
  const note = (input.note ?? '').trim().slice(0, 240);

  const res = db
    .prepare(
      `INSERT INTO ai_usage_events
         (provider, model, source, project, input_tokens, output_tokens, total_tokens, est_cost_usd, latency_ms, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      provider,
      model,
      source,
      project,
      inputTokens,
      outputTokens,
      totalTokens,
      estCostUsd,
      latencyMs,
      status,
      note,
    );

  const id = Number(res.lastInsertRowid);
  const row = db
    .prepare(
      `SELECT id, ts, provider, model, source, project, input_tokens, output_tokens, total_tokens, est_cost_usd, latency_ms, status, note
       FROM ai_usage_events
       WHERE id = ?`,
    )
    .get(id) as {
    id: number;
    ts: string;
    provider: string;
    model: string;
    source: string;
    project: string | null;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    est_cost_usd: number;
    latency_ms: number;
    status: string;
    note: string;
  };

  return {
    id: row.id,
    ts: row.ts,
    provider: row.provider,
    model: row.model,
    source: row.source,
    project: row.project,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    estCostUsd: row.est_cost_usd,
    latencyMs: row.latency_ms,
    status: row.status,
    note: row.note,
  };
}

export function getAiTelemetrySummary(
  db: DatabaseSync,
  options?: { limit?: number; geminiConfigured?: boolean },
): AiTelemetrySummary {
  const limit = options?.limit ?? 25;

  const totals = db
    .prepare(
      `SELECT
         COUNT(*) AS total_events,
         COALESCE(SUM(input_tokens), 0) AS input_tokens,
         COALESCE(SUM(output_tokens), 0) AS output_tokens,
         COALESCE(SUM(total_tokens), 0) AS total_tokens,
         COALESCE(SUM(est_cost_usd), 0) AS est_cost_usd
       FROM ai_usage_events`,
    )
    .get() as {
    total_events: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    est_cost_usd: number;
  };

  const modelRows = db
    .prepare(
      `SELECT
         provider,
         model,
         COUNT(*) AS calls,
         COALESCE(SUM(input_tokens), 0) AS input_tokens,
         COALESCE(SUM(output_tokens), 0) AS output_tokens,
         COALESCE(SUM(total_tokens), 0) AS total_tokens,
         COALESCE(SUM(est_cost_usd), 0) AS est_cost_usd,
         COALESCE(AVG(latency_ms), 0) AS avg_latency_ms,
         MAX(ts) AS last_used_at
       FROM ai_usage_events
       GROUP BY provider, model
       ORDER BY last_used_at DESC`,
    )
    .all() as Array<{
    provider: string;
    model: string;
    calls: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    est_cost_usd: number;
    avg_latency_ms: number;
    last_used_at: string;
  }>;

  const recentRows = db
    .prepare(
      `SELECT id, ts, provider, model, source, project, input_tokens, output_tokens, total_tokens, est_cost_usd, latency_ms, status, note
       FROM ai_usage_events
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit) as Array<{
    id: number;
    ts: string;
    provider: string;
    model: string;
    source: string;
    project: string | null;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    est_cost_usd: number;
    latency_ms: number;
    status: string;
    note: string;
  }>;

  const routerAgg = db
    .prepare(
      `SELECT
         COALESCE(SUM(est_tokens), 0) AS used_tokens,
         COALESCE(SUM(baseline_tokens), 0) AS baseline_tokens
       FROM router_log`,
    )
    .get() as { used_tokens: number; baseline_tokens: number };

  const mcpCount = db.prepare('SELECT COUNT(*) AS cnt FROM mcp_calls').get() as { cnt: number };

  const latest = recentRows[0];

  return {
    updatedAt: new Date().toISOString(),
    geminiConfigured: options?.geminiConfigured ?? Boolean(process.env['GEMINI_API_KEY']),
    activeModel: latest?.model ?? null,
    activeProvider: latest?.provider ?? null,
    totalEvents: totals.total_events,
    totalInputTokens: totals.input_tokens,
    totalOutputTokens: totals.output_tokens,
    totalTokens: totals.total_tokens,
    totalEstCostUsd: Math.round(totals.est_cost_usd * 10000) / 10000,
    mcpRoutedTokensUsed: routerAgg.used_tokens,
    mcpRoutedTokensSaved: Math.max(0, routerAgg.baseline_tokens - routerAgg.used_tokens),
    mcpTotalCalls: mcpCount.cnt,
    byModel: modelRows.map((m) => ({
      provider: m.provider,
      model: m.model,
      calls: m.calls,
      inputTokens: m.input_tokens,
      outputTokens: m.output_tokens,
      totalTokens: m.total_tokens,
      estCostUsd: Math.round(m.est_cost_usd * 10000) / 10000,
      avgLatencyMs: Math.round(m.avg_latency_ms),
      lastUsedAt: m.last_used_at,
    })),
    recentEvents: recentRows.map((r) => ({
      id: r.id,
      ts: r.ts,
      provider: r.provider,
      model: r.model,
      source: r.source,
      project: r.project,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      totalTokens: r.total_tokens,
      estCostUsd: r.est_cost_usd,
      latencyMs: r.latency_ms,
      status: r.status,
      note: r.note,
    })),
  };
}

function inferSkillCategory(skillId: string): string {
  if (['ai-knowledge-router', 'ctx', 'wrap', 'ai-knowledge-curator', 'gemini-telemetry-tracker'].includes(skillId)) {
    return 'AI & Context';
  }
  if (['security-hardening', 'cloudflare-edge-security'].includes(skillId)) {
    return 'Security';
  }
  if (['anti-slop-frontend', 'ux-accessibility-craft', 'flutter-mobile-craft'].includes(skillId)) {
    return 'Frontend & Mobile';
  }
  if (['anti-slop-backend', 'backend-resilience-patterns', 'api-contract-sync', 'migration-planner'].includes(skillId)) {
    return 'Backend & API';
  }
  if (['systematic-debugging', 'tdd-verification', 'perf-profiler', 'release-readiness-qa'].includes(skillId)) {
    return 'QA & Performance';
  }
  return 'Architecture & Ops';
}

export function listInstalledSkills(skillsDir: string): SkillCatalogEntry[] {
  if (!fs.existsSync(skillsDir)) {
    return [];
  }

  const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
  const result: SkillCatalogEntry[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(skillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillPath)) continue;

    const raw = fs.readFileSync(skillPath, 'utf8');
    const lines = raw.split(/\r?\n/);

    let name = entry.name;
    let description = '';

    const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
    if (fmMatch?.[1]) {
      const nameMatch = /^name:\s*(.+)$/m.exec(fmMatch[1]);
      if (nameMatch?.[1]) {
        name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
      }
      const descMatch = /^description:\s*(.+)$/m.exec(fmMatch[1]);
      if (descMatch?.[1]) {
        description = descMatch[1].trim().replace(/^["']|["']$/g, '');
      }
    }

    result.push({
      id: entry.name,
      name,
      description: description || `Engineering skill: ${name}`,
      category: inferSkillCategory(entry.name),
      relPath: `.agents/skills/${entry.name}/SKILL.md`,
      lineCount: lines.length,
      content: raw,
    });
  }

  return result.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}
