import { Component, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LifeBuoy, CloudSun, Calendar, Pill, Compass, Settings2 } from 'lucide-react';
import { HomePage } from './HomePage';

/**
 * Sicherheitsnetz für die Startseite: Wenn sie wegen irgendeiner Besonderheit in den gespeicherten Daten
 * nicht aufgebaut werden kann, bleibt die App trotzdem benutzbar – mit einer schlichten Startseite,
 * die zu allem Wichtigen führt. Die Daten selbst werden dabei nie angefasst.
 * Der Fehlertext steht klein darunter, damit er sich gezielt beheben lässt.
 */
class Guard extends Component<{ children: ReactNode }, { error?: string; stack?: string }> {
  state: { error?: string; stack?: string } = {};
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  componentDidCatch(e: Error, info: { componentStack?: string | null }) {
    // eslint-disable-next-line no-console
    console.error('Home crashed:', e, info.componentStack);
    this.setState({ stack: (info.componentStack ?? '').split('\n').slice(0, 4).join(' ').trim() });
    try { localStorage.setItem('innerpath:last-crash', JSON.stringify({ at: new Date().toISOString(), message: e.message, where: info.componentStack?.slice(0, 600) })); } catch { /* ignore */ }
  }
  /** frisch neu laden und dabei alte Zwischenspeicher der App verwerfen (die Daten bleiben unberührt) */
  retry = async () => {
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((regs ?? []).map((r) => r.unregister()));
      const keys = await window.caches?.keys?.();
      await Promise.all((keys ?? []).map((k) => window.caches.delete(k)));
    } catch { /* ignore */ }
    window.location.replace(`/?neu=${Date.now()}`);
  };

  render() {
    if (!this.state.error) return this.props.children;
    const item = 'flex items-center gap-3 px-4 min-h-[52px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] text-[15px]';
    return (
      <div className="px-5 pt-8 pb-6" data-testid="home-safe">
        <h1 className="text-[26px] text-[var(--color-text)]">von mir aus</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mt-1 mb-5">Die Startseite macht gerade eine Pause – alles andere geht ganz normal. Deine Daten sind sicher.</p>
        <div className="flex flex-col gap-2.5">
          <Link to="/inneres-wetter" className={item}><CloudSun size={18} /> Check-in</Link>
          <Link to="/krisenmodus" className={item}><LifeBuoy size={18} /> Krisenmodus</Link>
          <Link to="/kalender" className={item}><Calendar size={18} /> Kalender</Link>
          <Link to="/entdecken/medi-log" className={item}><Pill size={18} /> Medi-Log</Link>
          <Link to="/entdecken" className={item}><Compass size={18} /> Entdecken</Link>
          <Link to="/einstellungen" className={item}><Settings2 size={18} /> Einstellungen</Link>
        </div>
        <button type="button" onClick={() => void this.retry()} className="mt-5 text-[14px] text-[var(--color-primary)] underline underline-offset-2 min-h-[44px]" data-testid="home-safe-retry">Startseite nochmal versuchen</button>
        <p className="text-[11.5px] text-[var(--color-text-muted)] mt-3 break-words">{this.state.error.slice(0, 200)}{this.state.stack ? ` — ${this.state.stack.slice(0, 240)}` : ''}</p>
      </div>
    );
  }
}

export function HomeGuard() {
  return <Guard><HomePage /></Guard>;
}
