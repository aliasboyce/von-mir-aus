import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message?: string;
}

/**
 * Without this, any render error anywhere in the tree unmounts the
 * entire app, leaving a genuinely blank white screen with no way to
 * recover except a hard reload — which is exactly what "click Weiter,
 * then nothing shows up" looks like from the outside. This turns that
 * into a calm, recoverable message instead, and is a structural safety
 * net for the whole app, not just the tour.
 *
 * Deliberately plain inline styles, not the app's CSS custom properties
 * — if something is broken badly enough to reach here, the theme system
 * itself might be part of what's unhappy, so this stays as simple and
 * dependency-free as possible.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Nach einem Update fehlt einer offenen/gemerkten Seite manchmal eine alte Datei. Dann hilft ein
    // frischer Start – einmal automatisch, ohne dass jemand etwas tun muss (kein Dauer-Neuladen).
    const msg = String(error?.message ?? '');
    if (/dynamically imported module|Importing a module script|Unexpected token '<'|Load failed|Failed to fetch/i.test(msg)) {
      try {
        if (sessionStorage.getItem('vma-auto-reload') !== '1') {
          sessionStorage.setItem('vma-auto-reload', '1');
          void this.handleReload();
        }
      } catch { /* ignore */ }
    }
    // eslint-disable-next-line no-console
    console.error('App render error caught by ErrorBoundary:', error, info.componentStack);
  }

  // „Zur Startseite“ muss auch dann etwas tun, wenn man schon auf „/“ ist: dort ändert ein bloßes
  // location.href nichts (kein Neuladen). Darum: alte Offline-Hülle verwerfen und wirklich neu laden.
  handleReload = async () => {
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((regs ?? []).map((r) => r.unregister()));
      const keys = await window.caches?.keys?.();
      await Promise.all((keys ?? []).map((k) => window.caches.delete(k)));
    } catch { /* ignore */ }
    window.location.replace(`/?neu=${Date.now()}`);
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '32px 24px',
            textAlign: 'center',
            fontFamily: 'system-ui, sans-serif',
            background: '#faf8f5',
            color: '#3a3530',
          }}
        >
          <p style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Kurz nicht verfügbar</p>
          <p style={{ fontSize: 14, color: '#75706a', marginBottom: 24, maxWidth: 320, lineHeight: 1.5 }}>
            Da ist etwas schiefgelaufen. Deine gespeicherten Daten sind davon nicht betroffen. Ein Neustart hilft meistens.
          </p>
          <button
            onClick={this.handleReload}
            style={{
              padding: '10px 24px',
              borderRadius: 999,
              border: 'none',
              background: '#5C7ACB',
              color: '#fff',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Zur Startseite
          </button>
          {this.state.message && (
            <p style={{ fontSize: 11, color: '#a09a93', marginTop: 20, maxWidth: 320, wordBreak: 'break-word' }}>
              {this.state.message.slice(0, 160)}
            </p>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
