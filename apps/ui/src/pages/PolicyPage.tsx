import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function PolicyPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: api.listProjects });
  const [selectedProject, setSelectedProject] = useState('');
  const effectiveProject = selectedProject || projectsQuery.data?.projects[0]?.name || '';

  const policyQuery = useQuery({
    queryKey: ['policy', effectiveProject],
    queryFn: () => api.getPolicy(effectiveProject),
    enabled: Boolean(effectiveProject),
  });

  const [yamlText, setYamlText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [testTask, setTestTask] = useState('');

  useEffect(() => {
    if (policyQuery.data?.yaml !== undefined) {
      setYamlText(policyQuery.data.yaml);
    }
  }, [policyQuery.data?.yaml]);

  const saveMutation = useMutation({
    mutationFn: () => api.savePolicy(effectiveProject, yamlText),
    onSuccess: () => {
      setNotice(t.policy.savedNotice);
      void qc.invalidateQueries({ queryKey: ['policy', effectiveProject] });
    },
  });

  const testMutation = useMutation({
    mutationFn: () =>
      api.simulateRouter({
        project: effectiveProject,
        task: testTask.trim(),
        client: 'antigravity',
      }),
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.policy.title}</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.policy.subtitle}</p>
        </div>
        <select
          value={effectiveProject}
          onChange={(e) => {
            setSelectedProject(e.target.value);
            setNotice(null);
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

      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <textarea
          rows={18}
          value={yamlText}
          onChange={(e) => {
            setYamlText(e.target.value);
            setNotice(null);
          }}
          className="w-full rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
        />

        <div className="flex items-center justify-between gap-3">
          <div>
            {notice && <p className="text-xs text-emerald-600">{notice}</p>}
            {saveMutation.error && (
              <p className="text-xs text-red-600">
                {t.errorPrefix} {saveMutation.error.message}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={!effectiveProject || saveMutation.isPending}
            onClick={() => {
              saveMutation.mutate();
            }}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saveMutation.isPending ? t.saving : t.policy.saveButton}
          </button>
        </div>
      </div>

      <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold">{t.policy.testTitle}</h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={testTask}
            onChange={(e) => {
              setTestTask(e.target.value);
            }}
            placeholder={t.playground.taskPlaceholder}
            className="flex-1 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          />
          <button
            type="button"
            disabled={!effectiveProject || !testTask.trim() || testMutation.isPending}
            onClick={() => {
              testMutation.mutate();
            }}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t.policy.testButton}
          </button>
        </div>
        {testMutation.data && (
          <div className="rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-800">
            <span className="font-mono font-bold">{testMutation.data.plan.level}</span> —{' '}
            {testMutation.data.plan.reason}
          </div>
        )}
      </section>
    </div>
  );
}
