import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../../state/SettingsContext';
import { useRegisterModalOpen } from '../../state/ModalStackContext';

interface Props {
  /** when the letter will find the person, e.g. "24.12.2026 · 09:00" */
  when: string;
  onDone: () => void;
}

const SPARKS = [
  { dx: '-90px', dy: '-70px' },
  { dx: '80px', dy: '-90px' },
  { dx: '110px', dy: '20px' },
  { dx: '-110px', dy: '30px' },
  { dx: '20px', dy: '-120px' },
];

/**
 * Sealing a letter, shown as a short film: the written sheet slides into the envelope, the flap folds
 * over, a wax seal presses on, and the sealed letter flies away to find its way back later.
 * About 4 seconds, a tap ends it at once; with "reduce motion" it is a still picture of the sealed letter.
 */
export function LetterSealAnimation({ when, onDone }: Props) {
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const still = !!settings.reduceMotion;
  useRegisterModalOpen(true);

  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    const id = window.setTimeout(() => doneRef.current(), still ? 2600 : 4200);
    return () => window.clearTimeout(id);
  }, [still]);

  const A = (name: string, dur: number, delay: number, ease = 'ease-out') => (still ? undefined : `${name} ${dur}ms ${ease} ${delay}ms both`);

  return createPortal(
    <div
      className="fixed inset-0 z-[400] flex flex-col items-center justify-center px-6"
      style={{ background: 'rgba(30,28,22,0.86)' }}
      onClick={onDone}
      role="status"
      aria-live="polite"
      data-testid="letter-seal"
    >
      <div style={{ width: 240, height: 170, position: 'relative', animation: A('ls-fly', 1000, 2900, 'cubic-bezier(.5,0,.8,.4)') }}>
        {/* back of the envelope */}
        <div style={{ position: 'absolute', inset: 0, background: '#E7D6AE', borderRadius: 8, boxShadow: '0 12px 30px rgba(0,0,0,.35)' }} />
        {/* the sheet */}
        <div
          style={{
            position: 'absolute',
            left: 22,
            right: 22,
            top: 16,
            height: 128,
            background: '#FBF6EA',
            borderRadius: 4,
            zIndex: 2,
            padding: '14px 16px',
            animation: A('ls-paper-in', 1100, 250),
            boxShadow: '0 1px 4px rgba(0,0,0,.2)',
          }}
          aria-hidden="true"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} style={{ height: 3, borderRadius: 2, background: '#CDBF9A', opacity: 0.7, margin: '0 0 12px', width: i === 4 ? '55%' : `${92 - (i % 2) * 8}%` }} />
          ))}
        </div>
        {/* front pocket */}
        <svg viewBox="0 0 240 170" width="240" height="170" style={{ position: 'absolute', inset: 0, zIndex: 3 }} aria-hidden="true">
          <path d="M0 8 Q0 0 8 0 L8 0 L120 92 L232 0 Q240 0 240 8 L240 162 Q240 170 232 170 L8 170 Q0 170 0 162 Z" fill="none" />
          <polygon points="0,170 0,38 124,104" fill="#F0E2BC" />
          <polygon points="240,170 240,38 116,104" fill="#F0E2BC" />
          <polygon points="0,170 240,170 120,88" fill="#F6EBCB" />
        </svg>
        {/* the flap: opens upwards at first, folds down over the pocket */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: 240,
            height: 104,
            background: '#EBD9AA',
            clipPath: 'polygon(0 0, 100% 0, 100% 36.5%, 50% 100%, 0 36.5%)',
            transformOrigin: 'top center',
            transform: still ? 'scaleY(1)' : 'scaleY(-1)',
            zIndex: still ? 5 : 1,
            animation: A('ls-flap', 800, 1500, 'ease-in-out'),
          }}
          aria-hidden="true"
        />
        {/* wax seal */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 98,
            width: 46,
            height: 46,
            borderRadius: '50%',
            zIndex: 6,
            transform: 'translate(-50%, -50%)',
            background: 'radial-gradient(circle at 35% 30%, #D9775C, #B5523B 60%, #8F3C2B)',
            boxShadow: '0 3px 8px rgba(0,0,0,.35), inset 0 0 0 3px rgba(255,255,255,.12)',
            color: 'rgba(255,255,255,.85)',
            fontSize: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            animation: A('ls-seal', 520, 2300, 'cubic-bezier(.3,1.4,.5,1)'),
          }}
          aria-hidden="true"
        >
          ♡
        </div>
        {/* sparkles when the seal lands */}
        {!still &&
          SPARKS.map((s, i) => (
            <span
              key={i}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '50%',
                top: 98,
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#F4D58D',
                zIndex: 7,
                ['--dx' as string]: s.dx,
                ['--dy' as string]: s.dy,
                animation: `ls-spark 900ms ease-out ${2450 + i * 40}ms both`,
              }}
            />
          ))}
      </div>
      <p className="text-[17px] text-white mt-10 text-center" style={{ fontFamily: 'var(--font-display)', animation: A('ls-rise', 600, 2500) }}>
        {en ? 'Your letter is sealed.' : 'Dein Brief ist versiegelt.'}
      </p>
      <p className="text-[13.5px] text-white/85 mt-1.5 text-center" style={{ animation: A('ls-rise', 600, 2750) }}>
        {en ? `It will find you on ${when}.` : `Er findet dich am ${when}.`}
      </p>
    </div>,
    document.body,
  );
}
