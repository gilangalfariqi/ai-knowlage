import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function WebCachePage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['web-cache'],
    queryFn: api.listWebCache,
  });

  const approveMutation = useMutation({
    mutationFn: (id: number) => api.approveWebCache(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['web-cache'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteWebCache(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['web-cache'] });
    },
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.webCache.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.webCache.subtitle}</p>
      </header>

      {query.isLoading ? (
        <p className="text-sm text-zinc-500">{t.loading}</p>
      ) : (query.data?.entries.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {t.webCache.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {query.data?.entries.map((entry) => (
            <div
              key={entry.id}
              className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-xs font-medium ${
                      entry.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {entry.status === 'approved'
                      ? t.webCache.approvedBadge
                      : t.webCache.untrustedBadge}
                  </span>
                  <span className="font-semibold">{entry.title}</span>
                </div>
                <span className="font-mono text-xs text-zinc-400">exp: {entry.expires_at}</span>
              </div>
              <div className="font-mono text-xs text-zinc-500">{entry.url}</div>
              <p className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-800">
                {entry.summary}
              </p>
              <div className="flex gap-2">
                {entry.status !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => {
                      approveMutation.mutate(entry.id);
                    }}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    {t.webCache.approveButton}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    deleteMutation.mutate(entry.id);
                  }}
                  className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950"
                >
                  {t.webCache.deleteButton}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
