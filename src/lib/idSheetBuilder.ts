import { buildRasterPdf } from './pdfBuilder';

export type SheetPaper = 'a4' | 'letter';

const PAPER_PT: Record<SheetPaper, { widthPt: number; heightPt: number }> = {
  a4: { widthPt: 595.28, heightPt: 841.89 },
  letter: { widthPt: 612, heightPt: 792 },
};

/**
 * Renders Front + Back ID images cleanly onto a single A4 or US Letter page (200 DPI)
 * with optional diagonal purpose watermark, and exports a metadata-free raster PDF.
 */
export async function renderIdSheetCanvas(
  frontImg: HTMLImageElement,
  backImg: HTMLImageElement | null,
  paper: SheetPaper,
  watermarkText: string
): Promise<HTMLCanvasElement> {
  const { widthPt, heightPt } = PAPER_PT[paper];
  const dpiScale = 200 / 72;
  const cw = Math.round(widthPt * dpiScale);
  const ch = Math.round(heightPt * dpiScale);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);

  const margin = Math.round(cw * 0.1);
  const boxW = cw - margin * 2;
  const boxH = Math.round((ch - margin * 3) / 2);

  const drawFitted = (img: HTMLImageElement, topY: number, label: string) => {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.min(boxW / iw, boxH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) / 2;
    const dy = topY + (boxH - dh) / 2;

    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, dw, dh);

    ctx.fillStyle = '#64748B';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(label, dx, Math.max(36, dy - 14));
  };

  drawFitted(frontImg, margin, 'FRONT SIDE');
  if (backImg) {
    drawFitted(backImg, margin * 2 + boxH, 'BACK SIDE');
  }

  const wm = watermarkText.trim();
  if (wm) {
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate(-Math.PI / 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.textAlign = 'center';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText(wm, 0, -240);
    ctx.fillText(wm, 0, 260);
    ctx.restore();
  }

  return canvas;
}

export async function exportIdSheetPdfBytes(
  frontImg: HTMLImageElement,
  backImg: HTMLImageElement | null,
  paper: SheetPaper,
  watermarkText: string
): Promise<Uint8Array> {
  const canvas = await renderIdSheetCanvas(frontImg, backImg, paper, watermarkText);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEG encode failed'))), 'image/jpeg', 0.92)
  );
  const jpegBytes = new Uint8Array(await blob.arrayBuffer());
  const { widthPt, heightPt } = PAPER_PT[paper];
  return buildRasterPdf([
    {
      jpegBytes,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      widthPt,
      heightPt,
    },
  ]);
}
