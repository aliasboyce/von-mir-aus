import { Link } from 'react-router-dom';
import { useSettings } from '../../../state/SettingsContext';
import { fundusTitle, type FundusLinkKind } from './fundusRepo';
import { fundusFor } from './fundusLinks';
import { FundusThumb } from './FundusThumb';

/** „Im Fundus“: Fundstücke, die du mit dieser Sache verknüpft hast – ruhig, nur wenn es welche gibt. */
export function FundusHere({ kind, id }: { kind: FundusLinkKind; id: string }) {
  const { settings } = useSettings();
  const lang: 'de' | 'en' = settings.language === 'en' ? 'en' : 'de';
  const list = fundusFor(kind, id);
  if (!list.length) return null;
  return (
    <div data-testid="fundus-here">
      <p className="text-[11.5px] uppercase tracking-wide text-[var(--color-text-faint)] mb-1.5">🧺 {lang === 'en' ? 'In the Fundus' : 'Im Fundus'} · {list.length}</p>
      <ul className="flex flex-col gap-1.5">
        {list.map((f) => (
          <li key={f.id}>
            <Link to={`/parkbox?ort=fundus&id=${f.id}`} className="flex items-center gap-3 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 min-h-[48px]" data-testid="fundus-here-item">
              {f.mediaId && <FundusThumb mediaId={f.mediaId} className="w-11 h-11 rounded-[6px] object-cover flex-shrink-0" />}
              <span className="text-[13.5px] text-[var(--color-text)] leading-snug">{fundusTitle(f, lang)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
