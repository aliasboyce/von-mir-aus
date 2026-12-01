/** Standard WCAG relative luminance from an sRGB hex color. */
function relativeLuminance(hex: string): number | null {
  const m = hex.replace('#', '');
  if (m.length !== 6) return null;
  const r = parseInt(m.slice(0, 2), 16) / 255;
  const g = parseInt(m.slice(2, 4), 16) / 255;
  const b = parseInt(m.slice(4, 6), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(hexA: string, hexB: string): number | null {
  const lA = relativeLuminance(hexA);
  const lB = relativeLuminance(hexB);
  if (lA === null || lB === null) return null;
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Reads the diary's *actual current* card background — not a hardcoded
 * assumption — so this stays correct whether the person is in light or
 * dark mode, or using a custom accent palette that shifts the surface
 * tone slightly. Returns null if the value can't be read/parsed, in
 * which case the caller should skip the warning rather than block
 * someone on a false positive.
 */
export function currentDiarySurfaceHex(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim();
  // CSS custom properties here are already stored as hex; if that ever
  // changes to rgb()/hsl(), this simply won't match six hex chars and
  // the caller safely skips the check.
  return /^#([0-9a-f]{6})$/i.test(raw) ? raw : null;
}

/** WCAG AA for normal-size body text is a 4.5:1 ratio — the standard
 * threshold, not an arbitrary one picked for this app. */
export function hasInsufficientContrast(textColorHex: string): boolean {
  const bg = currentDiarySurfaceHex();
  if (!bg) return false;
  const ratio = contrastRatio(textColorHex, bg);
  if (ratio === null) return false;
  return ratio < 4.5;
}

function hexToHsl(hex: string): [number, number, number] | null {
  const m = hex.replace('#', '');
  if (m.length !== 6) return null;
  const r = parseInt(m.slice(0, 2), 16) / 255, g = parseInt(m.slice(2, 4), 16) / 255, b = parseInt(m.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Macht eine gewählte Schriftfarbe auf dem aktuellen Hintergrund lesbar: Farbton bleibt, nur die Helligkeit
 * wird so weit nachgezogen, bis der Kontrast reicht (4,5:1). So funktioniert jede Farbe in hellem und dunklem Modus.
 * Gibt dieselbe Farbe zurück, wenn sie schon lesbar ist.
 */
export function readableOnSurface(colorHex: string, surfaceHex: string | null = currentDiarySurfaceHex()): string {
  if (!surfaceHex) return colorHex;
  const ratio = contrastRatio(colorHex, surfaceHex);
  if (ratio === null || ratio >= 4.5) return colorHex;
  const hsl = hexToHsl(colorHex);
  const bgL = relativeLuminance(surfaceHex);
  if (!hsl || bgL === null) return colorHex;
  const lighten = bgL < 0.4;
  let [h, s, l] = hsl;
  for (let i = 0; i < 60; i++) {
    l = lighten ? Math.min(1, l + 0.02) : Math.max(0, l - 0.02);
    const next = hslToHex(h, s, l);
    const r = contrastRatio(next, surfaceHex);
    if (r !== null && r >= 4.5) return next;
  }
  return lighten ? '#ffffff' : '#000000';
}
