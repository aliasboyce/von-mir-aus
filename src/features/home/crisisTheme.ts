import { useEffect, useState } from 'react';
import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { useSettings } from '../../state/SettingsContext';

/** Krisenmodus: hell (weiß) oder dunkel – standardmäßig wie die App selbst */
export type CrisisTheme = 'follow' | 'light' | 'dark';
export const crisisThemeStore = createKeyValueStore<CrisisTheme>('crisis-theme', 'follow');

/** true if the crisis surfaces should be dark right now (own choice, else the app's resolved theme) */
export function useCrisisDark(): { dark: boolean; mode: CrisisTheme; setMode: (m: CrisisTheme) => void } {
  const { settings } = useSettings();
  const [mode, setModeState] = useState<CrisisTheme>(() => crisisThemeStore.get());
  const [sysDark, setSysDark] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const on = () => setSysDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const appDark = settings.themeMode === 'dark' || (settings.themeMode === 'system' && sysDark);
  const dark = mode === 'dark' || (mode === 'follow' && appDark);
  const setMode = (m: CrisisTheme) => {
    crisisThemeStore.set(m);
    setModeState(m);
  };
  return { dark, mode, setMode };
}

/** marks <html> while a crisis surface is open so that overlays and sheets follow the same colours */
export function useCrisisDarkClass(dark: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('crisis-dark', dark);
    return () => root.classList.remove('crisis-dark');
  }, [dark]);
}
