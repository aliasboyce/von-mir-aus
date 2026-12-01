import { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useT } from '../../i18n';
import { DIARY_FONT_ORDER, DIARY_FONT_META } from './diaryFonts';
import { readableOnSurface } from './diaryContrast';
import { useSettings } from '../../state/SettingsContext';
import type { DiaryFont } from './diaryFonts';
import type { DiaryCategoryStyle } from './diaryCategoryStyles';

interface DiaryCategoryStyleModalProps {
  open: boolean;
  onClose: () => void;
  categoryLabel: string;
  current: DiaryCategoryStyle;
  onSave: (style: DiaryCategoryStyle) => void;
}

/** Farbtöne in mittlerer Helligkeit – in hellem und dunklem Modus wird die Farbe automatisch so nachgezogen, dass sie lesbar bleibt */
const PALETTE = [
  '#C0392B', '#E67E22', '#D4A017', '#7A9A2E', '#2E8B57', '#16A085',
  '#2980B9', '#3F5C7A', '#5B6ECC', '#8E44AD', '#C2549B', '#D96C8A',
  '#8B5E3C', '#7F8C8D', '#4A3F35', '#2A2520', '#E8E1D4', '#FFFFFF',
];

/**
 * Per-category (the app's "Tagebuch A/B/C" from the person's point of
 * view — see the diary categories store) font and color, opened from
 * the category itself so the setting always stays attached to the
 * category it was set for, not a separate global picker that could
 * drift out of sync with which category is even open.
 */
export function DiaryCategoryStyleModal({ open, onClose, categoryLabel, current, onSave }: DiaryCategoryStyleModalProps) {
  const t = useT();
  const [font, setFont] = useState<DiaryFont>(current.font ?? 'klar');
  // leer = „Automatisch“ (die normale Textfarbe der App)
  const [color, setColor] = useState<string | undefined>(current.color);
  const [hexDraft, setHexDraft] = useState('');
  useSettings(); // Neu zeichnen, wenn der Modus wechselt
  const shown = color ? readableOnSurface(color) : undefined;
  const adjusted = !!color && shown?.toLowerCase() !== color.toLowerCase();
  const applyHex = (v: string) => { setHexDraft(v); const h = v.startsWith('#') ? v : `#${v}`; if (/^#[0-9a-f]{6}$/i.test(h)) setColor(h); };

  return (
    <Modal open={open} onClose={onClose} title={t.diary.styleModalTitle.replace('{category}', categoryLabel)}>
      <div className="flex flex-col gap-5">
        <div>
          <p className="text-[13px] font-medium text-[var(--color-text-muted)] mb-2">{t.diary.fontLabel}</p>
          <div className="flex flex-wrap gap-2">
            {DIARY_FONT_ORDER.map((f) => (
              <button
                key={f}
                onClick={() => setFont(f)}
                className="px-3 py-1.5 rounded-full text-[13px] hit44"
                style={{
                  fontFamily: DIARY_FONT_META[f].family,
                  background: font === f ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                  color: font === f ? 'var(--color-surface)' : 'var(--color-text)',
                }}
              >
                {t.diary.fontNames[f]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[13px] font-medium text-[var(--color-text-muted)] mb-2">{t.diary.colorLabel}</p>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              onClick={() => setColor(undefined)}
              aria-pressed={!color}
              className="h-9 px-3 rounded-full text-[12.5px] min-h-[44px]"
              style={{ background: !color ? 'var(--color-primary)' : 'var(--color-surface-muted)', color: !color ? 'var(--color-surface)' : 'var(--color-text)' }}
              data-testid="diary-color-auto"
            >
              {t.diary.colorAuto}
            </button>
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c}
                aria-pressed={color?.toLowerCase() === c.toLowerCase()}
                className="w-11 h-11 rounded-full flex items-center justify-center"
                data-testid="diary-color-swatch"
              >
                <span className="block w-8 h-8 rounded-full" style={{ background: c, outline: color?.toLowerCase() === c.toLowerCase() ? '2.5px solid var(--color-primary)' : '1px solid var(--color-border-strong)', outlineOffset: 2 }} />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 mt-2">
            <label className="w-11 h-11 rounded-full cursor-pointer relative overflow-hidden flex-shrink-0" style={{ background: color ?? 'var(--color-text)', outline: '1.5px dashed var(--color-border-strong)', outlineOffset: 2 }}>
              <input type="color" value={color ?? '#2a2520'} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" aria-label={t.diary.customColorLabel} data-testid="diary-color-custom" />
            </label>
            <input className="input flex-1 min-w-0" value={hexDraft} onChange={(e) => applyHex(e.target.value)} placeholder={t.diary.customColorHex} maxLength={7} aria-label={t.diary.customColorHex} data-testid="diary-color-hex" />
          </div>
          <p className="text-[12px] text-[var(--color-text-faint)] mt-2 leading-relaxed">{t.diary.colorAutoNote}</p>
        </div>

        <div
          className="rounded-[var(--radius-lg)] p-3 border border-[var(--color-border)]"
          style={{ fontFamily: DIARY_FONT_META[font].family, fontSize: DIARY_FONT_META[font].fontSize, lineHeight: DIARY_FONT_META[font].lineHeight, color: shown, background: 'var(--color-surface)' }}
        >
          {t.diary.stylePreviewText}
        </div>

        {adjusted && <p className="text-[12px] text-[var(--color-text-muted)] leading-relaxed" data-testid="diary-color-adjusted">{t.diary.colorAdjusted}</p>}

        <Button fullWidth onClick={() => onSave({ font, color })}>
          {t.common.save}
        </Button>
      </div>
    </Modal>
  );
}
