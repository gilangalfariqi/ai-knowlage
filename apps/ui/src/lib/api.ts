import type { ContextPlan, ProjectRecord } from '@ai-knowledge/shared';

export interface DashboardResponse {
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

export interface DocListItem {
  id: number;
  path: string;
  title: string;
  type: string;
  tags: string[];
  readWhen: string;
  status: string;
  owner: string;
  lastReviewed: string | null;
  estimatedTokens: number;
  updatedAt: string;
}

export interface InboxItem {
  id: string;
  item_type: string;
  project: string | null;
  title: string;
  body_md: string;
  metadata_json: string;
  status: string;
  created_at: string;
}

export interface BriefItem {
  id: string;
  project: string;
  title: string;
  body_md: string;
  acceptance: string[];
  status: string;
  created_at: string;
}

export interface WebCacheEntry {
  id: number;
  url: string;
  title: string;
  summary: string;
  source: string;
  status: string;
  fetched_at: string;
  expires_at: string;
}

export interface SessionItem {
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

export interface DigestResponse {
  generatedAt: string;
  staleDocs: Array<{
    path: string;
    title: string;
    lastReviewed: string | null;
    daysOld: number | null;
  }>;
  unusedDocs: Array<{ path: string; title: string }>;
  frequentEscalations: Array<{ level: string; count: number }>;
  sizeWarnings: Array<{ target: string; kind: string; lineCount: number; limit: number }>;
  driftFindings: Array<{ docPath: string; project: string; missingPath: string }>;
  staleDependencies: Array<{
    project: string;
    name: string;
    version: string;
    existingDoc: string | null;
  }>;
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

export interface AutomationInsightsResponse {
  generatedAt: string;
  health: KnowledgeHealthSummary;
  suggestions: KnowledgeSuggestion[];
  digest: DigestResponse;
}

export interface JobItem {
  id: number;
  kind: string;
  status: string;
  payload_json?: string;
  result_json?: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface AiUsageEventItem {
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

export interface ModelUsageAggregateItem {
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

export interface AiTelemetryResponse {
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
  byModel: ModelUsageAggregateItem[];
  recentEvents: AiUsageEventItem[];
}

export interface SkillCatalogItem {
  id: string;
  name: string;
  description: string;
  category: string;
  relPath: string;
  lineCount: number;
  content: string;
}

export interface AdapterHealthResponse {
  project: string;
  rootPath: string;
  allHealthy: boolean;
  checks: Array<{
    name: string;
    relPath: string;
    exists: boolean;
    ok: boolean;
    detail: string;
  }>;
}

export interface AdapterGenerateResponse {
  project: string;
  dryRun: boolean;
  files: Array<{
    relPath: string;
    changed: boolean;
    diff: string;
    lineCount: number;
    backupPath: string | null;
  }>;
  mcpConfigPreview: string;
  warnings: string[];
}

let cachedToken: string | null = null;

export function setApiTokenForTest(token: string | null): void {
  cachedToken = token;
}

async function getBearerToken(): Promise<string> {
  if (cachedToken) {
    return cachedToken;
  }
  const res = await fetch('/api/bootstrap');
  if (!res.ok) {
    throw new Error(`Bootstrap gagal (${String(res.status)})`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new Error('Token autentikasi tidak tersedia dari daemon.');
  }
  cachedToken = data.token;
  return cachedToken;
}

async function apiFetch<T>(
  path: string,
  options?: { method?: string; body?: unknown; requireAuth?: boolean },
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (options?.requireAuth) {
    const token = await getBearerToken();
    headers['authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers,
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (!res.ok) {
    let errText = `HTTP ${String(res.status)}`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload.error) {
        errText = payload.error;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(errText);
  }

  return (await res.json()) as T;
}

export const api = {
  getDashboard: () => apiFetch<DashboardResponse>('/api/dashboard'),
  listProjects: () => apiFetch<{ projects: ProjectRecord[] }>('/api/projects'),
  addProject: (body: { name?: string; rootPath: string }) =>
    apiFetch<{ project: ProjectRecord }>('/api/projects', {
      method: 'POST',
      body,
      requireAuth: true,
    }),
  reindexProject: (name: string) =>
    apiFetch<{ report: { indexedFiles: number; durationMs: number } }>(
      `/api/projects/${encodeURIComponent(name)}/index`,
      { method: 'POST', requireAuth: true },
    ),
  getRepoMap: (name: string, maxTokens = 2000) =>
    apiFetch<{ map: string; estimatedTokens: number; includedFiles: number; totalFiles: number }>(
      `/api/projects/${encodeURIComponent(name)}/repo-map?max_tokens=${String(maxTokens)}`,
    ),
  getPolicy: (name: string) =>
    apiFetch<{ yaml: string; isCustom: boolean }>(
      `/api/projects/${encodeURIComponent(name)}/policy`,
    ),
  savePolicy: (name: string, yaml: string) =>
    apiFetch<{ saved: boolean }>(`/api/projects/${encodeURIComponent(name)}/policy`, {
      method: 'PUT',
      body: { yaml },
      requireAuth: true,
    }),
  getAdapterHealth: (name: string) =>
    apiFetch<AdapterHealthResponse>(`/api/projects/${encodeURIComponent(name)}/adapters/health`),
  previewAdapters: (name: string) =>
    apiFetch<AdapterGenerateResponse>(
      `/api/projects/${encodeURIComponent(name)}/adapters/preview`,
      { method: 'POST' },
    ),
  applyAdapters: (name: string) =>
    apiFetch<AdapterGenerateResponse>(`/api/projects/${encodeURIComponent(name)}/adapters/apply`, {
      method: 'POST',
      requireAuth: true,
    }),
  listDocs: () => apiFetch<{ docs: DocListItem[] }>('/api/knowledge'),
  getDocRaw: (docPath: string) =>
    apiFetch<{ doc: DocListItem; rawMarkdown: string }>(
      `/api/knowledge/doc?path=${encodeURIComponent(docPath)}`,
    ),
  saveDoc: (docPath: string, markdown: string) =>
    apiFetch<{ saved: boolean }>('/api/knowledge/doc', {
      method: 'PUT',
      body: { path: docPath, markdown },
      requireAuth: true,
    }),
  reindexVault: () =>
    apiFetch<{ report: { indexedDocs: number } }>('/api/knowledge/reindex', {
      method: 'POST',
      requireAuth: true,
    }),
  simulateRouter: (body: {
    task: string;
    project: string;
    client: string;
    hints?: { files?: string[]; stack_trace?: string };
  }) =>
    apiFetch<{ plan: ContextPlan }>('/api/router/simulate', {
      method: 'POST',
      body,
    }),
  listInbox: (status?: string) =>
    apiFetch<{ items: InboxItem[] }>(
      status ? `/api/inbox?status=${encodeURIComponent(status)}` : '/api/inbox',
    ),
  approveInbox: (id: string, edits?: { title?: string; body_md?: string }) =>
    apiFetch<{ inboxId: string; status: string; createdBriefId?: string; createdDocPath?: string }>(
      `/api/inbox/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: edits ?? {}, requireAuth: true },
    ),
  rejectInbox: (id: string) =>
    apiFetch<{ inboxId: string; status: string }>(`/api/inbox/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      requireAuth: true,
    }),
  listBriefs: () => apiFetch<{ briefs: BriefItem[] }>('/api/briefs'),
  listWebCache: () => apiFetch<{ entries: WebCacheEntry[] }>('/api/web-cache'),
  approveWebCache: (id: number) =>
    apiFetch<{ id: number; status: string }>(`/api/web-cache/${String(id)}/approve`, {
      method: 'POST',
      requireAuth: true,
    }),
  deleteWebCache: (id: number) =>
    apiFetch<{ id: number; deleted: boolean }>(`/api/web-cache/${String(id)}`, {
      method: 'DELETE',
      requireAuth: true,
    }),
  listSessions: () => apiFetch<{ sessions: SessionItem[] }>('/api/sessions'),
  getDigest: () => apiFetch<DigestResponse>('/api/automation/digest'),
  getAutomationInsights: () => apiFetch<AutomationInsightsResponse>('/api/automation/insights'),
  listJobs: () => apiFetch<{ jobs: JobItem[] }>('/api/automation/jobs'),
  runJob: (kind: 'drift_check' | 'size_guard' | 'weekly_digest' | 'full_audit') =>
    apiFetch<{ job: JobItem }>('/api/automation/run', {
      method: 'POST',
      body: { kind },
      requireAuth: true,
    }),
  getAiTelemetry: (limit = 25) =>
    apiFetch<AiTelemetryResponse>(`/api/telemetry/ai?limit=${String(limit)}`),
  recordAiUsage: (body: {
    provider?: string;
    model: string;
    source?: string;
    project?: string | null;
    inputTokens: number;
    outputTokens: number;
    latencyMs?: number;
    note?: string;
  }) =>
    apiFetch<{ event: AiUsageEventItem }>('/api/telemetry/ai', {
      method: 'POST',
      body,
      requireAuth: true,
    }),
  pingGemini: (body?: { model?: string; prompt?: string; project?: string }) =>
    apiFetch<{ event: AiUsageEventItem; reply: string }>('/api/telemetry/gemini-ping', {
      method: 'POST',
      body: body ?? {},
      requireAuth: true,
    }),
  listSkills: () => apiFetch<{ skills: SkillCatalogItem[]; skillsDir: string }>('/api/skills'),
};
