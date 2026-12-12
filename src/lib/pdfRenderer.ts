import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { buildRasterPdf } from './pdfBuilder';
import { auditPdfBytes, type PdfByteAudit } from './pdfVerifier';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RedactionRect {
  id: string;
  pageIndex: number; // 0-based
  xPct: number;      // 0..1
  yPct: number;      // 0..1
  wPct: number;      // 0..1
  hPct: number;      // 0..1
  style: 'blackout' | 'pixelate';
}

export interface RenderedDocPage {
  pageIndex: number;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  sourceCanvas: HTMLCanvasElement;
  previewDataUrl: string;
  selectableCharCount: number;
}

export async function loadPdfPagesLocally(pdfBytes: Uint8Array): Promise<{
  pages: RenderedDocPage[];
  totalSelectableChars: number;
}> {
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdf = await loadingTask.promise;

  const pages: RenderedDocPage[] = [];
  let totalSelectableChars = 0;

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const renderScale = Math.min(2.2, Math.max(1.5, 1400 / Math.max(1, vp1.width)));
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

    const textContent = await page.getTextContent();
    let charCount = 0;
    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string') {
        charCount += item.str.trim().length;
      }
    }
    totalSelectableChars += charCount;

    pages.push({
      pageIndex: p - 1,
      widthPx: canvas.width,
      heightPx: canvas.height,
      widthPt: vp1.width,
      heightPt: vp1.height,
      sourceCanvas: canvas,
      previewDataUrl: canvas.toDataURL('image/png'),
      selectableCharCount: charCount,
    });
  }

  return { pages, totalSelectableChars };
}

export async function loadImageAsDocPage(img: HTMLImageElement): Promise<RenderedDocPage> {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  return {
    pageIndex: 0,
    widthPx: w,
    heightPx: h,
    widthPt: (w * 72) / 150,
    heightPt: (h * 72) / 150,
    sourceCanvas: canvas,
    previewDataUrl: canvas.toDataURL('image/png'),
    selectableCharCount: 0,
  };
}

export function applyRedactionsToCanvas(
  sourceCanvas: HTMLCanvasElement,
  boxes: RedactionRect[]
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(sourceCanvas, 0, 0);

  for (const box of boxes) {
    const rx = Math.max(0, Math.round(box.xPct * out.width));
    const ry = Math.max(0, Math.round(box.yPct * out.height));
    const rw = Math.max(4, Math.round(box.wPct * out.width));
    const rh = Math.max(4, Math.round(box.hPct * out.height));

    if (box.style === 'blackout') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(rx, ry, rw, rh);
    } else {
      // Irreversible pixelation
      const block = Math.max(10, Math.round(Math.min(rw, rh) / 4));
      const smallW = Math.max(1, Math.floor(rw / block));
      const smallH = Math.max(1, Math.floor(rh / block));
      const tmp = document.createElement('canvas');
      tmp.width = smallW;
      tmp.height = smallH;
      const tctx = tmp.getContext('2d')!;
      tctx.drawImage(out, rx, ry, rw, rh, 0, 0, smallW, smallH);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, smallW, smallH, rx, ry, rw, rh);
      ctx.imageSmoothingEnabled = true;
    }
  }

  return out;
}

export interface FlattenVerificationReport {
  pdfBytes: Uint8Array;
  byteAudit: PdfByteAudit;
  beforeSelectableChars: number;
  afterSelectableChars: number;
  pageCount: number;
  fileSizeKb: number;
  previewImageDataUrls: string[];
}

export async function flattenAndVerifyDocument(
  pages: RenderedDocPage[],
  redactions: RedactionRect[],
  beforeSelectableChars: number,
  jpegQuality = 0.9
): Promise<FlattenVerificationReport> {
  const rasterPages = [];
  const previewImageDataUrls: string[] = [];

  for (const page of pages) {
    const pageBoxes = redactions.filter((r) => r.pageIndex === page.pageIndex);
    const flattenedCanvas = applyRedactionsToCanvas(page.sourceCanvas, pageBoxes);
    previewImageDataUrls.push(flattenedCanvas.toDataURL('image/png'));

    const jpegBlob = await new Promise<Blob>((resolve, reject) =>
      flattenedCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG encode failed'))),
        'image/jpeg',
        jpegQuality
      )
    );
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    rasterPages.push({
      jpegBytes,
      pixelWidth: flattenedCanvas.width,
      pixelHeight: flattenedCanvas.height,
      widthPt: page.widthPt,
      heightPt: page.heightPt,
    });
  }

  const pdfBytes = buildRasterPdf(rasterPages);
  const byteAudit = auditPdfBytes(pdfBytes);

  // Independently re-parse output PDF with pdfjs-dist to verify 0 extractable characters
  const outCopy = new Uint8Array(pdfBytes.byteLength);
  outCopy.set(pdfBytes);
  const verifiedPdf = await pdfjsLib.getDocument({ data: outCopy }).promise;
  let afterSelectableChars = 0;
  for (let p = 1; p <= verifiedPdf.numPages; p++) {
    const pg = await verifiedPdf.getPage(p);
    const tc = await pg.getTextContent();
    for (const item of tc.items) {
      if ('str' in item && typeof item.str === 'string') {
        afterSelectableChars += item.str.trim().length;
      }
    }
  }

  return {
    pdfBytes,
    byteAudit,
    beforeSelectableChars,
    afterSelectableChars,
    pageCount: pages.length,
    fileSizeKb: Number((pdfBytes.length / 1024).toFixed(1)),
    previewImageDataUrls,
  };
}
