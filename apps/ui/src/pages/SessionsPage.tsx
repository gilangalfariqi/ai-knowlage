import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

const LEVEL_FILTERS = ['ALL', 'L0', 'L1', 'L2', 'L3', 'L4', 'ESCALATED'] as const;

export function SessionsPage() {
  const { t } = useI18n();
  const [queryText, setQueryText] = useState('');
  const [levelFilter, setLevelFilter] = useState<(typeof LEVEL_FILTERS)[number]>('ALL');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const query = useQuery({
    queryKey: ['sessions'],
    queryFn: api.listSessions,
  });

  const filteredSessions = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return (query.data?.sessions ?? []).filter((s) => {
      if (levelFilter === 'ESCALATED' && !s.escalatedFrom) return false;
      if (levelFilter !== 'ALL' && levelFilter !== 'ESCALATED' && s.level !== levelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.taskExcerpt.toLowerCase().includes(q) ||
        s.project.toLowerCase().includes(q) ||
        (s.planId?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query.data, queryText, levelFilter]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          {t.sessions.title}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
          {t.sessions.subtitle}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value);
            }}
            aria-label="Search sessions"
            placeholder="Filter by task, project, or plan_id..."
            className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <div className="scroll-container flex gap-1 overflow-x-auto pb-1">
          {LEVEL_FILTERS.map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => {
                setLevelFilter(lv);
              }}
              className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                levelFilter === lv
                  ? 'bg-teal-700 text-white dark:bg-teal-600'
                  : 'bg-slate-200/70 text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              {lv}
            </button>
          ))}
        </div>
      </div>

      {query.isLoading ? (
        <p className="text-sm text-slate-500">{t.loading}</p>
      ) : filteredSessions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-zinc-700">
          {t.sessions.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((s) => {
            const isExpanded = expandedId === s.id;
            return (
              <div
                key={s.id}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  onClick={() => {
                    setExpandedId(isExpanded ? null : s.id);
                  }}
                  className="w-full cursor-pointer space-y-2 p-4 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:hover:bg-zinc-800/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span className="rounded-sm bg-teal-700 px-2 py-0.5 font-mono text-xs font-bold text-white dark:bg-teal-600">
                        {s.level}
                      </span>
                      <span className="font-mono text-xs text-slate-600 dark:text-zinc-300">
                        {s.project}
                      </span>
                      {s.planId && (
                        <span className="font-mono text-xs text-slate-400">{s.planId}</span>
                      )}
                      {s.escalatedFrom && (
                        <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          escalated from {s.escalatedFrom}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-xs text-slate-400">{s.ts}</span>
                  </div>

                  <div className="text-sm text-slate-900 dark:text-zinc-100">{s.taskExcerpt}</div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                    <span className="font-mono tabular-nums">
                      Tokens ({t.estimateLabel}): {s.estTokens} / baseline {s.baselineTokens}
                    </span>
                    <span>Linked MCP calls: {s.linkedMcpCalls.length}</span>
                  </div>
                </button>

                {isExpanded && s.linkedMcpCalls.length > 0 && (
                  <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex flex-wrap gap-1.5">
                      {s.linkedMcpCalls.map((c, idx) => (
                        <span
                          key={`${c.tool}-${String(idx)}`}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] dark:border-zinc-700 dark:bg-zinc-900"
                        >
                          {c.tool} (~{c.estTokensOut}t) • {c.ts}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
