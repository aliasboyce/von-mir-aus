import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';

interface TooMuchModalProps {
  onClose: () => void;
}

/**
 * "Das ist mir hier jetzt alles zu viel"-Auftrag — a companion-guided
 * entry point into the app's existing "Nur jetzt" mode (which already
 * restricts navigation to just Home / Check-in / Zugang / Krisenmodus
 * — see BottomNav.tsx and AppShell.tsx's NUR_JETZT_ALLOWED_PREFIXES).
 * Deliberately reuses that mechanism rather than building a second,
 * parallel "reduced" system — this is just a warm, explicit door into
 * it, for the moment the app's own breadth becomes part of the
 * overwhelm rather than a resource.
 */
export function TooMuchModal({ onClose }: TooMuchModalProps) {
  const t = useT();
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();

  const en = settings.language === 'en';

  function crisis() {
    onClose();
    navigate('/krisenmodus');
  }

  function activate() {
    updateSettings({ nurJetztMode: true });
    onClose();
    navigate('/');
  }

  // rendered at <body> level so the dimmed backdrop (and the dialog itself)
  // really sits above the bottom navigation — inside the animated page
  // container it was clipped below it and the last button could be hidden.
  return createPortal(
    <div className="fixed inset-0 z-[420] flex items-end sm:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={onClose}>
      <div className="w-full max-w-[420px] rounded-[var(--radius-xl)] p-5 animate-in" style={{ background: 'var(--color-surface)' }} onClick={(e) => e.stopPropagation()}>
        <p className="text-[15px] font-medium text-[var(--color-text)] mb-2">{t.companion.tooMuchTitle}</p>
        <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mb-4">{t.companion.tooMuchExplain}</p>
        {settings.nurJetztMode ? (
          <p className="text-[13px] text-[var(--color-primary)] mb-4">{t.companion.tooMuchAlreadyOn}</p>
        ) : null}
        <p className="text-[12.5px] text-[var(--color-text-faint)] mb-2">{en ? 'Choose what helps right now – both are always there:' : 'Such dir aus, was gerade hilft – beides ist immer da:'}</p>
        <button onClick={activate} className="w-full text-left rounded-[var(--radius-lg)] px-4 py-3 mb-2" style={{ background: 'var(--color-primary)', color: 'var(--color-surface)' }} data-testid="toomuch-nurjetzt">
          <span className="block text-[15px] font-medium">{en ? '"Only now"' : '„Nur jetzt“'}</span>
          <span className="block text-[12.5px] opacity-90 leading-snug">{en ? 'The app shows very little: home, check-in, access.' : 'Die App zeigt nur ganz wenig: Startseite, Check-in, Zugang.'}</span>
        </button>
        <button onClick={crisis} className="w-full text-left rounded-[var(--radius-lg)] px-4 py-3 mb-2 border" style={{ borderColor: 'var(--color-primary)', color: 'var(--color-text)', background: 'var(--color-surface)' }} data-testid="toomuch-krise">
          <span className="block text-[15px] font-medium">{en ? 'Crisis mode' : 'Krisenmodus'}</span>
          <span className="block text-[12.5px] text-[var(--color-text-muted)] leading-snug">{en ? 'A few big steps: orientation, emergency call, your safety plan.' : 'Wenige, große Schritte: Orientierung, Notruf, dein Sicherheitsplan.'}</span>
        </button>
        <button onClick={onClose} className="w-full py-2 text-[13px] text-[var(--color-text-faint)]">
          {en ? 'Not now – I stay here' : 'Gerade nicht – ich bleibe hier'}
        </button>
      </div>
    </div>
    ,
    document.body,
  );
}
