import {
  Activity,
  BookOpen,
  Clock,
  Compass,
  FolderGit2,
  Globe,
  History,
  Inbox,
  LayoutDashboard,
  Moon,
  Search,
  ShieldCheck,
  Sliders,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { uiStringsEn as t } from '../i18n/en.js';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

export function Layout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.localStorage.getItem !== 'function') {
      return false;
    }
    return window.localStorage.getItem('aik-theme') === 'dark';
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');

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
    [],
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
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const filteredNav = navItems.filter((item) =>
    item.label.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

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
            }}
            className="flex w-full items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
          >
            <span className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              <span>{t.commandPaletteHint}</span>
            </span>
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-2 py-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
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

        <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => {
              setDark((d) => !d);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{dark ? t.lightMode : t.darkMode}</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
          onClick={() => {
            setPaletteOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-3 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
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
              }}
              placeholder={t.commandPalettePlaceholder}
              className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-800"
            />
            <div className="mt-2 space-y-1">
              {filteredNav.map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    void navigate(item.to);
                    setPaletteOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
