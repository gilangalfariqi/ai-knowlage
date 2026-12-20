import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function SessionsPage() {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ['sessions'],
    queryFn: api.listSessions,
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.sessions.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.sessions.subtitle}</p>
      </header>

      {query.isLoading ? (
        <p className="text-sm text-zinc-500">{t.loading}</p>
      ) : (query.data?.sessions.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {t.sessions.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {query.data?.sessions.map((s) => (
            <div
              key={s.id}
              className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {s.level}
                  </span>
                  <span className="font-mono text-xs text-zinc-500">{s.project}</span>
                  {s.planId && <span className="font-mono text-xs text-zinc-400">{s.planId}</span>}
                  {s.escalatedFrom && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      escalated from {s.escalatedFrom}
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs text-zinc-400">{s.ts}</span>
              </div>

              <div className="text-sm">{s.taskExcerpt}</div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                <span className="font-mono">
                  Tokens ({t.estimateLabel}): {s.estTokens} / baseline {s.baselineTokens}
                </span>
                <span>Linked MCP calls: {s.linkedMcpCalls.length}</span>
              </div>

              {s.linkedMcpCalls.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {s.linkedMcpCalls.map((c, idx) => (
                    <span
                      key={`${c.tool}-${String(idx)}`}
                      className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      {c.tool} (~{c.estTokensOut}t)
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
