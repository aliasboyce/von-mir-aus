import { useEffect, useRef, useState } from 'react';
import { TopBar } from '../../components/navigation/TopBar';
import { Button } from '../../components/ui/Button';
import { importBackup } from '../../services/backup';
import { useL } from '../projects/useL';
import { cleanCode, downloadSafetyCopy, formatCode, isCompleteCode, startReceiving, startSending, type ReceiveSession, type ReceiveState, type SendSession, type SendState } from './deviceTransfer';

type Mode = 'choose' | 'send' | 'receive';

function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-2.5 rounded-full overflow-hidden my-3" style={{ background: 'var(--color-surface-muted)' }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)', transition: 'width .3s ease' }} />
    </div>
  );
}

export function DeviceTransferPage() {
  const { L, lang } = useL();
  const [mode, setMode] = useState<Mode>('choose');

  return (
    <div className="animate-in" data-testid="transfer-page">
      <TopBar />
      <div className="px-5 pb-10">
        <h1 className="text-[24px] mb-1">{L('Auf ein anderes Gerät übertragen', 'Move to another device')}</h1>
        {mode === 'choose' && <Choose L={L} onPick={setMode} />}
        {mode === 'send' && <Send L={L} onBack={() => setMode('choose')} />}
        {mode === 'receive' && <Receive L={L} lang={lang} onBack={() => setMode('choose')} />}
      </div>
    </div>
  );
}

function Choose({ L, onPick }: { L: (de: string, en: string) => string; onPick: (m: Mode) => void }) {
  return (
    <>
      <p className="text-[14px] text-[var(--color-text-muted)] mb-5">{L('Nimm deinen kompletten Stand von einem Gerät aufs andere mit – zum Beispiel vom Handy auf den Laptop. Ohne Konto, ohne Datei.', 'Take your complete state from one device to the other – e.g. from your phone to your laptop. No account, no file.')}</p>
      <div className="flex flex-col gap-3 mb-5">
        <button type="button" onClick={() => onPick('send')} className="text-left rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 min-h-[72px]" data-testid="transfer-pick-send">
          <span className="block text-[17px] text-[var(--color-text)]">📤 {L('Dieses Gerät schickt', 'This device sends')}</span>
          <span className="block text-[13px] text-[var(--color-text-muted)]">{L('Hier ist der Stand, den ich mitnehmen will.', 'This is the state I want to take along.')}</span>
        </button>
        <button type="button" onClick={() => onPick('receive')} className="text-left rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4 min-h-[72px]" data-testid="transfer-pick-receive">
          <span className="block text-[17px] text-[var(--color-text)]">📥 {L('Dieses Gerät bekommt', 'This device receives')}</span>
          <span className="block text-[13px] text-[var(--color-text-muted)]">{L('Hier soll der Stand ankommen.', 'The state should arrive here.')}</span>
        </button>
      </div>
      <ul className="text-[13px] text-[var(--color-text-muted)] leading-relaxed flex flex-col gap-2 list-disc pl-5">
        <li>{L('Beide Geräte brauchen kurz Internet und müssen die App offen haben.', 'Both devices need internet for a moment and the app open.')}</li>
        <li>{L('Das empfangende Gerät bekommt den Stand des sendenden – was dort vorher war, wird ersetzt. Vorher kannst du dort eine Sicherungsdatei speichern lassen.', 'The receiving device gets the sender’s state – whatever was there is replaced. You can have a backup file saved there first.')}</li>
        <li>{L('Am einfachsten: immer nur auf einem Gerät arbeiten, dann übertragen, dann auf dem anderen weitermachen.', 'Easiest: work on one device at a time, then transfer, then continue on the other.')}</li>
        <li>{L('Die Daten gehen verschlüsselt direkt von Gerät zu Gerät. Zum Finden nutzt die App einen öffentlichen Vermittlungsdienst (PeerJS) – er sieht nur den kurzen Code und die Internetadressen der Geräte, nie deine Daten.', 'The data goes encrypted straight from device to device. To find each other, the app uses a public matchmaking service (PeerJS) – it only sees the short code and the devices’ internet addresses, never your data.')}</li>
      </ul>
    </>
  );
}

