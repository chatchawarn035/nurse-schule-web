import { useCallback, useEffect, useRef, useState } from 'react';
import type { ThemePreference } from '../types/schedule';

export const COLOR_SCHEME_STORAGE_KEY = 'color-scheme';

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

function readStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') {
    return 'system';
  }
  try {
    const raw = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') {
      return raw;
    }
  } catch {
    // Storage access blocked (e.g., private browsing / site data restricted)
  }
  return 'system';
}

function readSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return window.matchMedia(DARK_MEDIA_QUERY).matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function syncMetaColorScheme(pref: ThemePreference): void {
  if (typeof document === 'undefined' || !document.head) {
    return;
  }

  const content = pref === 'system' ? 'light dark' : pref;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  if (meta.content !== content) {
    meta.content = content;
  }
}

export interface UseThemeResult {
  theme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  systemTheme: 'light' | 'dark';
  setTheme: (pref: ThemePreference) => void;
  toggleTheme: () => void;
}

/**
 * Manages Light / Dark / System color scheme following Modern Web Guidance (`dark-mode-toggle`):
 * - Persists explicit overrides (`'light'` | `'dark'`) in `localStorage['color-scheme']`,
 *   removing the key when set to `'system'`.
 * - Reflects the active preference into `<meta name="color-scheme">` (`'light dark'`, `'light'`, `'dark'`).
 * - Listens to OS `prefers-color-scheme` changes without retroactively deleting stored overrides.
 * - Syncs across browser tabs via `window`'s `'storage'` event.
 */
export function useTheme(): UseThemeResult {
  const [theme, setThemeState] = useState<ThemePreference>(() => readStoredPreference());
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() => readSystemTheme());

  const themeRef = useRef<ThemePreference>(theme);
  themeRef.current = theme;

  const systemThemeRef = useRef<'light' | 'dark'>(systemTheme);
  systemThemeRef.current = systemTheme;

  const resolvedTheme: 'light' | 'dark' = theme === 'system' ? systemTheme : theme;

  // Keep <meta name="color-scheme"> synchronized on mount and whenever theme changes
  useEffect(() => {
    syncMetaColorScheme(theme);
  }, [theme]);

  // Listen to OS prefers-color-scheme changes (never retroactively deletes stored override)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mql = window.matchMedia(DARK_MEDIA_QUERY);
    const updateFromMedia = (matches: boolean) => {
      const nextSystem: 'light' | 'dark' = matches ? 'dark' : 'light';
      systemThemeRef.current = nextSystem;
      setSystemTheme(nextSystem);
    };

    const handleChange = (event: MediaQueryListEvent) => {
      updateFromMedia(event.matches);
    };

    updateFromMedia(mql.matches);

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }

    // Legacy Safari fallback
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, []);

  // Cross-tab sync via storage event
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== COLOR_SCHEME_STORAGE_KEY && event.key !== null) {
        return;
      }

      const nextPref: ThemePreference =
        event.key === null
          ? 'system'
          : event.newValue === 'light' || event.newValue === 'dark'
            ? event.newValue
            : 'system';

      themeRef.current = nextPref;
      setThemeState(nextPref);
      syncMetaColorScheme(nextPref);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setTheme = useCallback((pref: ThemePreference): void => {
    themeRef.current = pref;
    setThemeState(pref);
    syncMetaColorScheme(pref);

    if (typeof window === 'undefined') {
      return;
    }

    try {
      if (pref === 'system') {
        window.localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, pref);
      }
    } catch {
      // Theme still applies to <meta> even if persistence is blocked
    }
  }, []);

  const toggleTheme = useCallback((): void => {
    const currentSystem = systemThemeRef.current;
    const currentResolved: 'light' | 'dark' =
      themeRef.current === 'system' ? currentSystem : themeRef.current;
    const target: 'light' | 'dark' = currentResolved === 'dark' ? 'light' : 'dark';

    // If the target matches the current OS preference, remove the override so we return to 'system'.
    if (target === currentSystem) {
      setTheme('system');
    } else {
      setTheme(target);
    }
  }, [setTheme]);

  return {
    theme,
    resolvedTheme,
    systemTheme,
    setTheme,
    toggleTheme,
  };
}
