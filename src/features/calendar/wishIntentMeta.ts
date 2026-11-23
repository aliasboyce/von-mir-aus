import type { WishIntent } from './calendarRepo';

export const WISH_INTENT_META: Record<WishIntent, { de: string; en: string; color: string; bg: string }> = {
  will: { de: 'will ich', en: 'I want to', color: 'var(--color-primary)', bg: 'var(--color-primary-soft)' },
  kann: { de: 'kann ich', en: 'I can', color: '#2f7a46', bg: '#3d8b5222' },
  soll: { de: 'soll ich', en: 'I should', color: 'var(--color-accent-clay)', bg: '#c9522f1c' },
  kannnicht: { de: 'kann ich nicht', en: 'I can’t', color: '#7d5a95', bg: '#7d5a9520' },
  machnicht: { de: 'mach ich nich', en: 'I won’t', color: '#5a6b5e', bg: '#5a6b5e22' },
  ueberlegung: { de: 'in Überlegung', en: 'thinking about it', color: '#a8730f', bg: '#e8a83d2b' },
};

export function intentLabel(k: WishIntent, lang: 'de' | 'en'): string {
  return WISH_INTENT_META[k][lang];
}