function Send({ L, onBack }: { L: (de: string, en: string) => string; onBack: () => void }) {
  const [st, setSt] = useState<SendState>({ s: 'starting' });
  const [left, setLeft] = useState(0);
  const sess = useRef<SendSession | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    sess.current = startSending(setSt);
    return () => sess.current?.close();
  }, [round]);
  useEffect(() => {
    if (st.s !== 'waiting') return;
    const tick = () => setLeft(Math.max(0, Math.ceil((st.expiresAt - Date.now()) / 60000)));
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, [st]);

  return (
    <div data-testid="transfer-send">
      {st.s === 'starting' && <p className="text-[14px] text-[var(--color-text-muted)] mt-4">{L('Einen Moment …', 'One moment …')}</p>}
      {st.s === 'waiting' && (
        <>
          <p className="text-[14px] text-[var(--color-text-muted)] mb-4">{L('Öffne auf dem anderen Gerät diese Seite, tippe „Dieses Gerät bekommt“ und gib diesen Code ein:', 'On the other device open this page, tap “This device receives” and enter this code:')}</p>
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] py-6 text-center mb-3">
            <span className="text-[44px] tracking-[0.12em] font-medium text-[var(--color-text)]" data-testid="transfer-code" aria-label={st.code.split('').join(' ')}>{formatCode(st.code)}</span>
          </div>
          <p className="text-[12.5px] text-[var(--color-text-faint)] text-center">{L(`Der Code gilt noch etwa ${left} Min. und nur für ein Gerät.`, `The code is valid for about ${left} more min. and for one device only.`)}</p>
        </>
      )}
      {st.s === 'ask' && (
        <div data-testid="transfer-ask">
          <p className="text-[16px] text-[var(--color-text)] mt-4 mb-1">{L('Ein Gerät möchte deine Daten abholen.', 'A device wants to fetch your data.')}</p>
          <p className="text-[14px] text-[var(--color-text-muted)] mb-4">{L('Ist das dein anderes Gerät?', 'Is that your other device?')}</p>
          <div className="flex flex-col gap-2">
            <Button fullWidth onClick={() => sess.current?.confirm()} data-testid="transfer-yes">{L('Ja, senden', 'Yes, send')}</Button>
            <Button fullWidth variant="secondary" onClick={() => sess.current?.deny()} data-testid="transfer-no">{L('Nein, das bin nicht ich', 'No, that is not me')}</Button>
          </div>
        </div>
      )}
      {st.s === 'preparing' && <p className="text-[14px] text-[var(--color-text-muted)] mt-4">{L('Ich packe alles zusammen …', 'Packing everything up …')}</p>}
      {st.s === 'sending' && (
        <div className="mt-4" data-testid="transfer-sending">
          <p className="text-[14px] text-[var(--color-text)]">{st.pct >= 100 ? L('Fast fertig – das andere Gerät prüft …', 'Almost done – the other device is checking …') : L('Ich schicke deine Daten …', 'Sending your data …')}</p>
          <Bar pct={st.pct} />
          <p className="text-[12.5px] text-[var(--color-text-faint)]">{L('Lass diese Seite so lange offen.', 'Keep this page open until it is done.')}</p>
        </div>
      )}
      {st.s === 'done' && (
        <div className="mt-4" data-testid="transfer-send-done">
          <p className="text-[17px] text-[var(--color-text)] mb-1">✅ {L('Angekommen.', 'Arrived.')}</p>
          <p className="text-[14px] text-[var(--color-text-muted)]">{L('Du kannst jetzt auf dem anderen Gerät weitermachen. Hier bleibt alles, wie es war.', 'You can continue on the other device now. Everything here stays as it was.')}</p>
        </div>
      )}
      {(st.s === 'expired' || st.s === 'denied' || st.s === 'error') && (
        <div className="mt-4" role="alert" data-testid="transfer-send-problem">
          <p className="text-[14px] text-[var(--color-text)] mb-3">
            {st.s === 'expired' ? L('Der Code ist abgelaufen.', 'The code has expired.')
              : st.s === 'denied' ? L('Abgebrochen – es wurde nichts gesendet.', 'Cancelled – nothing was sent.')
              : st.reason === 'broker' ? L('Ich komme gerade nicht ins Internet oder an den Vermittlungsdienst. Prüf die Verbindung und versuch es noch einmal.', 'I cannot reach the internet or the matchmaking service right now. Check your connection and try again.')
              : st.reason === 'lost' ? L('Die Verbindung ist abgebrochen. Es wurde nichts verändert – versuch es noch einmal.', 'The connection broke. Nothing was changed – try again.')
              : L('Das hat gerade nicht geklappt. Versuch es noch einmal.', 'That did not work. Please try again.')}
          </p>
          <Button fullWidth onClick={() => { setSt({ s: 'starting' }); setRound((r) => r + 1); }} data-testid="transfer-again">{L('Neuen Code erzeugen', 'Make a new code')}</Button>
        </div>
      )}
      {st.s !== 'done' && st.s !== 'sending' && (
        <div className="mt-5">
          <Button variant="ghost" onClick={onBack} data-testid="transfer-cancel">{L('Zurück', 'Back')}</Button>
        </div>
      )}
    </div>
  );
}

