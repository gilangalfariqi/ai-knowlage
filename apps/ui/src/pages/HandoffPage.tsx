import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';
import type { InboxItem } from '../lib/api.js';

export function HandoffPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');

  const inboxQuery = useQuery({
    queryKey: ['inbox', 'pending_review'],
    queryFn: () => api.listInbox('pending_review'),
  });

  const briefsQuery = useQuery({
    queryKey: ['briefs'],
    queryFn: api.listBriefs,
  });

  const approveMutation = useMutation({
    mutationFn: (params: { id: string; title?: string; body_md?: string }) =>
      api.approveInbox(params.id, {
        ...(params.title !== undefined ? { title: params.title } : {}),
        ...(params.body_md !== undefined ? { body_md: params.body_md } : {}),
      }),
    onSuccess: () => {
      setEditingId(null);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      void qc.invalidateQueries({ queryKey: ['briefs'] });
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => api.rejectInbox(id),
    onSuccess: () => {
      setEditingId(null);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const startEdit = (item: InboxItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditBody(item.body_md);
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t.handoff.title}</h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.handoff.subtitle}</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t.handoff.inboxTab}</h2>
        {inboxQuery.isLoading ? (
          <p className="text-sm text-zinc-500">{t.loading}</p>
        ) : (inboxQuery.data?.items.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            {t.handoff.emptyInbox}
          </div>
        ) : (
          inboxQuery.data?.items.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                data-testid={`inbox-item-${item.id}`}
                className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      {item.item_type}
                    </span>
                    {item.project && (
                      <span className="font-mono text-xs text-zinc-500">{item.project}</span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-400">{item.created_at}</span>
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      aria-label={t.handoff.editTitleLabel}
                      value={editTitle}
                      onChange={(e) => {
                        setEditTitle(e.target.value);
                      }}
                      className="w-full rounded-md border border-zinc-200 px-3 py-1.5 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-800"
                    />
                    <textarea
                      rows={5}
                      aria-label={t.handoff.editBodyLabel}
                      value={editBody}
                      onChange={(e) => {
                        setEditBody(e.target.value);
                      }}
                      className="w-full rounded-md border border-zinc-200 px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-800"
                    />
                  </div>
                ) : (
                  <>
                    <h3 className="text-base font-semibold">{item.title}</h3>
                    <pre className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 font-mono text-xs dark:bg-zinc-800">
                      {item.body_md}
                    </pre>
                  </>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={approveMutation.isPending}
                    onClick={() => {
                      approveMutation.mutate(
                        isEditing
                          ? { id: item.id, title: editTitle, body_md: editBody }
                          : { id: item.id },
                      );
                    }}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {t.handoff.approveButton}
                  </button>
                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={() => {
                        startEdit(item);
                      }}
                      className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      Edit
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                      }}
                      className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium dark:border-zinc-700"
                    >
                      {t.cancel}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={rejectMutation.isPending}
                    onClick={() => {
                      rejectMutation.mutate(item.id);
                    }}
                    className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950"
                  >
                    {t.handoff.rejectButton}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t.handoff.briefsTab}</h2>
        {(briefsQuery.data?.briefs.length ?? 0) === 0 ? (
          <p className="text-sm text-zinc-500">{t.handoff.emptyBriefs}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {briefsQuery.data?.briefs.map((brief) => (
              <div
                key={brief.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="font-mono">{brief.project}</span>
                  <span className="font-mono">{brief.id}</span>
                </div>
                <h3 className="mt-1 font-semibold">{brief.title}</h3>
                <p className="mt-1 line-clamp-3 text-xs text-zinc-500">{brief.body_md}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
