import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BookOpen,
  Clock,
  Compass,
  FileText,
  FolderGit2,
  Globe,
  History,
  Inbox,
  Languages,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.js';
import { api } from '../lib/api.js';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

interface PaletteItem {
  id: string;
  group: 'pages' | 'actions' | 'docs';
  label: string;
  meta?: string;
  icon: ReactNode;
  onSelect: () => void;
}

export function Layout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { locale, toggleLocale, t } = useI18n();
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.localStorage.getItem !== 'function') {
      return false;
    }
    return window.localStorage.getItem('aik-theme') === 'dark';
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const docsQuery = useQuery({
    queryKey: ['palette-docs'],
    queryFn: api.listDocs,
    enabled: paletteOpen,
    staleTime: 30_000,
  });

  const navItems = useMemo<NavItem[]>(
    () => [
      { to: '/', label: t.nav.dashboard, icon: <LayoutDashboard className="h-4 w-4" /> },
      { to: '/projects', label: t.nav.projects, icon: <FolderGit2 className="h-4 w-4" /> },
      { to: '/knowledge', label: t.nav.knowledge, icon: <BookOpen className="h-4 w-4" /> },
      { to: '/playground', label: t.nav.playground, icon: <Compass className="h-4 w-4" /> },
      { to: '/policy', label: t.nav.policy, icon: <Sliders className="h-4 w-4" /> },
      { to: '/handoff', label: t.nav.handoff, icon: <Inbox className="h-4 w-4" /> },
      { to: '/sessions', label: t.nav.sessions, icon: <History className="h-4 w-4" /> },
      { to: '/web-cache', label: t.nav.webCache, icon: <Globe className="h-4 w-4" /> },
      { to: '/automation', label: t.nav.automation, icon: <Clock className="h-4 w-4" /> },
      { to: '/adapters', label: t.nav.adapterHealth, icon: <ShieldCheck className="h-4 w-4" /> },
    ],
    [t],
  );

  useEffect(() => {
    const root = document.documentElement;
    const canStore = typeof window.localStorage.setItem === 'function';
    if (dark) {
      root.classList.add('dark');
      if (canStore) window.localStorage.setItem('aik-theme', 'dark');
    } else {
      root.classList.remove('dark');
      if (canStore) window.localStorage.setItem('aik-theme', 'light');
    }
  }, [dark]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setPaletteQuery('');
        setActiveIndex(0);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const paletteItems = useMemo<PaletteItem[]>(() => {
    const q = paletteQuery.trim().toLowerCase();

    const pageEntries: PaletteItem[] = navItems
      .filter((item) => !q || item.label.toLowerCase().includes(q))
      .map((item) => ({
        id: `page:${item.to}`,
        group: 'pages',
        label: item.label,
        meta: item.to,
        icon: item.icon,
        onSelect: () => {
          void navigate(item.to);
          setPaletteOpen(false);
        },
      }));

    const allQuickActions: PaletteItem[] = [
      {
        id: 'action:theme',
        group: 'actions',
        label: t.commandPalette.toggleTheme,
        meta: dark ? 'Light' : 'Dark',
        icon: dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        onSelect: () => {
          setDark((d) => !d);
          setPaletteOpen(false);
        },
      },
      {
        id: 'action:lang',
        group: 'actions',
        label: t.commandPalette.switchLanguage,
        meta: locale === 'en' ? 'EN → ID' : 'ID → EN',
        icon: <Languages className="h-4 w-4" />,
        onSelect: () => {
          toggleLocale();
          setPaletteOpen(false);
        },
      },
      {
        id: 'action:reindex-vault',
        group: 'actions',
        label: t.commandPalette.reindexVault,
        icon: <RefreshCw className="h-4 w-4" />,
        onSelect: () => {
          setPaletteOpen(false);
          setActionNotice(t.commandPalette.reindexingVault);
          void api
            .reindexVault()
            .then((res) => {
              setActionNotice(
                `${t.commandPalette.vaultReindexed} (${String(res.report.indexedDocs)} docs)`,
              );
              void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
              void queryClient.invalidateQueries({ queryKey: ['palette-docs'] });
              window.setTimeout(() => {
                setActionNotice(null);
              }, 3000);
            })
            .catch(() => {
              setActionNotice(null);
            });
        },
      },
    ];
    const quickActions = allQuickActions.filter((a) => !q || a.label.toLowerCase().includes(q));

    const docs = docsQuery.data?.docs ?? [];
    const docEntries: PaletteItem[] = docs
      .filter(
        (doc) =>
          !q ||
          doc.title.toLowerCase().includes(q) ||
          doc.path.toLowerCase().includes(q) ||
          doc.tags.some((tag) => tag.toLowerCase().includes(q)),
      )
      .slice(0, 6)
      .map((doc) => ({
        id: `doc:${doc.path}`,
        group: 'docs',
        label: doc.title,
        meta: doc.path,
        icon: <FileText className="h-4 w-4" />,
        onSelect: () => {
          void navigate('/knowledge');
          setPaletteOpen(false);
        },
      }));

    return [...pageEntries, ...quickActions, ...docEntries];
  }, [
    paletteQuery,
    navItems,
    t,
    dark,
    locale,
    toggleLocale,
    docsQuery.data,
    navigate,
    queryClient,
  ]);

  const clampedIndex =
    paletteItems.length === 0 ? 0 : Math.min(activeIndex, paletteItems.length - 1);

  const handlePaletteKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (paletteItems.length > 0 ? (prev + 1) % paletteItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        paletteItems.length > 0 ? (prev - 1 + paletteItems.length) % paletteItems.length : 0,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      paletteItems[clampedIndex]?.onSelect();
    }
  };

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-4 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2 font-semibold tracking-tight">
              <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t.appName}</span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">127.0.0.1 • Offline</p>
          </div>
        </div>

        <div className="px-3 py-3">
          <button
            type="button"
            onClick={() => {
              setPaletteOpen(true);
              setPaletteQuery('');
              setActiveIndex(0);
            }}
            className="flex w-full items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
          >
            <span className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              <span>{t.commandPaletteHint}</span>
            </span>
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-2 py-1" aria-label="Main navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isActive
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              aria-label={t.commandPalette.switchLanguage}
              className="flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{locale.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDark((d) => !d);
              }}
              aria-label={dark ? t.lightMode : t.darkMode}
              className="flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{dark ? t.lightMode : t.darkMode}</span>
            </button>
          </div>
          {actionNotice && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-md bg-emerald-50 px-2 py-1 text-center text-[11px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
            >
              {actionNotice}
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-20"
          onClick={() => {
            setPaletteOpen(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-3 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <input
              type="text"
              autoFocus
              value={paletteQuery}
              onChange={(e) => {
                setPaletteQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handlePaletteKeyDown}
              placeholder={t.commandPalettePlaceholder}
              className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 dark:border-zinc-700 dark:bg-zinc-800"
            />
            <div className="mt-2 max-h-80 space-y-1 overflow-y-auto">
              {paletteItems.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-zinc-500">
                  {t.commandPalette.noMatches}
                </p>
              ) : (
                paletteItems.map((item, idx) => {
                  const showHeader = idx === 0 || paletteItems[idx - 1]?.group !== item.group;
                  const groupTitle =
                    item.group === 'pages'
                      ? t.commandPalette.pages
                      : item.group === 'actions'
                        ? t.commandPalette.actions
                        : t.commandPalette.docs;
                  return (
                    <div key={item.id}>
                      {showHeader && (
                        <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          {groupTitle}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={item.onSelect}
                        onMouseEnter={() => {
                          setActiveIndex(idx);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm ${
                          idx === clampedIndex
                            ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.meta && (
                          <span className="shrink-0 font-mono text-xs text-zinc-400">
                            {item.meta}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-2 border-t border-zinc-100 pt-2 text-right text-[11px] text-zinc-400 dark:border-zinc-800">
              {t.commandPalette.keyboardHint}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
