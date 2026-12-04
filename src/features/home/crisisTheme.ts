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

/**
 * Solange eine Krisen-Seite offen ist, gilt auf der ganzen Seite EIN Farbschema – das des Krisenmodus.
 * Sonst kann es passieren, dass der Krisenmodus dunkel ist, die App aber hell (oder umgekehrt): dann haben
 * Teile mit den normalen App-Farben (Overlays, Blätter, Karten) helle Schrift auf hellem Grund bzw. dunkle auf dunklem.
 * Beim Verlassen wird alles genau so wiederhergestellt, wie es vorher war.
 */
export function useCrisisDarkClass(dark: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    const prevTheme = root.getAttribute('data-theme');
    // die von der App berechneten Lesbarkeits-Anpassungen gelten für das App-Schema, nicht für dieses – kurz beiseitelegen
    const saved: [string, string][] = [];
    for (let i = root.style.length - 1; i >= 0; i--) {
      const k = root.style[i];
      if (k.startsWith('--color-')) {
        saved.push([k, root.style.getPropertyValue(k)]);
        root.style.removeProperty(k);
      }
    }
    root.classList.add('crisis-open');
    root.classList.toggle('crisis-dark', dark);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    return () => {
      root.classList.remove('crisis-open');
      root.classList.remove('crisis-dark');
      if (prevTheme) root.setAttribute('data-theme', prevTheme);
      else root.removeAttribute('data-theme');
      saved.forEach(([k, v]) => root.style.setProperty(k, v));
    };
  }, [dark]);
}
