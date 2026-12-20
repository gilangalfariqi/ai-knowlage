import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function AdapterHealthPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: api.listProjects });
  const [selectedProject, setSelectedProject] = useState('');
  const effectiveProject = selectedProject || projectsQuery.data?.projects[0]?.name || '';
  const [notice, setNotice] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ['adapter-health', effectiveProject],
    queryFn: () => api.getAdapterHealth(effectiveProject),
    enabled: Boolean(effectiveProject),
  });

  const previewMutation = useMutation({
    mutationFn: () => api.previewAdapters(effectiveProject),
  });

  const applyMutation = useMutation({
    mutationFn: () => api.applyAdapters(effectiveProject),
    onSuccess: () => {
      setNotice(t.adapterHealth.appliedNotice);
      void qc.invalidateQueries({ queryKey: ['adapter-health', effectiveProject] });
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.adapterHealth.title}</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {t.adapterHealth.subtitle}
          </p>
        </div>
        <select
          value={effectiveProject}
          onChange={(e) => {
            setSelectedProject(e.target.value);
            setNotice(null);
            previewMutation.reset();
          }}
          className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          {projectsQuery.data?.projects.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </header>

      <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="text-xs font-medium text-zinc-500">{t.adapterHealth.mcpEndpointLabel}</div>
        <div className="mt-1 font-mono text-sm text-emerald-600 dark:text-emerald-400">
          http://127.0.0.1:4317/mcp
        </div>
      </div>

      {healthQuery.data && (
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          {healthQuery.data.checks.map((chk) => (
            <div
              key={chk.relPath}
              className="flex items-center justify-between rounded-lg border border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800"
            >
              <div>
                <div className="font-medium">{chk.name}</div>
                <div className="font-mono text-xs text-zinc-500">{chk.relPath}</div>
              </div>
              <div className="text-right">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                    chk.ok
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  }`}
                >
                  {chk.ok ? t.status.healthy : t.status.needsAttention}
                </span>
                <div className="mt-0.5 text-xs text-zinc-500">{chk.detail}</div>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap gap-2 pt-3">
            <button
              type="button"
              disabled={!effectiveProject || previewMutation.isPending}
              onClick={() => {
                previewMutation.mutate();
              }}
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              {t.adapterHealth.previewDiffButton}
            </button>
            <button
              type="button"
              disabled={!effectiveProject || applyMutation.isPending}
              onClick={() => {
                applyMutation.mutate();
              }}
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {t.adapterHealth.applyButton}
            </button>
          </div>
          {notice && <p className="text-xs text-emerald-600">{notice}</p>}
        </div>
      )}

      {previewMutation.data && (
        <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold">Preview Diff</h2>
          {previewMutation.data.files.map((f) => (
            <div key={f.relPath}>
              <div className="font-mono text-xs font-semibold">
                {f.relPath} ({f.changed ? 'changed' : 'unchanged'})
              </div>
              <pre className="mt-1 max-h-60 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs text-zinc-100">
                {f.diff}
              </pre>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
