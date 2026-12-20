import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function ProjectsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [rootPath, setRootPath] = useState('');
  const [selectedProject, setSelectedProject] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: api.listProjects,
  });

  const repoMapQuery = useQuery({
    queryKey: ['repo-map', selectedProject],
    queryFn: () => api.getRepoMap(selectedProject ?? ''),
    enabled: Boolean(selectedProject),
  });

  const addMutation = useMutation({
    mutationFn: () =>
      api.addProject({
        ...(name.trim() ? { name: name.trim() } : {}),
        rootPath: rootPath.trim(),
      }),
    onSuccess: () => {
      setName('');
      setRootPath('');
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: (projName: string) => api.reindexProject(projName),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void qc.invalidateQueries({ queryKey: ['repo-map', selectedProject] });
    },
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.projects.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.projects.subtitle}</p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (rootPath.trim()) {
            addMutation.mutate();
          }
        }}
        className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          placeholder={t.projects.nameLabel}
          className="rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
        />
        <input
          type="text"
          required
          value={rootPath}
          onChange={(e) => {
            setRootPath(e.target.value);
          }}
          placeholder={t.projects.pathLabel}
          className="rounded-md border border-zinc-200 px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-800"
        />
        <button
          type="submit"
          disabled={addMutation.isPending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {addMutation.isPending ? t.saving : t.projects.addButton}
        </button>
        {addMutation.error && (
          <p className="text-xs text-red-600 sm:col-span-3">
            {t.errorPrefix} {addMutation.error.message}
          </p>
        )}
      </form>

      <div className="space-y-3">
        {projectsQuery.isLoading ? (
          <p className="text-sm text-zinc-500">{t.loading}</p>
        ) : (projectsQuery.data?.projects.length ?? 0) === 0 ? (
          <p className="text-sm text-zinc-500">{t.projects.empty}</p>
        ) : (
          projectsQuery.data?.projects.map((proj) => (
            <div
              key={proj.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div>
                <div className="font-semibold">{proj.name}</div>
                <div className="font-mono text-xs text-zinc-500">{proj.root_path}</div>
                <div className="mt-1 text-xs text-zinc-400">
                  Last indexed: {proj.last_indexed_at ?? 'never'}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    reindexMutation.mutate(proj.name);
                  }}
                  className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {t.projects.reindexButton}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProject(proj.name);
                  }}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  {t.projects.viewRepoMap}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {selectedProject && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {t.projects.repoMapTitle} — <span className="font-mono">{selectedProject}</span>
            </h2>
            {repoMapQuery.data && (
              <span className="font-mono text-xs text-zinc-500">
                {repoMapQuery.data.includedFiles}/{repoMapQuery.data.totalFiles} files • ~
                {repoMapQuery.data.estimatedTokens} tokens ({t.estimateLabel})
              </span>
            )}
          </div>
          <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-zinc-950 p-3 font-mono text-xs text-zinc-100">
            {repoMapQuery.isLoading ? t.loading : (repoMapQuery.data?.map ?? '')}
          </pre>
        </section>
      )}
    </div>
  );
}
