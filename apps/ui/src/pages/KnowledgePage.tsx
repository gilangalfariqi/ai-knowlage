import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MarkdownEditor } from '../components/MarkdownEditor.js';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

const NEW_DOC_TEMPLATE = [
  '---',
  'title: New Document Title',
  'type: convention',
  'tags: [general]',
  'read_when: When working on the related module',
  'status: proposed',
  '---',
  '',
  'TL;DR: Summarize the key rule or decision in 3-5 lines.',
  '',
  '## Details',
  'Write the full guide here.',
  '',
].join('\n');

export function KnowledgePage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [selectedPath, setSelectedPath] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const docsQuery = useQuery({
    queryKey: ['knowledge'],
    queryFn: api.listDocs,
  });

  const loadDoc = async (docPath: string) => {
    setNotice(null);
    const res = await api.getDocRaw(docPath);
    setSelectedPath(res.doc.path);
    setMarkdown(res.rawMarkdown);
  };

  const saveMutation = useMutation({
    mutationFn: () => api.saveDoc(selectedPath.trim(), markdown),
    onSuccess: () => {
      setNotice(t.knowledge.savedNotice);
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: api.reindexVault,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.knowledge.title}</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{t.knowledge.subtitle}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              reindexMutation.mutate();
            }}
            className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {t.knowledge.reindexButton}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPath('conventions/new-doc.md');
              setMarkdown(NEW_DOC_TEMPLATE);
              setNotice(null);
            }}
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t.knowledge.newDocButton}
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          {docsQuery.isLoading ? (
            <p className="text-sm text-zinc-500">{t.loading}</p>
          ) : (docsQuery.data?.docs.length ?? 0) === 0 ? (
            <p className="text-sm text-zinc-500">{t.knowledge.empty}</p>
          ) : (
            docsQuery.data?.docs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => {
                  void loadDoc(doc.path);
                }}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  selectedPath === doc.path
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{doc.title}</span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-zinc-800">
                    {doc.type}
                  </span>
                </div>
                <div className="mt-1 font-mono text-xs text-zinc-500">{doc.path}</div>
                <div className="mt-1 text-xs text-zinc-400">
                  ~{doc.estimatedTokens} token ({t.estimateLabel}) • {doc.readWhen}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={selectedPath}
              onChange={(e) => {
                setSelectedPath(e.target.value);
              }}
              placeholder={t.knowledge.pathLabel}
              className="flex-1 rounded-md border border-zinc-200 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="button"
              disabled={!selectedPath.trim() || saveMutation.isPending}
              onClick={() => {
                saveMutation.mutate();
              }}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saveMutation.isPending ? t.saving : t.knowledge.saveButton}
            </button>
          </div>

          {notice && <p className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
          {saveMutation.error && (
            <p className="text-xs text-red-600">
              {t.errorPrefix} {saveMutation.error.message}
            </p>
          )}

          <MarkdownEditor value={markdown} onChange={setMarkdown} />
        </div>
      </div>
    </div>
  );
}
