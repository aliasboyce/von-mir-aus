/**
 * Texterkennung auf dem Gerät (Tesseract). Die Programmdateien und Sprachdaten liegen in der App selbst (/ocr/) –
 * es wird nichts ins Internet geschickt. Sie werden erst geladen, wenn zum ersten Mal ein Bild erkannt wird
 * (ca. 5 MB, danach liegen sie im Gerätespeicher und die Erkennung geht auch ohne Netz).
 */
interface TessWorker {
  recognize: (img: Blob | string) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
}
interface TessLib {
  createWorker: (langs: string | string[], oem?: number, opts?: Record<string, unknown>) => Promise<TessWorker>;
}

let libPromise: Promise<TessLib> | null = null;
let workerPromise: Promise<TessWorker> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function loadLib(): Promise<TessLib> {
  if (libPromise) return libPromise;
  libPromise = new Promise<TessLib>((resolve, reject) => {
    const w = window as unknown as { Tesseract?: TessLib };
    if (w.Tesseract) return resolve(w.Tesseract);
    const s = document.createElement('script');
    s.src = '/ocr/tesseract.min.js';
    s.async = true;
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error('no lib')));
    s.onerror = () => reject(new Error('load'));
    document.head.appendChild(s);
  });
  libPromise.catch(() => { libPromise = null; });
  return libPromise;
}

function getWorker(): Promise<TessWorker> {
  if (workerPromise) return workerPromise;
  workerPromise = loadLib().then((lib) =>
    lib.createWorker(['deu', 'eng'], 1, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr',
      langPath: '/ocr/lang',
      gzip: true,
      workerBlobURL: false,
      cacheMethod: 'none',
    }),
  );
  workerPromise.catch(() => { workerPromise = null; });
  return workerPromise;
}

/** Nach einer Weile ohne Bedarf wird der Arbeiter beendet (spart Arbeitsspeicher auf dem Handy). */
function scheduleShutdown() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const p = workerPromise;
    workerPromise = null;
    void p?.then((w) => w.terminate()).catch(() => {});
  }, 60_000);
}

// Eins nach dem anderen – gleichzeitig würde ein Handy ins Schwitzen kommen.
let chain: Promise<unknown> = Promise.resolve();

/** Erkennt den Text im Bild. Gibt '' zurück, wenn nichts zu lesen war; wirft bei technischen Fehlern. */
export function recognizeText(image: Blob): Promise<string> {
  const run = chain.then(async () => {
    if (idleTimer) clearTimeout(idleTimer);
    const worker = await getWorker();
    const res = await worker.recognize(image);
    scheduleShutdown();
    return cleanOcr(res.data.text ?? '');
  });
  chain = run.catch(() => {});
  return run;
}

/** Aufräumen: Leerzeilen zusammenfassen, Zeilen mit nur Zeichensalat entfernen. */
export function cleanOcr(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => {
      if (!l) return true;
      const letters = (l.match(/\p{L}/gu) ?? []).length;
      return letters >= 2 || /\d/.test(l) ? letters / l.length > 0.3 : false;
    });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
