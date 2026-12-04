import { Component, type ReactNode } from 'react';

/** Fängt Fehler in einem einzelnen Baustein ab: er verschwindet still, der Rest der App läuft weiter. */
export class SafeBlock extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    // eslint-disable-next-line no-console
    console.error('SafeBlock:', error);
  }
  render() { return this.state.failed ? null : this.props.children; }
}
