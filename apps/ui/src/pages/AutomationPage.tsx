import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function AutomationPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const digestQuery = useQuery({ queryKey: ['digest'], queryFn: api.getDigest });
  const jobsQuery = useQuery({ queryKey: ['jobs'], queryFn: api.listJobs });

  const runMutation = useMutation({
    mutationFn: (kind: 'drift_check' | 'size_guard' | 'weekly_digest') => api.runJob(kind),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['digest'] });
      void qc.invalidateQueries({ queryKey: ['jobs'] });
    },
  });

  const digest = digestQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.automation.title}</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.automation.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('drift_check');
            }}
            className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {t.automation.runDrift}
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('size_guard');
            }}
            className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {t.automation.runSizeGuard}
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => {
              runMutation.mutate('weekly_digest');
            }}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            {t.automation.runDigest}
          </button>
        </div>
      </header>

      {digest && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-xs text-zinc-500">Stale Docs (&gt;90 days)</div>
            <div className="mt-1 font-mono text-2xl font-semibold">{digest.staleDocs.length}</div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-xs text-zinc-500">Size Guard Warnings</div>
            <div className="mt-1 font-mono text-2xl font-semibold">
              {digest.sizeWarnings.length}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-xs text-zinc-500">Doc Drift Findings</div>
            <div className="mt-1 font-mono text-2xl font-semibold">
              {digest.driftFindings.length}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="text-xs text-zinc-500">Stale Dependency Docs</div>
            <div className="mt-1 font-mono text-2xl font-semibold">
              {digest.staleDependencies.length}
            </div>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold">{t.automation.jobsTitle}</h2>
        {(jobsQuery.data?.jobs.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">{t.automation.emptyJobs}</p>
        ) : (
          <div className="mt-3 space-y-2">
            {jobsQuery.data?.jobs.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between rounded-lg border border-zinc-100 px-3 py-2 text-xs dark:border-zinc-800"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">#{job.id}</span>
                  <span className="font-mono">{job.kind}</span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    {job.status}
                  </span>
                </div>
                <span className="font-mono text-zinc-400">{job.finished_at ?? job.started_at}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
