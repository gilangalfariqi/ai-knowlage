import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { ContextLevelSchema } from '@ai-knowledge/shared';
import type { ProjectRecord } from '@ai-knowledge/shared';
import { routeContext } from './router.js';

export const EvalTaskSchema = z.object({
  id: z.string().min(1),
  task: z.string().min(1),
  hints: z
    .object({
      files: z.array(z.string()).optional(),
      stack_trace: z.string().optional(),
    })
    .optional(),
  expected_level: ContextLevelSchema,
  must_include: z.array(z.string()).default([]),
  must_not_include: z.array(z.string()).default([]),
  web_expected: z.boolean().default(false),
});
export type EvalTask = z.infer<typeof EvalTaskSchema>;

export interface EvalTaskResult {
  id: string;
  expectedLevel: string;
  actualLevel: string;
  levelMatch: boolean;
  webExpected: boolean;
  webActual: boolean;
  webMatch: boolean;
  recall: number;
  precision: number;
  estimatedTokens: number;
  latencyMs: number;
}

export interface EvalSummary {
  totalTasks: number;
  levelCorrect: number;
  levelAccuracy: number;
  webAccuracy: number;
  avgRecall: number;
  avgPrecision: number;
  avgEstimatedTokens: number;
  p95LatencyMs: number;
  results: EvalTaskResult[];
}

export function loadEvalTasks(tasksDir: string): EvalTask[] {
  const entries = fs
    .readdirSync(tasksDir)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .sort();

  const tasks: EvalTask[] = [];
  for (const file of entries) {
    const raw = parseYaml(fs.readFileSync(path.join(tasksDir, file), 'utf8')) as unknown;
    const list = Array.isArray(raw) ? raw : [raw];
    for (const item of list) {
      tasks.push(EvalTaskSchema.parse(item));
    }
  }
  return tasks;
}

export function runEvalSuite(
  db: DatabaseSync,
  project: ProjectRecord,
  tasksDir: string,
): EvalSummary {
  const tasks = loadEvalTasks(tasksDir);
  const results: EvalTaskResult[] = [];

  for (const t of tasks) {
    const start = performance.now();
    const plan = routeContext(db, project, {
      task: t.task,
      project: project.name,
      ...(t.hints ? { hints: t.hints } : {}),
    });
    const latencyMs = Math.round((performance.now() - start) * 100) / 100;

    const plannedPaths = new Set([
      ...plan.read.map((r) => r.path),
      ...plan.knowledge.map((k) => k.doc),
    ]);

    let hits = 0;
    for (const req of t.must_include) {
      if (plannedPaths.has(req)) {
        hits += 1;
      }
    }
    const recall = t.must_include.length === 0 ? 1 : hits / t.must_include.length;

    let forbiddenHits = 0;
    for (const bad of t.must_not_include) {
      if (plannedPaths.has(bad)) {
        forbiddenHits += 1;
      }
    }
    const precision =
      plannedPaths.size === 0
        ? t.must_include.length === 0
          ? 1
          : 0
        : Math.max(0, (plannedPaths.size - forbiddenHits) / plannedPaths.size);

    results.push({
      id: t.id,
      expectedLevel: t.expected_level,
      actualLevel: plan.level,
      levelMatch: plan.level === t.expected_level,
      webExpected: t.web_expected,
      webActual: plan.web.needed,
      webMatch: plan.web.needed === t.web_expected,
      recall,
      precision,
      estimatedTokens: plan.estimated_tokens,
      latencyMs,
    });
  }

  const total = results.length;
  const levelCorrect = results.filter((r) => r.levelMatch).length;
  const webCorrect = results.filter((r) => r.webMatch).length;
  const sortedLatencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const p95Idx = Math.min(
    Math.max(0, sortedLatencies.length - 1),
    Math.ceil(sortedLatencies.length * 0.95) - 1,
  );

  return {
    totalTasks: total,
    levelCorrect,
    levelAccuracy: total === 0 ? 0 : Math.round((levelCorrect / total) * 10000) / 100,
    webAccuracy: total === 0 ? 0 : Math.round((webCorrect / total) * 10000) / 100,
    avgRecall:
      total === 0
        ? 0
        : Math.round((results.reduce((s, r) => s + r.recall, 0) / total) * 10000) / 100,
    avgPrecision:
      total === 0
        ? 0
        : Math.round((results.reduce((s, r) => s + r.precision, 0) / total) * 10000) / 100,
    avgEstimatedTokens:
      total === 0 ? 0 : Math.round(results.reduce((s, r) => s + r.estimatedTokens, 0) / total),
    p95LatencyMs: sortedLatencies[p95Idx] ?? 0,
    results,
  };
}
