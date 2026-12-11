import { useCallback, useSyncExternalStore } from 'react';
import type { DexPagePath } from '@/lib/pageVisibility';

const STORAGE_KEY = 'wolfdex:hidden-pages';
const NO_HIDDEN_PAGES: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let cachedHiddenPages: ReadonlySet<string> | null = null;

function readHiddenPages(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(stored)) return NO_HIDDEN_PAGES;
    return new Set(stored.filter((key): key is string => typeof key === 'string'));
  } catch {
    return NO_HIDDEN_PAGES;
  }
}

function getSnapshot(): ReadonlySet<string> {
  cachedHiddenPages ??= readHiddenPages();
  return cachedHiddenPages;
}

function getServerSnapshot(): ReadonlySet<string> {
  return NO_HIDDEN_PAGES;
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    cachedHiddenPages = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function writeHiddenPages(next: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
  } catch {
    // Storage can be unavailable (private mode, quota). The change still applies for this session.
  }
  cachedHiddenPages = next;
  listeners.forEach(listener => listener());
}

/** Visibility of managed pages, kept in this browser and shared by every component that calls it. */
export function usePageVisibility() {
  const hiddenPages = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setPageHidden = useCallback((pageKey: DexPagePath, hidden: boolean) => {
    const next = new Set(getSnapshot());
    if (hidden) next.add(pageKey);
    else next.delete(pageKey);
    writeHiddenPages(next);
  }, []);

  return { hiddenPages, setPageHidden };
}
