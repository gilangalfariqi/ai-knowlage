import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { uiStringsEn } from './en.js';
import { uiStringsId } from './id.js';

export type Locale = 'en' | 'id';
export type UiStrings = typeof uiStringsEn | typeof uiStringsId;

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: UiStrings;
}

const STORAGE_KEY = 'aik-locale';

function readStoredLocale(): Locale {
  if (typeof window === 'undefined' || typeof window.localStorage.getItem !== 'function') {
    return 'en';
  }
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === 'id' ? 'id' : 'en';
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => undefined,
  toggleLocale: () => undefined,
  t: uiStringsEn,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    if (typeof window !== 'undefined' && typeof window.localStorage.setItem === 'function') {
      window.localStorage.setItem(STORAGE_KEY, locale);
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === 'en' ? 'id' : 'en'));
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t: locale === 'id' ? uiStringsId : uiStringsEn,
    }),
    [locale, setLocale, toggleLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
