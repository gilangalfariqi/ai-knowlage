import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  approveInboxItem,
  approveWebCacheEntry,
  assertPathInsideRoot,
  auditProjectDependencyDocs,
  buildRepoMap,
  deleteWebCacheEntry,
  generateAutomationInsights,
  generateWeeklyDigest,
  getAiTelemetrySummary,
  getDashboardMetrics,
  getDoc,
  getProjectAdapterHealth,
  getProjectByName,
  getSessionsLog,
  indexProject,
  indexVault,
  listBriefs,
  listDocs,
  listInboxItems,
  listInstalledSkills,
  listJobs,
  listProjects,
  listWebCache,
  readProjectPolicyYaml,
  recordAiUsageEvent,
  registerProject,
  rejectInboxItem,
  routeContext,
  runAutomationJob,
  saveDoc,
  saveProjectPolicyYaml,
} from '@ai-knowledge/core';
import { generateProjectAdapters } from '@ai-knowledge/generators';
import { RouteContextInputSchema } from '@ai-knowledge/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { verifyBearerHeader } from './auth.js';

export interface ApiRouterOptions {
  db: DatabaseSync;
  vaultDir: string;
  bearerToken: string;
}

const AddProjectBodySchema = z.object({
  name: z.string().min(1).optional(),
  rootPath: z.string().min(1),
});

const SaveDocBodySchema = z.object({
  path: z.string().min(1),
  markdown: z.string().min(1),
});

const SavePolicyBodySchema = z.object({
  yaml: z.string().min(1),
});

const ApproveInboxBodySchema = z.object({
  title: z.string().optional(),
  body_md: z.string().optional(),
});

const SimulateRouterBodySchema = RouteContextInputSchema.extend({
  client: z.string().default('antigravity'),
});

const RunJobBodySchema = z.object({
  kind: z.enum(['drift_check', 'size_guard', 'weekly_digest', 'full_audit']),
});

const RecordAiUsageSchema = z.object({
  provider: z.string().min(1).default('gemini'),
  model: z.string().min(1),
  source: z.string().min(1).default('antigravity'),
  project: z.string().nullable().optional(),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  latencyMs: z.number().int().min(0).optional(),
  status: z.enum(['ok', 'error']).optional(),
  note: z.string().max(240).optional(),
});

const GeminiPingBodySchema = z.object({
  model: z.string().min(1).default('gemini-2.5-flash'),
  prompt: z.string().min(1).max(300).default('Reply with OK and 3 words confirming readiness.'),
  project: z.string().optional(),
});

