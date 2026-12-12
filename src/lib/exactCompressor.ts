export interface CompressResult {
  blob: Blob;
  bytes: Uint8Array;
  finalBytes: number;
  finalKb: number;
  width: number;
  height: number;
  qualityUsed: number;
  hitTarget: boolean;
}

/**
 * Deterministically compresses an image to <= targetKb * 1024 bytes using binary search
 * over JPEG quality and progressive dimension scaling when needed.
 */
export async function compressToTargetKb(
  img: HTMLImageElement,
  targetKb: number
): Promise<CompressResult> {
  const maxBytes = Math.max(8 * 1024, Math.round(targetKb * 1024));
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  const encodeAt = async (scale: number, quality: number): Promise<Blob> => {
    const w = Math.max(64, Math.round(origW * scale));
    const h = Math.max(64, Math.round(origH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Compression encode failed'))),
        'image/jpeg',
        quality
      );
    });
  };

  let scale = 1.0;
  let bestBlob: Blob | null = null;
  let bestWidth = origW;
  let bestHeight = origH;
  let bestQuality = 0.92;

  for (let step = 0; step < 6; step++) {
    const maxAtScale = await encodeAt(scale, 0.94);
    if (maxAtScale.size <= maxBytes) {
      bestBlob = maxAtScale;
      bestWidth = Math.max(64, Math.round(origW * scale));
      bestHeight = Math.max(64, Math.round(origH * scale));
      bestQuality = 0.94;
      break;
    }

    const minAtScale = await encodeAt(scale, 0.28);
    if (minAtScale.size <= maxBytes) {
      // Binary search quality between 0.28 and 0.94
      let lo = 0.28;
      let hi = 0.94;
      let chosenBlob = minAtScale;
      let chosenQ = lo;
      for (let iter = 0; iter < 7; iter++) {
        const mid = (lo + hi) / 2;
        const probe = await encodeAt(scale, mid);
        if (probe.size <= maxBytes) {
          chosenBlob = probe;
          chosenQ = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      bestBlob = chosenBlob;
      bestWidth = Math.max(64, Math.round(origW * scale));
      bestHeight = Math.max(64, Math.round(origH * scale));
      bestQuality = chosenQ;
      break;
    }

    // Even quality 0.28 exceeded budget -> downscale dimensions proportionally
    bestBlob = minAtScale;
    bestWidth = Math.max(64, Math.round(origW * scale));
    bestHeight = Math.max(64, Math.round(origH * scale));
    bestQuality = 0.28;
    const ratio = Math.sqrt(maxBytes / minAtScale.size) * 0.9;
    scale = Math.max(0.15, Math.min(scale * 0.78, scale * ratio));
  }

  if (!bestBlob) {
    bestBlob = await encodeAt(0.5, 0.5);
  }
  const bytes = new Uint8Array(await bestBlob.arrayBuffer());
  return {
    blob: bestBlob,
    bytes,
    finalBytes: bytes.length,
    finalKb: Number((bytes.length / 1024).toFixed(1)),
    width: bestWidth,
    height: bestHeight,
    qualityUsed: Number(bestQuality.toFixed(2)),
    hitTarget: bytes.length <= maxBytes,
  };
}
