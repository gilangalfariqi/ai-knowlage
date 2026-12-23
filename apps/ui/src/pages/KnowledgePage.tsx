import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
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

interface KnowledgeLocationState {
  draftPath?: string;
  draftMarkdown?: string;
}

export function KnowledgePage() {
  const { t } = useI18n();
  const location = useLocation();
  const qc = useQueryClient();
  const [selectedPath, setSelectedPath] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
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

  useEffect(() => {
    const state = location.state as KnowledgeLocationState | null;
    if (!state?.draftPath) return;
    if (state.draftMarkdown) {
      setSelectedPath(state.draftPath);
      setMarkdown(state.draftMarkdown);
      setNotice('Draft template loaded from AI suggestion.');
    } else {
      void loadDoc(state.draftPath).catch(() => {
        setSelectedPath(state.draftPath ?? '');
      });
    }
  }, [location.state]);

  const docTypes = useMemo(() => {
    const set = new Set<string>();
    for (const d of docsQuery.data?.docs ?? []) {
      set.add(d.type);
    }
    return ['all', ...Array.from(set).sort()];
  }, [docsQuery.data]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (docsQuery.data?.docs ?? []).filter((doc) => {
      if (typeFilter !== 'all' && doc.type !== typeFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.path.toLowerCase().includes(q) ||
        doc.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        doc.readWhen.toLowerCase().includes(q)
      );
    });
  }, [docsQuery.data, searchQuery, typeFilter]);

  const saveMutation = useMutation({
    mutationFn: () => api.saveDoc(selectedPath.trim(), markdown),
    onSuccess: () => {
      setNotice(t.knowledge.savedNotice);
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['automation-insights'] });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: api.reindexVault,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
      void qc.invalidateQueries({ queryKey: ['automation-insights'] });
    },
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {t.knowledge.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
            {t.knowledge.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              reindexMutation.mutate();
            }}
            className="cursor-pointer rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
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
            className="cursor-pointer rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {t.knowledge.newDocButton}
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
              }}
              aria-label="Filter knowledge documents"
              placeholder="Search title, tag, or path..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>

          <div className="scroll-container mt-2 flex gap-1 overflow-x-auto pb-1">
            {docTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setTypeFilter(type);
                }}
                className={`shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  typeFilter === type
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <div className="scroll-container mt-2 max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {docsQuery.isLoading ? (
              <p className="p-2 text-sm text-slate-500">{t.loading}</p>
            ) : filteredDocs.length === 0 ? (
              <p className="p-2 text-sm text-slate-500">{t.knowledge.empty}</p>
            ) : (
              filteredDocs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    void loadDoc(doc.path);
                  }}
                  className={`w-full cursor-pointer rounded-lg border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    selectedPath === doc.path
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/35'
                      : 'border-slate-100 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                      {doc.title}
                    </span>
                    <span className="shrink-0 rounded-sm bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-zinc-800">
                      {doc.type}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-zinc-400">
                    {doc.path}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      {doc.status === 'active' || doc.status === 'approved' ? (
                        <CheckCircle2 className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                      ) : (
                        <Clock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>{doc.status}</span>
                    </span>
                    <span>•</span>
                    <span>
                      ~{doc.estimatedTokens} token ({t.estimateLabel})
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={selectedPath}
              onChange={(e) => {
                setSelectedPath(e.target.value);
              }}
              aria-label={t.knowledge.pathLabel}
              placeholder={t.knowledge.pathLabel}
              className="min-w-[200px] flex-1 rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="button"
              disabled={!selectedPath.trim() || saveMutation.isPending}
              onClick={() => {
                saveMutation.mutate();
              }}
              className="cursor-pointer rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              {saveMutation.isPending ? t.saving : t.knowledge.saveButton}
            </button>
          </div>

          {notice && (
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400" role="status">
              {notice}
            </p>
          )}
          {saveMutation.error && (
            <p className="text-xs text-red-600" role="alert">
              {t.errorPrefix} {saveMutation.error.message}
            </p>
          )}

          <MarkdownEditor value={markdown} onChange={setMarkdown} />
        </div>
      </div>
    </div>
  );
}
