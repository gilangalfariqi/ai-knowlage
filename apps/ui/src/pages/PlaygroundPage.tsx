import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

export function PlaygroundPage() {
  const { t } = useI18n();
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: api.listProjects,
  });

  const [project, setProject] = useState('');
  const [client, setClient] = useState('antigravity');
  const [task, setTask] = useState('');
  const [filesHint, setFilesHint] = useState('');
  const [traceHint, setTraceHint] = useState('');

  const effectiveProject = project || projectsQuery.data?.projects[0]?.name || '';

  const simMutation = useMutation({
    mutationFn: () => {
      const files = filesHint
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const hints =
        files.length > 0 || traceHint.trim().length > 0
          ? {
              ...(files.length > 0 ? { files } : {}),
              ...(traceHint.trim().length > 0 ? { stack_trace: traceHint.trim() } : {}),
            }
          : undefined;

      return api.simulateRouter({
        task: task.trim(),
        project: effectiveProject,
        client,
        ...(hints ? { hints } : {}),
      });
    },
  });

  const plan = simMutation.data?.plan;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.playground.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.playground.subtitle}</p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (effectiveProject && task.trim()) {
              simMutation.mutate();
            }
          }}
          className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pg-project" className="block text-xs font-medium text-zinc-500">
                {t.playground.projectLabel}
              </label>
              <select
                id="pg-project"
                value={effectiveProject}
                onChange={(e) => {
                  setProject(e.target.value);
                }}
                className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
              >
                {projectsQuery.data?.projects.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pg-client" className="block text-xs font-medium text-zinc-500">
                {t.playground.clientLabel}
              </label>
              <select
                id="pg-client"
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                }}
                className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
              >
                <option value="antigravity">antigravity (20k)</option>
                <option value="claude-desktop">claude-desktop (8k)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pg-task" className="block text-xs font-medium text-zinc-500">
              {t.playground.taskLabel}
            </label>
            <textarea
              id="pg-task"
              rows={4}
              required
              value={task}
              onChange={(e) => {
                setTask(e.target.value);
              }}
              placeholder={t.playground.taskPlaceholder}
              className="mt-1 w-full rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>

          <div>
            <label htmlFor="pg-files" className="block text-xs font-medium text-zinc-500">
              {t.playground.filesHintLabel}
            </label>
            <input
              id="pg-files"
              type="text"
              value={filesHint}
              onChange={(e) => {
                setFilesHint(e.target.value);
              }}
              placeholder="src/lib/currency.ts, src/features/checkout/checkout.ts"
              className="mt-1 w-full rounded-md border border-zinc-200 px-3 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>

          <div>
            <label htmlFor="pg-trace" className="block text-xs font-medium text-zinc-500">
              {t.playground.traceHintLabel}
            </label>
            <textarea
              id="pg-trace"
              rows={2}
              value={traceHint}
              onChange={(e) => {
                setTraceHint(e.target.value);
              }}
              className="mt-1 w-full rounded-md border border-zinc-200 px-3 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>

          <button
            type="submit"
            disabled={!effectiveProject || !task.trim() || simMutation.isPending}
            className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {simMutation.isPending ? t.playground.runningButton : t.playground.runButton}
          </button>

          {simMutation.error && (
            <p className="text-xs text-red-600">
              {t.errorPrefix} {simMutation.error.message}
            </p>
          )}
        </form>

        <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          {!plan ? (
            <p className="text-sm text-zinc-500">{t.playground.emptyResult}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    data-testid="plan-level"
                    className="rounded-md bg-zinc-900 px-2.5 py-1 font-mono text-sm font-bold text-white dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {plan.level}
                  </span>
                  <span className="font-mono text-xs text-zinc-500">{plan.plan_id}</span>
                </div>
                <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                  ~{plan.estimated_tokens} / {plan.budget_tokens} token ({t.estimateLabel})
                </span>
              </div>

              {plan.needs_confirmation && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  {t.playground.confirmBanner}
                </div>
              )}

              <div className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/70">
                <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {t.playground.whyTitle}
                </div>
                <p data-testid="plan-reason" className="mt-1 text-sm">
                  {plan.reason}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {t.playground.readListTitle} ({plan.read.length})
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {plan.read.map((item) => (
                    <li
                      key={item.path}
                      className="rounded border border-zinc-100 px-2.5 py-1.5 text-xs dark:border-zinc-800"
                    >
                      <span className="font-mono font-medium">{item.path}</span>{' '}
                      <span className="font-mono text-zinc-400">
                        {item.ranges.map((r) => `L${String(r[0])}-${String(r[1])}`).join(', ')}
                      </span>
                      <div className="text-zinc-500">{item.why}</div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {t.playground.knowledgeListTitle} ({plan.knowledge.length})
                </h3>
                <ul className="mt-2 space-y-1">
                  {plan.knowledge.map((k) => (
                    <li key={`${k.doc}-${k.section ?? ''}`} className="font-mono text-xs">
                      {k.doc} {k.section ? `#${k.section}` : ''} —{' '}
                      <span className="font-sans text-zinc-500">{k.why}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                <span className="font-semibold">{t.playground.webDecisionTitle}: </span>
                <span>
                  {plan.web.needed ? t.playground.webNeededYes : t.playground.webNeededNo}
                </span>
                {plan.web.reason && <div className="mt-1 text-zinc-500">{plan.web.reason}</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