function Receive({ L, lang, onBack }: { L: (de: string, en: string) => string; lang: 'de' | 'en'; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [st, setSt] = useState<ReceiveState | null>(null);
  const [safety, setSafety] = useState(true);
  const [applying, setApplying] = useState(false);
  const [applyErr, setApplyErr] = useState('');
  const [done, setDone] = useState(false);
  const sess = useRef<ReceiveSession | null>(null);
  useEffect(() => () => sess.current?.close(), []);

  function connect() {
    if (!isCompleteCode(code)) return;
    sess.current?.close();
    sess.current = startReceiving(code, setSt);
  }
  async function apply(text: string) {
    setApplying(true);
    setApplyErr('');
    try {
      if (safety) { try { await downloadSafetyCopy(); } catch { /* die Übernahme soll daran nicht scheitern */ } }
      const r = await importBackup(text);
      if (r.ok) {
        setDone(true);
        setTimeout(() => { window.location.href = '/'; }, 1800);
      } else {
        setApplyErr(r.error === 'storage-full' ? L('Auf diesem Gerät ist nicht genug Speicherplatz. Es wurde nichts verändert.', 'Not enough storage on this device. Nothing was changed.') : L('Die Daten konnten nicht übernommen werden. Es wurde nichts verändert.', 'The data could not be applied. Nothing was changed.'));
      }
    } catch {
      setApplyErr(L('Die Daten konnten nicht übernommen werden. Es wurde nichts verändert.', 'The data could not be applied. Nothing was changed.'));
    }
    setApplying(false);
  }
  const reset = () => { sess.current?.close(); setSt(null); setCode(''); };

  if (done) {
    return (
      <div className="mt-4" data-testid="transfer-applied">
        <p className="text-[17px] text-[var(--color-text)] mb-1">✅ {L('Fertig – dein Stand ist da.', 'Done – your state is here.')}</p>
        <p className="text-[14px] text-[var(--color-text-muted)]">{L('Die App startet gleich neu.', 'The app restarts in a moment.')}</p>
      </div>
    );
  }
  return (
    <div data-testid="transfer-receive">
      {st === null && (
        <>
          <p className="text-[14px] text-[var(--color-text-muted)] mb-4">{L('Gib den Code ein, der auf dem anderen Gerät steht. (Dort: „Auf ein anderes Gerät übertragen“ → „Dieses Gerät schickt“.)', 'Enter the code shown on the other device. (There: “Move to another device” → “This device sends”.)')}</p>
          <input
            value={code.length > 3 ? `${code.slice(0, 3)}-${code.slice(3)}` : code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter') connect(); }}
            inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={8} autoFocus
            aria-label={L('Code', 'Code')} placeholder="ABC-123"
            className="input w-full text-center text-[34px] tracking-[0.12em] py-4 mb-3"
            data-testid="transfer-code-input"
          />
          <Button fullWidth onClick={connect} disabled={!isCompleteCode(code)} data-testid="transfer-connect">{L('Verbinden', 'Connect')}</Button>
          <div className="mt-4"><Button variant="ghost" onClick={onBack} data-testid="transfer-cancel">{L('Zurück', 'Back')}</Button></div>
        </>
      )}
      {st?.s === 'connecting' && <p className="text-[14px] text-[var(--color-text-muted)] mt-4" data-testid="transfer-connecting">{L('Ich suche dein anderes Gerät …', 'Looking for your other device …')}</p>}
      {st?.s === 'waiting' && (
        <p className="text-[15px] text-[var(--color-text)] mt-4" data-testid="transfer-waiting">{L('Gefunden. Bitte bestätige jetzt auf dem anderen Gerät mit „Ja, senden“.', 'Found. Please confirm on the other device with “Yes, send”.')}</p>
      )}
      {st?.s === 'receiving' && (
        <div className="mt-4" data-testid="transfer-receiving">
          <p className="text-[14px] text-[var(--color-text)]">{L('Deine Daten kommen an …', 'Your data is arriving …')}</p>
          <Bar pct={st.pct} />
          <p className="text-[12.5px] text-[var(--color-text-faint)]">{L('Lass diese Seite so lange offen.', 'Keep this page open until it is done.')}</p>
        </div>
      )}
      {st?.s === 'ready' && (
        <div className="mt-4" data-testid="transfer-ready">
          <p className="text-[16px] text-[var(--color-text)] mb-1">✅ {L('Alles ist angekommen.', 'Everything has arrived.')}</p>
          <p className="text-[14px] text-[var(--color-text-muted)] mb-4">
            {L(`Stand vom ${st.meta.exportedAt ? new Date(st.meta.exportedAt).toLocaleString('de-DE', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '?'} · ${st.meta.areas} Bereiche${st.meta.media ? `, ${st.meta.media} eigene Fotos/Videos/Töne` : ''}.`,
              `State from ${st.meta.exportedAt ? new Date(st.meta.exportedAt).toLocaleString('en-GB', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '?'} · ${st.meta.areas} areas${st.meta.media ? `, ${st.meta.media} own photos/videos/sounds` : ''}.`)}
          </p>
          <p className="text-[14px] text-[var(--color-text)] mb-3">{L('Jetzt übernehmen? Das ersetzt alles, was auf diesem Gerät gerade in der App steht.', 'Apply it now? This replaces everything currently in the app on this device.')}</p>
          <label className="flex items-start gap-2.5 mb-4 min-h-[44px] cursor-pointer">
            <input type="checkbox" className="mt-0.5 w-5 h-5" checked={safety} onChange={(e) => setSafety(e.target.checked)} data-testid="transfer-safety" />
            <span className="text-[13.5px] text-[var(--color-text)]">{L('Meinen jetzigen Stand vorher als Datei sichern (empfohlen)', 'Save my current state as a file first (recommended)')}</span>
          </label>
          {applyErr && <p className="text-[13px] text-[var(--color-danger)] mb-3" role="alert">{applyErr}</p>}
          <div className="flex flex-col gap-2">
            <Button fullWidth onClick={() => void apply(st.text)} disabled={applying} data-testid="transfer-apply">{applying ? L('Übernehme …', 'Applying …') : L('Ja, übernehmen', 'Yes, apply')}</Button>
            <Button fullWidth variant="secondary" onClick={reset} disabled={applying} data-testid="transfer-discard">{L('Nein, doch nicht', 'No, never mind')}</Button>
          </div>
        </div>
      )}
      {(st?.s === 'denied' || st?.s === 'error') && (
        <div className="mt-4" role="alert" data-testid="transfer-receive-problem">
          <p className="text-[14px] text-[var(--color-text)] mb-3">
            {st.s === 'denied' ? L('Das andere Gerät hat abgebrochen. Es wurde nichts verändert.', 'The other device cancelled. Nothing was changed.')
              : st.reason === 'nocode' ? L('Dieses Gerät habe ich nicht gefunden. Stimmt der Code? Er gilt nur ein paar Minuten – auf dem anderen Gerät gibt es einen neuen.', 'I could not find that device. Is the code right? It is only valid for a few minutes – the other device can make a new one.')
              : st.reason === 'broker' ? L('Ich komme gerade nicht ins Internet oder an den Vermittlungsdienst. Prüf die Verbindung und versuch es noch einmal.', 'I cannot reach the internet or the matchmaking service right now. Check your connection and try again.')
              : st.reason === 'lost' ? L('Die Verbindung ist abgebrochen. Es wurde nichts verändert – versuch es noch einmal.', 'The connection broke. Nothing was changed – try again.')
              : L('Das hat gerade nicht geklappt. Versuch es noch einmal.', 'That did not work. Please try again.')}
          </p>
          <Button fullWidth onClick={reset} data-testid="transfer-again">{L('Noch einmal versuchen', 'Try again')}</Button>
        </div>
      )}
      <span className="hidden">{lang}</span>
    </div>
  );
}
