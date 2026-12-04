import { useMemo, useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useSettings } from '../../state/SettingsContext';
import { createId } from '../../services/storage/repository';
import { TensionScale } from './TensionScale';
import { bandForValue, polyvagalZoneForValue } from './arousalBands';
import { polyvagalRepo } from './polyvagalRepo';
import { tensionRepo } from './tensionRepo';
import { dayKeyOf } from '../reviews/reviewData';

/**
 * „Wert nachtragen“: für den Fall, dass man ganz genau weiß – um die und die Uhrzeit hatte ich diese Anspannung.
 * Der Wert landet ganz normal in der Kurve, in der Entwicklung und im PDF (er wird genauso gespeichert wie ein Check-in,
 * nur mit der gewählten Uhrzeit). Nichts davon ist Pflicht: Tag und Uhrzeit sind vorbelegt, die Notiz ist freiwillig.
 */
export function BackfillValueModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (savedAtIso: string) => void }) {
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const now = useMemo(() => new Date(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = dayKeyOf(now);
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const [day, setDay] = useState(today);
  const [time, setTime] = useState(nowTime);
  const [value, setValue] = useState(50);
  const [note, setNote] = useState('');

  const when = new Date(`${day}T${time || '00:00'}:00`);
  const valid = !Number.isNaN(when.getTime());
  const inFuture = valid && when.getTime() > Date.now() + 60_000;
  const band = bandForValue(value);

  function reset() {
    setDay(today);
    setTime(nowTime);
    setValue(50);
    setNote('');
  }

  function save() {
    if (!valid || inFuture) return;
    const iso = when.toISOString();
    polyvagalRepo.save({
      id: createId('pv'),
      createdAt: iso,
      zone: polyvagalZoneForValue(value),
      tensionValue: value,
      note: note.trim().slice(0, 400) || undefined,
    });
    // wie beim normalen Check-in: die Anspannung wird auch für den Tagesrückblick mitgeführt
    tensionRepo.save({ id: createId('tension'), createdAt: iso, value });
    onSaved(iso);
    reset();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={en ? 'Add a value for a time' : 'Wert nachtragen'} subtitle={en ? 'For a moment you remember clearly – it appears on the curve like any other value.' : 'Für einen Moment, den du genau weißt – er erscheint ganz normal in der Kurve.'}>
      <div className="flex flex-col gap-4" data-testid="backfill-modal">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]">
            {en ? 'Day' : 'Tag'}
            <input type="date" className="input" value={day} max={today} onChange={(e) => setDay(e.target.value)} data-testid="backfill-day" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]">
            {en ? 'Time' : 'Uhrzeit'}
            <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} data-testid="backfill-time" />
          </label>
        </div>
        {inFuture && (
          <p className="text-[13px] text-[var(--color-text-muted)]" data-testid="backfill-future">
            {en ? 'That time has not come yet – please choose a time that has already passed.' : 'Diese Uhrzeit liegt noch vor uns – such dir bitte einen Moment aus, der schon war.'}
          </p>
        )}

        <div>
          <p className="text-[13px] text-[var(--color-text-muted)] mb-2">{en ? 'How tense were you?' : 'Wie angespannt warst du?'}</p>
          <TensionScale value={value} onChange={setValue} />
          <p className="text-[13px] text-center mt-2 text-[var(--color-text)]" data-testid="backfill-zone">
            <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style={{ background: band.color }} />
            <BandName id={band.labelKey} />
          </p>
        </div>

        <label className="flex flex-col gap-1 text-[13px] text-[var(--color-text-muted)]">
          {en ? 'Note (optional) – what was going on?' : 'Notiz (freiwillig) – was war da los?'}
          <textarea className="input" rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder={en ? 'Short note …' : 'Kurze Notiz …'} data-testid="backfill-note" />
        </label>

        <div className="flex flex-col gap-2 pb-1">
          <Button fullWidth onClick={save} disabled={!valid || inFuture} data-testid="backfill-save">
            {en ? 'Add value' : 'Nachtragen'}
          </Button>
          <button type="button" onClick={onClose} className="min-h-[44px] text-[14px] text-[var(--color-text-muted)]">
            {en ? 'Cancel' : 'Abbrechen'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

import { useT } from '../../i18n';
function BandName({ id }: { id: string }) {
  const t = useT();
  const z = t.polyvagal.arousalZones[id as keyof typeof t.polyvagal.arousalZones];
  return <>{z?.label ?? ''}</>;
}
