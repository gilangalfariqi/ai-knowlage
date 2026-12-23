import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowUp,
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
  Menu,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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
  const location = useLocation();
  const queryClient = useQueryClient();
  const { locale, toggleLocale, t } = useI18n();
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.localStorage.getItem !== 'function') {
      return false;
    }
    return window.localStorage.getItem('aik-theme') === 'dark';
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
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

  const dashboardStatusQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: api.getDashboard,
    staleTime: 20_000,
  });

  const navItems = useMemo<NavItem[]>(
    () => [
      { to: '/', label: t.nav.dashboard, icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
      { to: '/projects', label: t.nav.projects, icon: <FolderGit2 className="h-4 w-4 shrink-0" /> },
      { to: '/knowledge', label: t.nav.knowledge, icon: <BookOpen className="h-4 w-4 shrink-0" /> },
      {
        to: '/playground',
        label: t.nav.playground,
        icon: <Compass className="h-4 w-4 shrink-0" />,
      },
      { to: '/policy', label: t.nav.policy, icon: <Sliders className="h-4 w-4 shrink-0" /> },
      { to: '/handoff', label: t.nav.handoff, icon: <Inbox className="h-4 w-4 shrink-0" /> },
      { to: '/sessions', label: t.nav.sessions, icon: <History className="h-4 w-4 shrink-0" /> },
      { to: '/web-cache', label: t.nav.webCache, icon: <Globe className="h-4 w-4 shrink-0" /> },
      { to: '/automation', label: t.nav.automation, icon: <Clock className="h-4 w-4 shrink-0" /> },
      { to: '/skills', label: t.nav.skills, icon: <Sparkles className="h-4 w-4 shrink-0" /> },
      {
        to: '/adapters',
        label: t.nav.adapterHealth,
        icon: <ShieldCheck className="h-4 w-4 shrink-0" />,
      },
    ],
    [t],
  );

  const activeNavLabel = useMemo(() => {
    const match = navItems.find((item) =>
      item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
    );
    return match?.label ?? t.appName;
  }, [location.pathname, navItems, t.appName]);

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
    setSidebarOpen(false);
    const el = mainScrollRef.current;
    if (el && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setPaletteQuery('');
        setActiveIndex(0);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setSidebarOpen(false);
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

  const pendingInboxCount = dashboardStatusQuery.data?.pendingInboxCount ?? 0;

  const renderSidebarContent = (showClose: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 dark:border-zinc-800">
        <div>
          <div className="font-display flex items-center gap-2 text-base font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            <Activity className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>{t.appName}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">127.0.0.1 • Offline</p>
        </div>
        {showClose && (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
            }}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-3 py-3">
        <button
          type="button"
          onClick={() => {
            setPaletteOpen(true);
            setPaletteQuery('');
            setActiveIndex(0);
          }}
          className="flex w-full cursor-pointer items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-600 transition-colors duration-150 hover:border-teal-600/40 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:border-teal-500/50"
        >
          <span className="flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5" />
            <span>{t.commandPaletteHint}</span>
          </span>
        </button>
      </div>

      <nav
        className="scroll-container flex-1 space-y-1 overflow-y-auto px-2 py-1"
        aria-label="Main navigation"
      >
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                isActive
                  ? 'bg-teal-700 text-white shadow-sm dark:bg-teal-600 dark:text-white'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`
            }
          >
            <span className="flex items-center gap-2.5 truncate">
              {item.icon}
              <span className="truncate">{item.label}</span>
            </span>
            {item.to === '/handoff' && pendingInboxCount > 0 && (
              <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {pendingInboxCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-2 border-t border-slate-200 p-3 dark:border-zinc-800">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={t.commandPalette.switchLanguage}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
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
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{dark ? t.lightMode : t.darkMode}</span>
          </button>
        </div>
        {actionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-md bg-teal-50 px-2 py-1 text-center text-[11px] font-medium text-teal-800 dark:bg-teal-950 dark:text-teal-200"
          >
            {actionNotice}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-900">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile drawer sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => {
              setSidebarOpen(false);
            }}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main viewport column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
              }}
              aria-label="Open navigation menu"
              className="rounded-md border border-slate-200 p-1.5 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:hidden dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="font-display truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {activeNavLabel}
              </div>
              <div className="hidden text-[11px] text-slate-500 sm:block dark:text-zinc-400">
                {t.tagline}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                dashboardStatusQuery.isError
                  ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300'
                  : 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-200'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  dashboardStatusQuery.isError ? 'bg-red-600' : 'bg-teal-600'
                }`}
                aria-hidden="true"
              />
              <span>{dashboardStatusQuery.isError ? t.status.offline : t.status.online}</span>
            </span>

            <button
              type="button"
              onClick={() => {
                setPaletteOpen(true);
                setPaletteQuery('');
                setActiveIndex(0);
              }}
              aria-label={t.commandPaletteHint}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Ctrl+K</span>
            </button>
          </div>
        </header>

        <main
          ref={mainScrollRef}
          onScroll={(e) => {
            setShowScrollTop(e.currentTarget.scrollTop > 320);
          }}
          className="scroll-container relative flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8"
        >
          <div key={location.pathname} className="animate-panel-enter mx-auto max-w-6xl pb-12">
            {children}
          </div>

          {showScrollTop && (
            <button
              type="button"
              onClick={() => {
                const el = mainScrollRef.current;
                if (el && typeof el.scrollTo === 'function') {
                  el.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              aria-label="Scroll to top"
              className="fixed bottom-5 right-5 z-30 flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-md transition-colors duration-150 hover:border-teal-600 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-teal-500"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Top</span>
            </button>
          )}
        </main>
      </div>

      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-16 sm:pt-20"
          onClick={() => {
            setPaletteOpen(false);
          }}
        >
          <div
            className="animate-panel-enter w-full max-w-lg rounded-xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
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
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/25 dark:border-zinc-700 dark:bg-zinc-800"
            />
            <div className="scroll-container mt-2 max-h-80 space-y-1 overflow-y-auto">
              {paletteItems.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-500">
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
                        <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {groupTitle}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={item.onSelect}
                        onMouseEnter={() => {
                          setActiveIndex(idx);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors duration-100 ${
                          idx === clampedIndex
                            ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/70 dark:text-teal-200'
                            : 'hover:bg-slate-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.meta && (
                          <span className="shrink-0 font-mono text-xs text-slate-400">
                            {item.meta}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-2 border-t border-slate-100 pt-2 text-right text-[11px] text-slate-400 dark:border-zinc-800">
              {t.commandPalette.keyboardHint}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
