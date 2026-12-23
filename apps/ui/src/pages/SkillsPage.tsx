import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Search, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';
import type { SkillCatalogItem } from '../lib/api.js';

export function SkillsPage() {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: api.listSkills,
  });

  const skills = useMemo(() => skillsQuery.data?.skills ?? [], [skillsQuery.data]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const s of skills) {
      set.add(s.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [skills]);

  const filteredSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skills.filter((s) => {
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [skills, searchQuery, categoryFilter]);

  const activeSkill: SkillCatalogItem | null = useMemo(() => {
    if (selectedSkillId) {
      return skills.find((s) => s.id === selectedSkillId) ?? filteredSkills[0] ?? null;
    }
    return filteredSkills[0] ?? null;
  }, [selectedSkillId, skills, filteredSkills]);

  const copyPath = (skill: SkillCatalogItem) => {
    if (typeof navigator !== 'undefined') {
      void navigator.clipboard.writeText(skill.relPath);
      setCopiedId(skill.id);
      window.setTimeout(() => {
        setCopiedId(null);
      }, 2000);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {t.skills.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-zinc-400">
            {t.skills.subtitle}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200">
          <Sparkles className="h-3.5 w-3.5" />
          <span>{skills.length} skills active</span>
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
              aria-label={t.skills.searchPlaceholder}
              placeholder={t.skills.searchPlaceholder}
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>

          <div className="scroll-container mt-2 flex gap-1 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                }}
                className={`shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-teal-700 text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="scroll-container mt-2 max-h-[62vh] space-y-2 overflow-y-auto pr-1">
            {skillsQuery.isLoading ? (
              <p className="p-2 text-sm text-slate-500">{t.loading}</p>
            ) : filteredSkills.length === 0 ? (
              <p className="p-2 text-sm text-slate-500">{t.skills.empty}</p>
            ) : (
              filteredSkills.map((skill) => (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => {
                    setSelectedSkillId(skill.id);
                  }}
                  className={`w-full cursor-pointer rounded-lg border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    activeSkill?.id === skill.id
                      ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/35'
                      : 'border-slate-100 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {skill.name}
                    </span>
                    <span className="shrink-0 rounded-sm bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {skill.category}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-zinc-400">
                    {skill.description}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-900">
          {!activeSkill ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
              {t.skills.selectPrompt}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-zinc-800">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
                      {activeSkill.name}
                    </h2>
                    <span className="rounded-sm bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200">
                      {activeSkill.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                    {activeSkill.description}
                  </p>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">
                    {activeSkill.relPath} • {activeSkill.lineCount} lines
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    copyPath(activeSkill);
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {copiedId === activeSkill.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-teal-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Path</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="scroll-container max-h-[60vh] flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-zinc-200">
                {activeSkill.content}
              </pre>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
