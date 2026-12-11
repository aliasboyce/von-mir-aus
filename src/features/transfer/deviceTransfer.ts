import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { buildBackupBlob, parseBackupFile, type BackupFile } from '../../services/backup';

/**
 * Gerät → Gerät, ohne Konto und ohne Datenserver.
 * Die beiden Geräte finden sich über einen kurzen 6-stelligen Code (ein öffentlicher Vermittler stellt nur die Verbindung her),
 * die Daten selbst laufen verschlüsselt direkt von einem Gerät zum anderen (WebRTC).
 * Zusätzlich muss das sendende Gerät die Verbindung bestätigen und das empfangende die Übernahme.
 */

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // ohne I, L, O, 0, 1 – nicht zu verwechseln
const CODE_LEN = 6;
const PREFIX = 'vma-';
const CHUNK = 64 * 1024; // Bytes pro Teilstück (PeerJS setzt größere Binärnachrichten selbst wieder zusammen)
export const CODE_LIFETIME_MS = 10 * 60 * 1000;

export function newCode(): string {
  const bytes = new Uint8Array(CODE_LEN);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const formatCode = (c: string) => `${c.slice(0, 3)}-${c.slice(3)}`;
/** tolerant: Leerzeichen, Bindestrich, Kleinbuchstaben, häufige Verwechslungen */
export function cleanCode(raw: string): string {
  return raw.toUpperCase().replace(/O/g, '').replace(/[^A-Z0-9]/g, '').replace(/I/g, '').replace(/L/g, '').replace(/[01]/g, '').slice(0, CODE_LEN);
}
export const isCompleteCode = (c: string) => c.length === CODE_LEN;

/** nur zum Testen: anderer Vermittler (z. B. lokal). Normalbetrieb: der öffentliche Standard. */
function peerOptions(): PeerOptions {
  try {
    const raw = window.localStorage.getItem('vma-peer-test');
    if (raw) return JSON.parse(raw);
  } catch { /* Standard */ }
  return {};
}

export interface Meta { len: number; chunks: number; exportedAt: string; areas: number; media: number }

export type SendState =
  | { s: 'starting' }
  | { s: 'waiting'; code: string; expiresAt: number }
  | { s: 'ask' }
  | { s: 'preparing' }
  | { s: 'sending'; pct: number }
  | { s: 'done' }
  | { s: 'expired' }
  | { s: 'denied' }
  | { s: 'error'; reason: 'broker' | 'lost' | 'other' };

export interface SendSession { confirm: () => void; deny: () => void; close: () => void }

/** Sender: erzeugt den Code und wartet. */
export function startSending(onState: (s: SendState) => void): SendSession {
  const code = newCode();
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (s: SendState) => { if (!finished) onState(s); };
  const end = (last?: SendState) => {
    if (last) set(last);
    finished = true;
    if (timer) clearTimeout(timer);
    try { conn?.close(); } catch { /* ignore */ }
    try { peer?.destroy(); } catch { /* ignore */ }
  };
  onState({ s: 'starting' });
  try {
    peer = new Peer(PREFIX + code, peerOptions());
  } catch {
    onState({ s: 'error', reason: 'other' });
    return { confirm: () => undefined, deny: () => undefined, close: () => undefined };
  }
  peer.on('open', () => {
    const expiresAt = Date.now() + CODE_LIFETIME_MS;
    set({ s: 'waiting', code, expiresAt });
    timer = setTimeout(() => end({ s: 'expired' }), CODE_LIFETIME_MS);
  });
  peer.on('error', (e: { type?: string }) => {
    if (e.type === 'unavailable-id') { end({ s: 'error', reason: 'other' }); return; }
    end({ s: 'error', reason: e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed' ? 'broker' : 'other' });
  });
  peer.on('connection', (c) => {
    if (conn) { c.on('open', () => c.close()); return; } // nur ein Gerät
    conn = c;
    c.on('open', () => set({ s: 'ask' }));
    c.on('close', () => { if (!finished && sentDone === false && sending) end({ s: 'error', reason: 'lost' }); });
    c.on('data', (d) => {
      const m = d as { t?: string };
      if (m.t === 'ok') end({ s: 'done' });
    });
  });
  let sending = false;
  let sentDone = false;
  async function go() {
    if (!conn || sending) return;
    sending = true;
    set({ s: 'preparing' });
    try {
      const { blob } = await buildBackupBlob();
      const text = await blob.text();
      const bytes = new TextEncoder().encode(text);
      const parsed = parseBackupFile(text) as BackupFile | null;
      const chunks = Math.ceil(bytes.length / CHUNK);
      conn.send({ t: 'meta', len: bytes.length, chunks, exportedAt: parsed?.exportedAt ?? new Date().toISOString(), areas: parsed ? Object.keys(parsed.data).length : 0, media: parsed ? Object.keys(parsed.media ?? {}).length : 0 } satisfies Meta & { t: string });
      const dc = conn.dataChannel;
      for (let i = 0; i < chunks; i++) {
        if (finished) return;
        while (dc && dc.bufferedAmount > 1024 * 1024) await new Promise((r) => setTimeout(r, 30));
        conn.send({ t: 'c', d: bytes.slice(i * CHUNK, (i + 1) * CHUNK).buffer });
        if (i % 8 === 0) set({ s: 'sending', pct: Math.round((i / chunks) * 100) });
      }
      conn.send({ t: 'end' });
      sentDone = true;
      set({ s: 'sending', pct: 100 });
    } catch {
      end({ s: 'error', reason: 'other' });
    }
  }
  return {
    confirm: () => { void go(); },
    deny: () => { try { conn?.send({ t: 'denied' }); } catch { /* ignore */ } setTimeout(() => end({ s: 'denied' }), 200); },
    close: () => end(),
  };
}

export type ReceiveState =
  | { s: 'connecting' }
  | { s: 'waiting' } // Sender muss bestätigen
  | { s: 'receiving'; pct: number }
  | { s: 'ready'; meta: Meta; text: string }
  | { s: 'denied' }
  | { s: 'error'; reason: 'nocode' | 'broker' | 'lost' | 'other' };

export interface ReceiveSession { close: () => void }

/** Empfänger: verbindet sich mit dem Code und sammelt die Daten ein (nichts wird übernommen, bevor die Person bestätigt). */
export function startReceiving(code: string, onState: (s: ReceiveState) => void): ReceiveSession {
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let finished = false;
  let gotAll = false;
  const set = (s: ReceiveState) => { if (!finished) onState(s); };
  const end = (last?: ReceiveState) => {
    if (last) set(last);
    finished = true;
    try { conn?.close(); } catch { /* ignore */ }
    try { peer?.destroy(); } catch { /* ignore */ }
  };
  onState({ s: 'connecting' });
  try {
    peer = new Peer(peerOptions());
  } catch {
    onState({ s: 'error', reason: 'other' });
    return { close: () => undefined };
  }
  const parts: Uint8Array[] = [];
  let received = 0;
  let meta: Meta | null = null;
  peer.on('open', () => {
    if (!peer) return;
    conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'binary' });
    const to = setTimeout(() => { if (!finished && !meta && !gotAll) end({ s: 'error', reason: 'nocode' }); }, 45000);
    conn.on('open', () => { set({ s: 'waiting' }); });
    conn.on('close', () => { clearTimeout(to); if (!finished && !gotAll) end({ s: 'error', reason: 'lost' }); });
    conn.on('data', (d) => {
      const m = d as { t?: string; d?: ArrayBufferLike | Uint8Array } & Partial<Meta>;
      if (m.t === 'denied') { clearTimeout(to); end({ s: 'denied' }); return; }
      if (m.t === 'meta') { clearTimeout(to); meta = { len: m.len ?? 0, chunks: m.chunks ?? 0, exportedAt: m.exportedAt ?? '', areas: m.areas ?? 0, media: m.media ?? 0 }; set({ s: 'receiving', pct: 0 }); return; }
      if (m.t === 'c' && m.d) {
        const u = m.d instanceof Uint8Array ? m.d : new Uint8Array(m.d);
        parts.push(u);
        received += u.length;
        if (meta && parts.length % 8 === 0) set({ s: 'receiving', pct: Math.min(99, Math.round((parts.length / Math.max(1, meta.chunks)) * 100)) });
        return;
      }
      if (m.t === 'end' && meta) {
        if (received !== meta.len) { end({ s: 'error', reason: 'lost' }); return; }
        const all = new Uint8Array(received);
        let off = 0;
        for (const u of parts) { all.set(u, off); off += u.length; }
        const text = new TextDecoder().decode(all);
        gotAll = true;
        try { conn?.send({ t: 'ok' }); } catch { /* ignore */ }
        set({ s: 'ready', meta, text });
      }
    });
  });
  peer.on('error', (e: { type?: string }) => {
    if (e.type === 'peer-unavailable') { end({ s: 'error', reason: 'nocode' }); return; }
    end({ s: 'error', reason: e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed' ? 'broker' : 'other' });
  });
  return { close: () => end() };
}

/** Sicherungsdatei vom jetzigen Stand (damit nichts verloren geht) – wird heruntergeladen. */
export async function downloadSafetyCopy(): Promise<void> {
  const { blob } = await buildBackupBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `von-mir-aus-vor-dem-Wechsel-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
