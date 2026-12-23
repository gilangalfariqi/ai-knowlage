import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  PlusCircle,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

const USD_PER_MILLION_INPUT_TOKENS = 3.0;

export function DashboardPage() {
  const { locale, t } = useI18n();
  const qc = useQueryClient();
  const numLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const [logOpen, setLogOpen] = useState(false);
  const [logModel, setLogModel] = useState('gemini-2.5-flash');
  const [logInputTokens, setLogInputTokens] = useState('1200');
  const [logOutputTokens, setLogOutputTokens] = useState('350');
  const [logNote, setLogNote] = useState('');
  const [telemetryFeedback, setTelemetryFeedback] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.getDashboard,
    refetchInterval: 5_000,
  });
  const insightsQuery = useQuery({
    queryKey: ['automation-insights'],
    queryFn: api.getAutomationInsights,
    staleTime: 30_000,
  });
  const aiTelemetryQuery = useQuery({
    queryKey: ['ai-telemetry'],
    queryFn: () => api.getAiTelemetry(15),
    refetchInterval: 5_000,
  });

  const pingMutation = useMutation({
    mutationFn: () => api.pingGemini({ model: logModel }),
    onSuccess: (res) => {
      setTelemetryFeedback(
        `Gemini ping OK (${res.event.model}: ${String(res.event.totalTokens)} tokens, ${String(res.event.latencyMs)}ms)`,
      );
      void qc.invalidateQueries({ queryKey: ['ai-telemetry'] });
    },
    onError: (err) => {
      setTelemetryFeedback(err instanceof Error ? err.message : 'Gemini ping failed');
    },
  });

  const recordUsageMutation = useMutation({
    mutationFn: () =>
      api.recordAiUsage({
        provider: logModel.toLowerCase().includes('claude') ? 'anthropic' : 'gemini',
        model: logModel.trim() || 'gemini-2.5-flash',
        source: 'antigravity',
        inputTokens: Math.max(0, Number.parseInt(logInputTokens, 10) || 0),
        outputTokens: Math.max(0, Number.parseInt(logOutputTokens, 10) || 0),
        note: logNote.trim() || 'Manual session log',
      }),
    onSuccess: (res) => {
      setTelemetryFeedback(
        `Logged ${res.event.model}: ${String(res.event.totalTokens)} tokens ($${res.event.estCostUsd.toFixed(4)})`,
      );
      setLogOpen(false);
      setLogNote('');
      void qc.invalidateQueries({ queryKey: ['ai-telemetry'] });
    },
  });

  if (query.isLoading) {
    return <div className="animate-pulse text-sm text-slate-500">{t.loading}</div>;
  }
  if (query.error || !query.data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        {t.errorPrefix} {query.error instanceof Error ? query.error.message : 'Unknown error'}
      </div>
    );
  }

  const d = query.data;
  const health = insightsQuery.data?.health;
  const aiTelemetry = aiTelemetryQuery.data;
  const hasAiTelemetry = Boolean(aiTelemetry && Array.isArray(aiTelemetry.byModel));
  const reductionPct =
    d.estimatedBaselineTokens > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((d.estimatedTokensSaved / d.estimatedBaselineTokens) * 100)),
        )
      : 0;
  const routedPct =
    d.estimatedBaselineTokens > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((d.estimatedTokensUsed / d.estimatedBaselineTokens) * 100)),
        )
      : 0;
  const estCostSavedUsd = (d.estimatedTokensSaved / 1_000_000) * USD_PER_MILLION_INPUT_TOKENS;

  const healthBadge =
    health?.status === 'healthy'
      ? {
          label: t.status.healthy,
          cls: 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        }
      : health?.status === 'warning'
        ? {
            label: t.status.needsAttention,
            cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
            icon: <AlertTriangle className="h-3.5 w-3.5" />,
          }
        : {
            label: 'Critical',
            cls: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
            icon: <ShieldAlert className="h-3.5 w-3.5" />,
          };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-100">
            {t.dashboard.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
            {t.dashboard.subtitle}
          </p>
        </div>
        <Link
          to="/automation"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:border-teal-600/50 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-teal-500"
        >
          <span>{t.dashboard.openAutomation}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            {t.dashboard.tokensSaved}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-teal-700 dark:text-teal-400">
            {d.estimatedTokensSaved.toLocaleString(numLocale)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{t.estimateNote}</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            {t.dashboard.totalPlans}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">{d.totalPlans}</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Web needed: {d.webNeededCount}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            {t.dashboard.orphanCallRate}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {d.orphanCallRatePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {d.orphanCallCount} / {d.totalMcpCalls} MCP calls
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            {t.dashboard.pendingInbox}
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {d.pendingInboxCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Total vault docs: {d.totalDocs}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="rounded-lg border border-teal-200/80 bg-white p-4 lg:col-span-2 dark:border-teal-900/60 dark:bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold">{t.dashboard.roi.title}</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {t.dashboard.roi.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-6">
              <div className="text-right">
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  {t.dashboard.roi.reductionLabel}
                </div>
                <div className="font-mono text-xl font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                  {reductionPct}%
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                  {t.dashboard.roi.estCostSaved}
                </div>
                <div className="font-mono text-xl font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                  ${estCostSavedUsd.toFixed(2)}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap justify-between gap-2 font-mono text-xs text-slate-500 dark:text-zinc-400">
              <span>
                {t.dashboard.roi.routedTokens}:{' '}
                <strong className="text-slate-900 dark:text-zinc-100">
                  {d.estimatedTokensUsed.toLocaleString(numLocale)}
                </strong>
              </span>
              <span>
                {t.dashboard.roi.baselineTokens}:{' '}
                <strong className="text-slate-900 dark:text-zinc-100">
                  {d.estimatedBaselineTokens.toLocaleString(numLocale)}
                </strong>
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-300 dark:bg-teal-500"
                style={{ width: `${String(routedPct)}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
              {t.dashboard.roi.costBasis}
            </div>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-1.5 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>{t.dashboard.healthTitle}</span>
              </h2>
              {health && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${healthBadge.cls}`}
                >
                  {healthBadge.icon}
                  <span>{healthBadge.label}</span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              {t.dashboard.healthSubtitle}
            </p>
          </div>

          <div className="mt-4 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
              {health ? health.score : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-zinc-400">/ 100</span>
          </div>

          {insightsQuery.data && Array.isArray(insightsQuery.data.suggestions) && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-600 dark:border-zinc-800 dark:text-zinc-400">
              <span>{insightsQuery.data.suggestions.length} action item(s)</span>
              <Link
                to="/automation"
                className="font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Inspect →
              </Link>
            </div>
          )}
        </section>
      </div>

      {hasAiTelemetry && aiTelemetry && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display flex items-center gap-1.5 text-sm font-semibold">
                  <Cpu className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>{t.dashboard.geminiTitle}</span>
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200">
                  <Radio className="h-3 w-3" />
                  <span>
                    {aiTelemetry.geminiConfigured
                      ? t.dashboard.geminiConfigured
                      : t.dashboard.geminiNotConfigured}
                  </span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                {t.dashboard.geminiSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setLogOpen((prev) => !prev);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span>{t.dashboard.logUsageButton}</span>
              </button>
              {aiTelemetry.geminiConfigured && (
                <button
                  type="button"
                  disabled={pingMutation.isPending}
                  onClick={() => {
                    pingMutation.mutate();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>{t.dashboard.pingGeminiButton}</span>
                </button>
              )}
            </div>
          </div>

          {telemetryFeedback && (
            <div
              role="status"
              className="mt-3 rounded-md border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200"
            >
              {telemetryFeedback}
            </div>
          )}

          {logOpen && (
            <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-800/50">
              <input
                type="text"
                value={logModel}
                onChange={(e) => {
                  setLogModel(e.target.value);
                }}
                aria-label="Model name"
                placeholder="gemini-2.5-flash"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-zinc-700 dark:bg-zinc-900"
              />
              <input
                type="number"
                min={0}
                value={logInputTokens}
                onChange={(e) => {
                  setLogInputTokens(e.target.value);
                }}
                aria-label="Input tokens"
                placeholder="Input tokens"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-zinc-700 dark:bg-zinc-900"
              />
              <input
                type="number"
                min={0}
                value={logOutputTokens}
                onChange={(e) => {
                  setLogOutputTokens(e.target.value);
                }}
                aria-label="Output tokens"
                placeholder="Output tokens"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs outline-none focus:border-teal-600 dark:border-zinc-700 dark:bg-zinc-900"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={logNote}
                  onChange={(e) => {
                    setLogNote(e.target.value);
                  }}
                  aria-label="Session note"
                  placeholder="Note (optional)"
                  className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600 dark:border-zinc-700 dark:bg-zinc-900"
                />
                <button
                  type="button"
                  disabled={recordUsageMutation.isPending}
                  onClick={() => {
                    recordUsageMutation.mutate();
                  }}
                  className="shrink-0 cursor-pointer rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 dark:bg-teal-600"
                >
                  {t.save}
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Active Model
              </div>
              <div className="mt-1 truncate font-mono text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {aiTelemetry.activeModel ?? 'Antigravity MCP'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Tracked AI Tokens
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                {aiTelemetry.totalTokens.toLocaleString(numLocale)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                In / Out Split
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                {aiTelemetry.totalInputTokens.toLocaleString(numLocale)} /{' '}
                {aiTelemetry.totalOutputTokens.toLocaleString(numLocale)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Est. Tracked Cost
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                ${aiTelemetry.totalEstCostUsd.toFixed(4)}
              </div>
            </div>
          </div>

          {aiTelemetry.byModel.length > 0 && (
            <div className="scroll-container mt-3 max-h-48 overflow-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="py-1.5 pr-3">Model</th>
                    <th className="py-1.5 pr-3">Calls</th>
                    <th className="py-1.5 pr-3">Total Tokens</th>
                    <th className="py-1.5 pr-3">Avg Latency</th>
                    <th className="py-1.5">Est. Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {aiTelemetry.byModel.map((m) => (
                    <tr
                      key={`${m.provider}:${m.model}`}
                      className="border-b border-slate-100 dark:border-zinc-800/60"
                    >
                      <td className="py-1.5 pr-3 font-mono font-medium">{m.model}</td>
                      <td className="py-1.5 pr-3 font-mono tabular-nums">{m.calls}</td>
                      <td className="py-1.5 pr-3 font-mono tabular-nums">
                        {m.totalTokens.toLocaleString(numLocale)}
                      </td>
                      <td className="py-1.5 pr-3 font-mono tabular-nums">{m.avgLatencyMs}ms</td>
                      <td className="py-1.5 font-mono tabular-nums">${m.estCostUsd.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-display text-sm font-semibold">{t.dashboard.levelDistribution}</h2>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.levelDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="level" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="font-display text-sm font-semibold">{t.dashboard.projectFreshness}</h2>
          <div className="scroll-container mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
            {d.projects.length === 0 ? (
              <p className="text-sm text-slate-500">{t.projects.empty}</p>
            ) : (
              d.projects.map((p) => (
                <div
                  key={p.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm dark:border-zinc-800"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{p.name}</div>
                    <div className="truncate font-mono text-xs text-slate-500 dark:text-zinc-400">
                      {p.rootPath}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-xs text-slate-500 dark:text-zinc-400">
                    <div>
                      {p.fileCount} files • {p.symbolCount} symbols
                    </div>
                    <div>{p.lastIndexedAt ?? 'not indexed yet'}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-display text-sm font-semibold">{t.dashboard.recentLogs}</h2>
        {d.recentLogs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t.dashboard.emptyLogs}</p>
        ) : (
          <div className="scroll-container mt-3 max-h-80 overflow-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-zinc-900">
                <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2 pr-3">Level</th>
                  <th className="py-2 pr-3">Project</th>
                  <th className="py-2 pr-3">Task</th>
                  <th className="py-2 pr-3">Tokens (estimate)</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody>
                {d.recentLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-slate-100 transition-colors hover:bg-slate-50 dark:border-zinc-800/60 dark:hover:bg-zinc-800/40"
                  >
                    <td className="py-2 pr-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                      {log.level}
                    </td>
                    <td className="py-2 pr-3 font-mono">{log.project}</td>
                    <td className="max-w-xs truncate py-2 pr-3">{log.taskExcerpt}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums">
                      {log.estTokens} / {log.baselineTokens}
                    </td>
                    <td className="whitespace-nowrap py-2 font-mono text-slate-500 dark:text-zinc-400">
                      {log.ts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
