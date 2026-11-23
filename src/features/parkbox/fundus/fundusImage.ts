/**
 * Verkleinert ein Bild zum Ablegen im Fundus: lange Kante höchstens 1600 px, als JPEG – Screenshots bleiben gut lesbar
 * (auch für die Texterkennung), brauchen aber meist nur 150–400 KB statt mehrerer MB. Nichts verlässt das Gerät.
 */
export const FUNDUS_MAX_EDGE = 1600;

export async function shrinkForFundus(file: File | Blob, maxEdge = FUNDUS_MAX_EDGE): Promise<Blob | null> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('decode'));
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // weißer Grund: durchsichtige PNGs würden sonst schwarz
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    return blob;
  } catch {
    return null;
  }
}
