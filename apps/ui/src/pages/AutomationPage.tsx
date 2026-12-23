import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  FileWarning,
  Package,
  Play,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';
import type { HealthStatus, KnowledgeSuggestion } from '../lib/api.js';

type DetailTab = 'suggestions' | 'drift' | 'stale' | 'size' | 'unused' | 'deps';

function statusBadgeMeta(status: HealthStatus) {
  if (status === 'healthy') {
    return {
      label: 'Healthy',
      cls: 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    };
  }
  if (status === 'warning') {
    return {
      label: 'Warning',
      cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200',
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
    };
  }
  return {
    label: 'Critical',
    cls: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200',
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
  };
}

function priorityBadgeClass(priority: KnowledgeSuggestion['priority']): string {
  if (priority === 'high') {
    return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300';
  }
  if (priority === 'medium') {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  }
  return 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300';
}

export function AutomationPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<DetailTab>('suggestions');
  const [expandedJobId, setExpandedJobId] = useState<number | null>(null);

  const insightsQuery = useQuery({
    queryKey: ['automation-insights'],
    queryFn: api.getAutomationInsights,
  });
  const jobsQuery = useQuery({ queryKey: ['jobs'], queryFn: api.listJobs });

  const runMutation = useMutation({
    mutationFn: (kind: 'drift_check' | 'size_guard' | 'weekly_digest' | 'full_audit') =>
      api.runJob(kind),
    onSuccess: (res) => {
      setExpandedJobId(res.job.id);
      void qc.invalidateQueries({ queryKey: ['automation-insights'] });
      void qc.invalidateQueries({ queryKey: ['digest'] });
      void qc.invalidateQueries({ queryKey: ['jobs'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const insights = insightsQuery.data;
  const digest = insights?.digest;
  const health = insights?.health;
  const suggestions = insights?.suggestions ?? [];

  const openSuggestionInKnowledge = (s: KnowledgeSuggestion) => {
    void navigate('/knowledge', {
      state: {
        draftPath: s.suggestedDocPath ?? '',
        ...(s.suggestedTemplate ? { draftMarkdown: s.suggestedTemplate } : {}),
      },
    });
  };

  const tabs: Array<{ id: DetailTab; label: string; count: number }> = [
    { id: 'suggestions', label: t.automation.tabs.suggestions, count: suggestions.length },
    { id: 'drift', label: t.automation.tabs.drift, count: digest?.driftFindings.length ?? 0 },
    { id: 'stale', label: t.automation.tabs.stale, count: digest?.staleDocs.length ?? 0 },
    { id: 'size', label: t.automation.tabs.size, count: digest?.sizeWarnings.length ?? 0 },
    { id: 'unused', label: t.automation.tabs.unused, count: digest?.unusedDocs.length ?? 0 },
    { id: 'deps', label: t.automation.tabs.deps, count: digest?.staleDependencies.length ?? 0 },
  ];

  const badge = health ? statusBadgeMeta(health.status) : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {t.automation.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
            {t.automation.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('drift_check');
            }}
            className="cursor-pointer rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {t.automation.runDrift}
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('size_guard');
            }}
            className="cursor-pointer rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {t.automation.runSizeGuard}
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('weekly_digest');
            }}
            className="cursor-pointer rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {t.automation.runDigest}
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('full_audit');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{t.automation.runFullAudit}</span>
          </button>
        </div>
      </header>

      {insightsQuery.isLoading ? (
        <div className="animate-pulse text-sm text-slate-500">{t.loading}</div>
      ) : (
        health &&
        digest && (
          <>
            <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                    {health.score}
                    <span className="text-sm font-normal text-slate-400">/100</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm font-semibold">
                        {t.automation.healthTitle}
                      </h2>
                      {badge && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}
                        >
                          {badge.icon}
                          <span>{badge.label}</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {health.totalDocs} docs • {health.indexedProjects} project(s) •{' '}
                      {health.pendingInboxCount} pending inbox
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {insights.generatedAt}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {health.factors.map((f) => {
                  const fm = statusBadgeMeta(f.status);
                  return (
                    <div
                      key={f.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-zinc-800 dark:bg-zinc-800/50"
                    >
                      <div className="flex items-center justify-between gap-1 text-xs font-medium text-slate-600 dark:text-zinc-300">
                        <span>{f.label}</span>
                        <span className={`rounded-full border px-1.5 py-0.5 text-[10px] ${fm.cls}`}>
                          {fm.icon}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                        {f.id === 'orphan_calls' ? `${String(f.count)}%` : f.count}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        {f.detail}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-lg border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <div
                className="scroll-container flex gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-2 dark:border-zinc-800"
                role="tablist"
                aria-label="Automation audit details"
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                    }}
                    className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                      activeTab === tab.id
                        ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="scroll-container max-h-96 overflow-y-auto p-4">
                {activeTab === 'suggestions' && (
                  <div className="space-y-3">
                    {suggestions.length === 0 ? (
                      <p className="py-4 text-center text-sm text-slate-500">
                        {t.automation.emptySuggestions}
                      </p>
                    ) : (
                      suggestions.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-800/40"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
                              <span
                                className={`rounded-sm px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${priorityBadgeClass(s.priority)}`}
                              >
                                {s.priority}
                              </span>
                              <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                                {s.title}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-zinc-400">{s.reason}</p>
                            {s.suggestedDocPath && (
                              <div className="font-mono text-[11px] text-slate-500">
                                {s.suggestedDocPath}
                              </div>
                            )}
                          </div>
                          {s.suggestedDocPath && (
                            <button
                              type="button"
                              onClick={() => {
                                openSuggestionInKnowledge(s);
                              }}
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200 dark:hover:bg-teal-900"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              <span>
                                {s.suggestedTemplate
                                  ? t.automation.draftDocButton
                                  : t.automation.openDocButton}
                              </span>
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {activeTab === 'drift' &&
                  (digest.driftFindings.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      No broken code path references found.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {digest.driftFindings.map((f, idx) => (
                        <div
                          key={`${f.docPath}-${f.missingPath}-${String(idx)}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/70 bg-amber-50/40 px-3 py-2 text-xs dark:border-amber-900/60 dark:bg-amber-950/20"
                        >
                          <div className="flex items-center gap-2">
                            <FileWarning className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                            <span className="font-mono font-medium">{f.docPath}</span>
                          </div>
                          <span className="font-mono text-red-700 dark:text-red-400">
                            missing: {f.missingPath}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}

                {activeTab === 'stale' &&
                  (digest.staleDocs.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      All vault documents are fresh.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {digest.staleDocs.map((d) => (
                        <div
                          key={d.path}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-zinc-800"
                        >
                          <div>
                            <div className="font-medium text-slate-900 dark:text-zinc-100">
                              {d.title}
                            </div>
                            <div className="font-mono text-slate-500">{d.path}</div>
                          </div>
                          <div className="flex items-center gap-1 font-mono text-amber-700 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" />
                            <span>
                              {d.daysOld !== null ? `${String(d.daysOld)}d ago` : 'unreviewed'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}

                {activeTab === 'size' &&
                  (digest.sizeWarnings.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      All documents are within line limits.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {digest.sizeWarnings.map((w) => (
                        <div
                          key={w.target}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-zinc-800"
                        >
                          <span className="font-mono font-medium">{w.target}</span>
                          <span className="font-mono text-amber-700 dark:text-amber-400">
                            {w.lineCount} / {w.limit} lines
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}

                {activeTab === 'unused' &&
                  (digest.unusedDocs.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      Every vault document has been used by the router.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {digest.unusedDocs.map((u) => (
                        <div
                          key={u.path}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-zinc-800"
                        >
                          <span className="font-medium">{u.title}</span>
                          <span className="font-mono text-slate-500">{u.path}</span>
                        </div>
                      ))}
                    </div>
                  ))}

                {activeTab === 'deps' &&
                  (digest.staleDependencies.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      No stale dependency docs found.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {digest.staleDependencies.map((dep) => (
                        <div
                          key={`${dep.project}-${dep.name}-${dep.version}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-zinc-800"
                        >
                          <div className="flex items-center gap-2">
                            <Package className="h-3.5 w-3.5 text-slate-500" />
                            <span className="font-mono font-medium">
                              {dep.name}@{dep.version}
                            </span>
                            <span className="text-slate-500">({dep.project})</span>
                          </div>
                          <span className="font-mono text-slate-500">
                            {dep.existingDoc ?? 'missing doc'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            </section>
          </>
        )
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-display text-sm font-semibold">{t.automation.jobsTitle}</h2>
        {(jobsQuery.data?.jobs.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t.automation.emptyJobs}</p>
        ) : (
          <div className="scroll-container mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {jobsQuery.data?.jobs.map((job) => {
              const isExpanded = expandedJobId === job.id;
              return (
                <div
                  key={job.id}
                  className="rounded-lg border border-slate-100 dark:border-zinc-800"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedJobId(isExpanded ? null : job.id);
                    }}
                    className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:hover:bg-zinc-800/50"
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span className="font-mono font-semibold">#{job.id}</span>
                      <span className="font-mono">{job.kind}</span>
                      <span
                        className={`rounded-sm px-1.5 py-0.5 font-medium ${
                          job.status === 'failed'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                            : 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400">
                      {job.finished_at ?? job.started_at}
                    </span>
                  </button>
                  {isExpanded && job.result_json && (
                    <pre className="scroll-container max-h-60 overflow-auto border-t border-slate-100 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                      {(() => {
                        try {
                          return JSON.stringify(JSON.parse(job.result_json), null, 2);
                        } catch {
                          return job.result_json;
                        }
                      })()}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
