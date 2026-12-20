import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

const USD_PER_MILLION_INPUT_TOKENS = 3.0;

export function DashboardPage() {
  const { locale, t } = useI18n();
  const numLocale = locale === 'id' ? 'id-ID' : 'en-US';
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.getDashboard,
  });

  if (query.isLoading) {
    return <div className="animate-pulse text-sm text-zinc-500">{t.loading}</div>;
  }
  if (query.error || !query.data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        {t.errorPrefix} {query.error instanceof Error ? query.error.message : 'Unknown error'}
      </div>
    );
  }

  const d = query.data;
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

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.dashboard.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.dashboard.subtitle}</p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500">{t.dashboard.tokensSaved}</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {d.estimatedTokensSaved.toLocaleString(numLocale)}
          </div>
          <div className="mt-1 text-xs text-zinc-400">{t.estimateNote}</div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500">{t.dashboard.totalPlans}</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">{d.totalPlans}</div>
          <div className="mt-1 text-xs text-zinc-400">Web needed: {d.webNeededCount}</div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500">{t.dashboard.orphanCallRate}</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {d.orphanCallRatePct}%
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {d.orphanCallCount} / {d.totalMcpCalls} MCP calls
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="text-xs font-medium text-zinc-500">{t.dashboard.pendingInbox}</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {d.pendingInboxCount}
          </div>
          <div className="mt-1 text-xs text-zinc-400">Total vault docs: {d.totalDocs}</div>
        </div>
      </div>

      <section className="rounded-xl border border-emerald-200/80 bg-white p-4 dark:border-emerald-900/50 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold">{t.dashboard.roi.title}</h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {t.dashboard.roi.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                {t.dashboard.roi.reductionLabel}
              </div>
              <div className="font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {reductionPct}%
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                {t.dashboard.roi.estCostSaved}
              </div>
              <div className="font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                ${estCostSavedUsd.toFixed(2)}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex justify-between font-mono text-xs text-zinc-500">
            <span>
              {t.dashboard.roi.routedTokens}:{' '}
              <strong className="text-zinc-800 dark:text-zinc-200">
                {d.estimatedTokensUsed.toLocaleString(numLocale)}
              </strong>
            </span>
            <span>
              {t.dashboard.roi.baselineTokens}:{' '}
              <strong className="text-zinc-800 dark:text-zinc-200">
                {d.estimatedBaselineTokens.toLocaleString(numLocale)}
              </strong>
            </span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${String(routedPct)}%` }}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-zinc-400">{t.dashboard.roi.costBasis}</div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">{t.dashboard.levelDistribution}</h2>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.levelDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                <XAxis dataKey="level" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">{t.dashboard.projectFreshness}</h2>
          <div className="mt-3 space-y-2">
            {d.projects.length === 0 ? (
              <p className="text-sm text-zinc-500">{t.projects.empty}</p>
            ) : (
              d.projects.map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between rounded-lg border border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800"
                >
                  <div>
                    <div className="font-medium">{p.name}</div>
                    <div className="font-mono text-xs text-zinc-500">{p.rootPath}</div>
                  </div>
                  <div className="text-right font-mono text-xs text-zinc-500">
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

      <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold">{t.dashboard.recentLogs}</h2>
        {d.recentLogs.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">{t.dashboard.emptyLogs}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800">
                  <th className="py-2 pr-3">Level</th>
                  <th className="py-2 pr-3">Project</th>
                  <th className="py-2 pr-3">Task</th>
                  <th className="py-2 pr-3">Tokens (estimate)</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody>
                {d.recentLogs.map((log) => (
                  <tr key={log.id} className="border-b border-zinc-100 dark:border-zinc-800/60">
                    <td className="py-2 pr-3 font-mono font-semibold">{log.level}</td>
                    <td className="py-2 pr-3 font-mono">{log.project}</td>
                    <td className="py-2 pr-3">{log.taskExcerpt}</td>
                    <td className="py-2 pr-3 font-mono">
                      {log.estTokens} / {log.baselineTokens}
                    </td>
                    <td className="py-2 font-mono text-zinc-500">{log.ts}</td>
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