export function createApiRouter(options: ApiRouterOptions): Hono {
  const api = new Hono();

  // Require bearer token on mutating endpoints (except read-only simulation & preview).
  api.use('*', async (c, next) => {
    const method = c.req.method.toUpperCase();
    const pathname = new URL(c.req.url).pathname;
    const isReadOnlyPost =
      method === 'POST' &&
      (pathname.endsWith('/router/simulate') || pathname.endsWith('/adapters/preview'));

    if ((method === 'POST' || method === 'PUT' || method === 'DELETE') && !isReadOnlyPost) {
      const ok = verifyBearerHeader(c.req.header('authorization'), options.bearerToken);
      if (!ok) {
        return c.json({ error: 'Unauthorized: valid Bearer token required' }, 401);
      }
    }
    await next();
    return undefined;
  });

  // Same-origin localhost bootstrap for the built UI
  api.get('/bootstrap', (c) => {
    const fetchSite = c.req.header('sec-fetch-site');
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return c.json({ error: 'Cross-site bootstrap forbidden' }, 403);
    }
    return c.json({
      status: 'ok',
      version: '0.1.0',
      vaultDir: options.vaultDir,
      token: options.bearerToken,
    });
  });

  api.get('/dashboard', (c) => c.json(getDashboardMetrics(options.db)));

  api.get('/projects', (c) => c.json({ projects: listProjects(options.db) }));

  api.post('/projects', async (c) => {
    const body = AddProjectBodySchema.safeParse(await c.req.json());
    if (!body.success) {
      return c.json({ error: body.error.message }, 400);
    }
    const absPath = path.resolve(body.data.rootPath);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory()) {
      return c.json({ error: `Directory does not exist: ${absPath}` }, 400);
    }
    const name = body.data.name?.trim() || path.basename(absPath);
    const project = registerProject(options.db, name, absPath);
    const report = await indexProject(options.db, project);
    return c.json({ project, report }, 201);
  });

  api.post('/projects/:name/index', async (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const report = await indexProject(options.db, proj);
    return c.json({ report });
  });

  api.get('/projects/:name/repo-map', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const maxRaw = c.req.query('max_tokens');
    const maxTokens = maxRaw ? Number.parseInt(maxRaw, 10) : 2000;
    const scope = c.req.query('scope');
    const result = buildRepoMap(options.db, proj.id, {
      maxTokens: Number.isInteger(maxTokens) && maxTokens > 0 ? maxTokens : 2000,
      ...(scope ? { scope } : {}),
    });
    return c.json(result);
  });

  api.get('/projects/:name/policy', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    return c.json(readProjectPolicyYaml(proj.root_path));
  });

  api.put('/projects/:name/policy', async (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    const parsed = SavePolicyBodySchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    try {
      const policy = saveProjectPolicyYaml(proj.root_path, parsed.data.yaml);
      return c.json({ saved: true, policy });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  api.get('/projects/:name/adapters/health', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    return c.json(getProjectAdapterHealth(proj));
  });

  api.post('/projects/:name/adapters/preview', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    return c.json(generateProjectAdapters(options.db, proj, { dryRun: true }));
  });

  api.post('/projects/:name/adapters/apply', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    return c.json(generateProjectAdapters(options.db, proj, { dryRun: false }));
  });

  api.get('/knowledge', (c) => c.json({ docs: listDocs(options.db) }));

  api.get('/knowledge/doc', (c) => {
    const relPath = c.req.query('path');
    if (!relPath) {
      return c.json({ error: 'Missing query parameter: path' }, 400);
    }
    const doc = getDoc(options.db, options.vaultDir, relPath);
    if (!doc) {
      return c.json({ error: 'Document not found' }, 404);
    }
    const absPath = assertPathInsideRoot(options.vaultDir, doc.path);
    const rawMarkdown = fs.readFileSync(absPath, 'utf8');
    return c.json({ doc, rawMarkdown });
  });

  api.put('/knowledge/doc', async (c) => {
    const parsed = SaveDocBodySchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    try {
      const report = saveDoc(options.db, options.vaultDir, parsed.data.path, parsed.data.markdown);
      return c.json({ saved: true, report });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  api.post('/knowledge/reindex', (c) => {
    const report = indexVault(options.db, options.vaultDir);
    return c.json({ report });
  });

  api.post('/router/simulate', async (c) => {
    const parsed = SimulateRouterBodySchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    const proj = getProjectByName(options.db, parsed.data.project);
    if (!proj) {
      return c.json({ error: `Project '${parsed.data.project}' not found` }, 404);
    }
    const plan = routeContext(
      options.db,
      proj,
      {
        task: parsed.data.task,
        project: parsed.data.project,
        ...(parsed.data.hints ? { hints: parsed.data.hints } : {}),
      },
      parsed.data.client,
    );
    return c.json({ plan });
  });

  api.get('/inbox', (c) => {
    const status = c.req.query('status');
    return c.json({ items: listInboxItems(options.db, status) });
  });

  api.post('/inbox/:id/approve', async (c) => {
    const id = c.req.param('id');
    let bodyObj: unknown = {};
    try {
      bodyObj = await c.req.json();
    } catch {
      bodyObj = {};
    }
    const parsed = ApproveInboxBodySchema.safeParse(bodyObj);
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    try {
      const edits = {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.body_md !== undefined ? { body_md: parsed.data.body_md } : {}),
      };
      const result = approveInboxItem(options.db, options.vaultDir, id, edits);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  api.post('/inbox/:id/reject', (c) => {
    try {
      const result = rejectInboxItem(options.db, c.req.param('id'));
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  api.get('/projects/:name/deps', (c) => {
    const proj = getProjectByName(options.db, c.req.param('name'));
    if (!proj) {
      return c.json({ error: 'Project not found' }, 404);
    }
    return c.json(auditProjectDependencyDocs(options.db, proj.root_path));
  });

  api.get('/web-cache', (c) => c.json({ entries: listWebCache(options.db) }));

  api.post('/web-cache/:id/approve', (c) => {
    const id = Number.parseInt(c.req.param('id'), 10);
    if (!Number.isInteger(id)) {
      return c.json({ error: 'Invalid web cache id' }, 400);
    }
    try {
      return c.json(approveWebCacheEntry(options.db, id));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  api.delete('/web-cache/:id', (c) => {
    const id = Number.parseInt(c.req.param('id'), 10);
    if (!Number.isInteger(id)) {
      return c.json({ error: 'Invalid web cache id' }, 400);
    }
    try {
      return c.json(deleteWebCacheEntry(options.db, id));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 404);
    }
  });

  api.get('/sessions', (c) => c.json({ sessions: getSessionsLog(options.db, 30) }));

  api.get('/automation/digest', (c) => c.json(generateWeeklyDigest(options.db, options.vaultDir)));

  api.get('/automation/insights', (c) =>
    c.json(generateAutomationInsights(options.db, options.vaultDir)),
  );

  api.get('/automation/jobs', (c) => c.json({ jobs: listJobs(options.db, 25) }));

  api.get('/telemetry/ai', (c) => {
    const limitRaw = c.req.query('limit');
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 25;
    return c.json(
      getAiTelemetrySummary(options.db, {
        limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 25,
        geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
      }),
    );
  });

  api.post('/telemetry/ai', async (c) => {
    const parsed = RecordAiUsageSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    const event = recordAiUsageEvent(options.db, {
      provider: parsed.data.provider,
      model: parsed.data.model,
      source: parsed.data.source,
      ...(parsed.data.project !== undefined ? { project: parsed.data.project } : {}),
      inputTokens: parsed.data.inputTokens,
      outputTokens: parsed.data.outputTokens,
      ...(parsed.data.latencyMs !== undefined ? { latencyMs: parsed.data.latencyMs } : {}),
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
    });
    return c.json({ event }, 201);
  });

  api.post('/telemetry/gemini-ping', async (c) => {
    const apiKey = process.env['GEMINI_API_KEY'];
    if (!apiKey) {
      return c.json(
        {
          error:
            'GEMINI_API_KEY is not set in the daemon environment. Set GEMINI_API_KEY before starting `aik serve` to test live Gemini API telemetry.',
        },
        400,
      );
    }

    let rawBody: unknown = {};
    try {
      rawBody = await c.req.json();
    } catch {
      rawBody = {};
    }
    const parsed = GeminiPingBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }

    const startedAt = Date.now();
    const model = parsed.data.model;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: parsed.data.prompt }] }],
        }),
      });
      const latencyMs = Date.now() - startedAt;
      const json = (await resp.json()) as {
        error?: { message?: string };
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };

      if (!resp.ok) {
        const errMsg = json.error?.message ?? `Gemini API HTTP ${String(resp.status)}`;
        recordAiUsageEvent(options.db, {
          provider: 'gemini',
          model,
          source: 'gemini-api-ping',
          ...(parsed.data.project ? { project: parsed.data.project } : {}),
          inputTokens: 0,
          outputTokens: 0,
          latencyMs,
          status: 'error',
          note: errMsg,
        });
        return c.json({ error: errMsg }, 502);
      }

      const inputTokens = json.usageMetadata?.promptTokenCount ?? 0;
      const outputTokens = json.usageMetadata?.candidatesTokenCount ?? 0;
      const replyText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';

      const event = recordAiUsageEvent(options.db, {
        provider: 'gemini',
        model,
        source: 'gemini-api-ping',
        ...(parsed.data.project ? { project: parsed.data.project } : {}),
        inputTokens,
        outputTokens,
        latencyMs,
        status: 'ok',
        note: replyText.slice(0, 120) || 'Live Gemini API ping succeeded',
      });

      return c.json({ event, reply: replyText });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const msg = err instanceof Error ? err.message : String(err);
      recordAiUsageEvent(options.db, {
        provider: 'gemini',
        model,
        source: 'gemini-api-ping',
        ...(parsed.data.project ? { project: parsed.data.project } : {}),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs,
        status: 'error',
        note: msg,
      });
      return c.json({ error: msg }, 502);
    }
  });

  api.get('/skills', (c) => {
    const candidates = [
      path.resolve(process.cwd(), '.agents/skills'),
      path.resolve(import.meta.dirname, '../../../.agents/skills'),
    ];
    const skillsDir = candidates.find((dir) => fs.existsSync(dir)) ?? candidates[0] ?? '';
    return c.json({ skills: listInstalledSkills(skillsDir), skillsDir });
  });

  api.post('/automation/run', async (c) => {
    const parsed = RunJobBodySchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: parsed.error.message }, 400);
    }
    const job = runAutomationJob(options.db, options.vaultDir, parsed.data.kind);
    return c.json({ job });
  });

  api.get('/briefs', (c) => {
    const project = c.req.query('project');
    if (project) {
      return c.json({ briefs: listBriefs(options.db, project) });
    }
    const rows = options.db
      .prepare(
        'SELECT id, project, title, body_md, acceptance_json, status, created_at FROM briefs ORDER BY created_at DESC',
      )
      .all() as Array<{
      id: string;
      project: string;
      title: string;
      body_md: string;
      acceptance_json: string;
      status: string;
      created_at: string;
    }>;
    return c.json({
      briefs: rows.map((r) => ({
        id: r.id,
        project: r.project,
        title: r.title,
        body_md: r.body_md,
        acceptance: JSON.parse(r.acceptance_json) as string[],
        status: r.status,
        created_at: r.created_at,
      })),
    });
  });

  return api;
}
