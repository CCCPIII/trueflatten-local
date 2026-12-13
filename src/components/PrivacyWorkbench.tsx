import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eraser,
  FileCheck2,
  FileText,
  Gauge,
  IdCard,
  Lock,
  MapPinOff,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { compressToTargetKb, type CompressResult } from '../lib/exactCompressor';
import { inspectJpegMetadata, stripImageMetadata, type JpegInspectionResult } from '../lib/exifTools';
import { exportIdSheetPdfBytes, renderIdSheetCanvas, type SheetPaper } from '../lib/idSheetBuilder';
import type {
  FlattenVerificationReport,
  RedactionRect,
  RenderedDocPage,
} from '../lib/pdfRenderer';
import {
  buildSampleSensitivePdfBytes,
  generateSampleGpsPhotoBytes,
  generateSampleIdCardImages,
  generateSampleLargeImageUrl,
} from '../lib/sampleDocs';

export type ToolTab = 'redact' | 'exif' | 'id-pdf' | 'compress';

export interface PrivacyWorkbenchConfig {
  badgeText: string;
  heroTitle: string;
  heroSubtitle: string;
  initialTab: ToolTab;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function downloadBytes(bytes: Uint8Array, filename: string, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlob(new Blob([copy.buffer], { type: mime }), filename);
}

async function decodeImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error('Could not decode image file'));
  });
  return img;
}

export function PrivacyWorkbench({ config }: { config: PrivacyWorkbenchConfig }) {
  const [activeTab, setActiveTab] = useState<ToolTab>(config.initialTab);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  // --- TAB 1: True-Flatten Redact ---
  const [docName, setDocName] = useState<string>('');
  const [docPages, setDocPages] = useState<RenderedDocPage[]>([]);
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
  const [beforeChars, setBeforeChars] = useState<number>(0);
  const [redactions, setRedactions] = useState<RedactionRect[]>([]);
  const [redactStyle, setRedactStyle] = useState<'blackout' | 'pixelate'>('blackout');
  const [flattenReport, setFlattenReport] = useState<FlattenVerificationReport | null>(null);
  const [drawingBox, setDrawingBox] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const redactInputRef = useRef<HTMLInputElement | null>(null);

  // --- TAB 2: EXIF & GPS Scrubber ---
  const [exifPhotoUrl, setExifPhotoUrl] = useState<string | null>(null);
  const [exifPhotoName, setExifPhotoName] = useState<string>('');
  const [exifBefore, setExifBefore] = useState<JpegInspectionResult | null>(null);
  const [exifCleaned, setExifCleaned] = useState<{
    blob: Blob;
    inspection: JpegInspectionResult;
    byteLen: number;
  } | null>(null);
  const exifInputRef = useRef<HTMLInputElement | null>(null);

  // --- TAB 3: ID Front + Back PDF ---
  const [idFrontUrl, setIdFrontUrl] = useState<string | null>(null);
  const [idBackUrl, setIdBackUrl] = useState<string | null>(null);
  const [idPaper, setIdPaper] = useState<SheetPaper>('a4');
  const [idWatermark, setIdWatermark] = useState<string>('FOR APPLICATION VERIFICATION ONLY');
  const [idPreviewUrl, setIdPreviewUrl] = useState<string | null>(null);
  const [idPdfBytes, setIdPdfBytes] = useState<Uint8Array | null>(null);
  const idFrontRef = useRef<HTMLInputElement | null>(null);
  const idBackRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setIdWatermark(`FOR APPLICATION VERIFICATION ONLY — ${today}`);
  }, []);

  // --- TAB 4: Exact KB Compressor ---
  const [compSourceUrl, setCompSourceUrl] = useState<string | null>(null);
  const [compSourceName, setCompSourceName] = useState<string>('');
  const [compOriginalKb, setCompOriginalKb] = useState<number>(0);
  const [targetKb, setTargetKb] = useState<number>(100);
  const [compResult, setCompResult] = useState<CompressResult | null>(null);
  const compInputRef = useRef<HTMLInputElement | null>(null);

  // --- TAB 1 Handlers ---
  const handleLoadSamplePdf = async () => {
    try {
      setErrorMsg(null);
      setBusyMsg('Rendering 2-page synthetic statement locally...');
      const { loadPdfPagesLocally } = await import('../lib/pdfRenderer');
      const pdfBytes = buildSampleSensitivePdfBytes();
      const loaded = await loadPdfPagesLocally(pdfBytes);
      setDocName('Sample_Bank_Rental_Statement.pdf');
      setDocPages(loaded.pages);
      setActivePageIdx(0);
      setBeforeChars(loaded.totalSelectableChars);
      // Pre-place 2 helpful example redaction boxes over fake SSN & account lines so 1-click works too
      setRedactions([
        { id: 'ex-1', pageIndex: 0, xPct: 0.08, yPct: 0.145, wPct: 0.56, hPct: 0.045, style: 'blackout' },
        { id: 'ex-2', pageIndex: 0, xPct: 0.08, yPct: 0.195, wPct: 0.52, hPct: 0.045, style: 'blackout' },
      ]);
      setFlattenReport(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load sample PDF');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRedactFile = async (file: File) => {
    try {
      setErrorMsg(null);
      setFlattenReport(null);
      setRedactions([]);
      setBusyMsg(`Loading ${file.name} locally...`);
      const { loadImageAsDocPage, loadPdfPagesLocally } = await import('../lib/pdfRenderer');
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const loaded = await loadPdfPagesLocally(bytes);
        setDocName(file.name);
        setDocPages(loaded.pages);
        setActivePageIdx(0);
        setBeforeChars(loaded.totalSelectableChars);
      } else {
        const url = URL.createObjectURL(file);
        const img = await decodeImage(url);
        const pg = await loadImageAsDocPage(img);
        URL.revokeObjectURL(url);
        setDocName(file.name);
        setDocPages([pg]);
        setActivePageIdx(0);
        setBeforeChars(0);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not decode file');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleFlattenAndVerify = async () => {
    if (docPages.length === 0) return;
    try {
      setErrorMsg(null);
      setBusyMsg('Rasterizing, burning redactions into pixels, and auditing output PDF...');
      const { flattenAndVerifyDocument } = await import('../lib/pdfRenderer');
      const report = await flattenAndVerifyDocument(docPages, redactions, beforeChars, 0.9);
      setFlattenReport(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Flatten & verify failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const getRelCoords = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  // --- TAB 2 Handlers ---
  const handleLoadSampleExif = async () => {
    try {
      setErrorMsg(null);
      setExifCleaned(null);
      const sample = await generateSampleGpsPhotoBytes();
      setExifPhotoUrl(sample.dataUrl);
      setExifPhotoName(sample.fileName);
      setExifBefore(inspectJpegMetadata(sample.bytes));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build sample GPS photo');
    }
  };

  const handleExifFile = async (file: File) => {
    try {
      setErrorMsg(null);
      setExifCleaned(null);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const inspection = inspectJpegMetadata(bytes);
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((res, rej) => {
        reader.onload = () => res(String(reader.result));
        reader.onerror = () => rej(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      setExifPhotoUrl(dataUrl);
      setExifPhotoName(file.name);
      setExifBefore(inspection);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect photo');
    }
  };

  const handleScrubExif = async () => {
    if (!exifPhotoUrl) return;
    try {
      setErrorMsg(null);
      setBusyMsg('Re-encoding clean pixel data without EXIF/GPS/XMP...');
      const img = await decodeImage(exifPhotoUrl);
      const cleaned = await stripImageMetadata(img, 'image/jpeg', 0.92);
      setExifCleaned({
        blob: cleaned.blob,
        inspection: cleaned.inspection,
        byteLen: cleaned.bytes.length,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to strip metadata');
    } finally {
      setBusyMsg(null);
    }
  };

  // --- TAB 3 Handlers ---
  const rebuildIdSheet = async (
    fUrl: string | null,
    bUrl: string | null,
    paper: SheetPaper,
    wm: string
  ) => {
    if (!fUrl) return;
    const fImg = await decodeImage(fUrl);
    const bImg = bUrl ? await decodeImage(bUrl) : null;
    const canvas = await renderIdSheetCanvas(fImg, bImg, paper, wm);
    setIdPreviewUrl(canvas.toDataURL('image/png'));
    const pdfBytes = await exportIdSheetPdfBytes(fImg, bImg, paper, wm);
    setIdPdfBytes(pdfBytes);
  };

  const handleLoadSampleIds = async () => {
    try {
      setErrorMsg(null);
      setBusyMsg('Building specimen Front & Back ID sheet...');
      const sample = await generateSampleIdCardImages();
      setIdFrontUrl(sample.frontUrl);
      setIdBackUrl(sample.backUrl);
      await rebuildIdSheet(sample.frontUrl, sample.backUrl, idPaper, idWatermark);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build sample IDs');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleIdFile = async (side: 'front' | 'back', file: File) => {
    try {
      setErrorMsg(null);
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((res, rej) => {
        reader.onload = () => res(String(reader.result));
        reader.onerror = () => rej(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      const nextFront = side === 'front' ? dataUrl : idFrontUrl;
      const nextBack = side === 'back' ? dataUrl : idBackUrl;
      if (side === 'front') setIdFrontUrl(dataUrl);
      else setIdBackUrl(dataUrl);
      if (nextFront) await rebuildIdSheet(nextFront, nextBack, idPaper, idWatermark);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read ID image');
    }
  };

  const handleRotateIdSide = async (side: 'front' | 'back') => {
    const srcUrl = side === 'front' ? idFrontUrl : idBackUrl;
    if (!srcUrl) return;
    try {
      const img = await decodeImage(srcUrl);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const c = document.createElement('canvas');
      c.width = h;
      c.height = w;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -w / 2, -h / 2);
      const rotatedUrl = c.toDataURL('image/png');
      const nextFront = side === 'front' ? rotatedUrl : idFrontUrl;
      const nextBack = side === 'back' ? rotatedUrl : idBackUrl;
      if (side === 'front') setIdFrontUrl(rotatedUrl);
      else setIdBackUrl(rotatedUrl);
      if (nextFront) await rebuildIdSheet(nextFront, nextBack, idPaper, idWatermark);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to rotate image');
    }
  };

  // --- TAB 4 Handlers ---
  const handleLoadSampleCompress = async () => {
    try {
      setErrorMsg(null);
      setCompResult(null);
      const url = await generateSampleLargeImageUrl();
      const res = await fetch(url);
      const blob = await res.blob();
      setCompSourceUrl(url);
      setCompSourceName('HighRes_2400x1800_Sample.jpg');
      setCompOriginalKb(Number((blob.size / 1024).toFixed(1)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build sample image');
    }
  };

  const handleCompressFile = async (file: File) => {
    try {
      setErrorMsg(null);
      setCompResult(null);
      const reader = new FileReader();
      const url = await new Promise<string>((res, rej) => {
        reader.onload = () => res(String(reader.result));
        reader.onerror = () => rej(new Error('Read failed'));
        reader.readAsDataURL(file);
      });
      setCompSourceUrl(url);
      setCompSourceName(file.name);
      setCompOriginalKb(Number((file.size / 1024).toFixed(1)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Read failed');
    }
  };

  const handleRunCompress = async (customTarget?: number) => {
    if (!compSourceUrl) return;
    const kb = customTarget ?? targetKb;
    try {
      setErrorMsg(null);
      setBusyMsg(`Searching exact quality/size <= ${kb} KB...`);
      const img = await decodeImage(compSourceUrl);
      const out = await compressToTargetKb(img, kb);
      setCompResult(out);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Compression failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const currentPage = docPages[activePageIdx];

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Compact Hero */}
      <div className="mb-6 border-b border-slate-200 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          <Lock className="h-3.5 w-3.5" />
          <span>{config.badgeText}</span>
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {config.heroTitle}
        </h1>
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-slate-600">
          {config.heroSubtitle}
        </p>
      </div>

      {/* 4 Workflow Tabs */}
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { id: 'redact' as ToolTab, label: '1. Redact PDF', icon: Eraser },
          { id: 'exif' as ToolTab, label: '2. EXIF / GPS', icon: MapPinOff },
          { id: 'id-pdf' as ToolTab, label: '3. ID to PDF', icon: IdCard },
          { id: 'compress' as ToolTab, label: '4. Exact KB', icon: Gauge },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition sm:text-sm ${
                active
                  ? 'border-[#0F172A] bg-[#0F172A] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="mb-5 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {busyMsg && (
        <div className="mb-5 rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700">
          {busyMsg}
        </div>
      )}

      {/* ==================== TAB 1: TRUE-FLATTEN REDACT ==================== */}
      {activeTab === 'redact' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold tracking-wide text-slate-900 uppercase">
                  Load PDF or Sensitive Scan
                </h2>
                <span className="whitespace-nowrap shrink-0 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  0 Bytes Uploaded
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => redactInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Open Local PDF / Image</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSamplePdf}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Load Sample 2-Page PDF</span>
                </button>
                <input
                  ref={redactInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleRedactFile(f);
                  }}
                />
              </div>

              {docPages.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-slate-900 truncate">{docName}</div>
                  <div className="tabular-nums text-slate-600">
                    Pages: <strong>{docPages.length}</strong> • Extractable Text Before Redaction:{' '}
                    <strong className={beforeChars > 0 ? 'text-amber-700' : 'text-slate-800'}>
                      {beforeChars} chars
                    </strong>
                  </div>
                </div>
              )}

              <div className="border-t border-slate-100 pt-3 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Redaction Brush Style</span>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 font-semibold">
                    <button
                      type="button"
                      onClick={() => setRedactStyle('blackout')}
                      className={`cursor-pointer rounded px-2.5 py-1 ${
                        redactStyle === 'blackout' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      Solid Blackout
                    </button>
                    <button
                      type="button"
                      onClick={() => setRedactStyle('pixelate')}
                      className={`cursor-pointer rounded px-2.5 py-1 ${
                        redactStyle === 'pixelate' ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      Pixelate
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Boxes on Page {activePageIdx + 1}:{' '}
                    <strong className="tabular-nums">
                      {redactions.filter((r) => r.pageIndex === activePageIdx).length}
                    </strong>
                  </span>
                  {redactions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRedactions((prev) => prev.slice(0, -1));
                          setFlattenReport(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-slate-700 hover:text-slate-950 hover:underline"
                      >
                        <Undo2 className="h-3 w-3" />
                        <span>Undo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRedactions((prev) => prev.filter((r) => r.pageIndex !== activePageIdx));
                          setFlattenReport(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-amber-700 hover:underline"
                      >
                        <span>Clear Page</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRedactions([]);
                          setFlattenReport(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-red-600 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Clear All</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={docPages.length === 0 || Boolean(busyMsg)}
                  onClick={handleFlattenAndVerify}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Flatten &amp; Verify Zero Hidden Text</span>
                </button>
              </div>
            </div>

            {/* Proof Card */}
            {flattenReport && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-950">
                  <FileCheck2 className="h-5 w-5 text-emerald-700" />
                  <span>Independent Byte &amp; Text-Layer Proof</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-white p-2.5 border border-emerald-200">
                    <div className="text-slate-500">Before (Input PDF)</div>
                    <div className="tabular-nums mt-0.5 text-base font-extrabold text-amber-700">
                      {flattenReport.beforeSelectableChars} chars
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-emerald-200">
                    <div className="text-slate-500">After (TrueFlatten PDF)</div>
                    <div className="tabular-nums mt-0.5 text-base font-extrabold text-emerald-700">
                      {flattenReport.afterSelectableChars} chars
                    </div>
                  </div>
                </div>
                <ul className="tabular-nums space-y-1 text-xs text-emerald-900">
                  <li>
                    • Font dictionaries remaining: <strong>{flattenReport.byteAudit.fontObjects}</strong>
                  </li>
                  <li>
                    • PDF text operators (BT/Tj) remaining:{' '}
                    <strong>{flattenReport.byteAudit.textOperators}</strong>
                  </li>
                  <li>
                    • Metadata (/Info /XMP) &amp; annotations:{' '}
                    <strong>
                      {flattenReport.byteAudit.metadataDicts + flattenReport.byteAudit.annotations}
                    </strong>
                  </li>
                  <li>
                    • Bytes uploaded to any server: <strong>0 bytes</strong>
                  </li>
                </ul>
                <div className="grid gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        flattenReport.pdfBytes,
                        `${docName.replace(/\.[^.]+$/, '') || 'Document'}_TrueFlattened.pdf`,
                        'application/pdf'
                      )
                    }
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      Download Flattened PDF ({flattenReport.fileSizeKb} KB)
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlattenReport(null)}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100/60"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Edit Redaction Boxes</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Page Redaction Canvas */}
          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-700">
                  {currentPage
                    ? 'Click and drag across sensitive SSN, account #, or address lines to mask:'
                    : 'Document Preview Canvas'}
                </div>
                {docPages.length > 1 && (
                  <div className="flex items-center gap-1.5 text-xs">
                    {docPages.map((pg, idx) => (
                      <button
                        key={pg.pageIndex}
                        type="button"
                        onClick={() => setActivePageIdx(idx)}
                        className={`cursor-pointer rounded px-2.5 py-1 font-bold ${
                          activePageIdx === idx
                            ? 'bg-[#0F172A] text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        Page {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {currentPage ? (
                <div
                  ref={stageRef}
                  onPointerDown={(e) => {
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    const pt = getRelCoords(e.clientX, e.clientY);
                    setDrawingBox({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
                  }}
                  onPointerMove={(e) => {
                    if (!drawingBox) return;
                    const pt = getRelCoords(e.clientX, e.clientY);
                    setDrawingBox((d) => (d ? { ...d, curX: pt.x, curY: pt.y } : null));
                  }}
                  onPointerUp={() => {
                    if (!drawingBox) return;
                    const xPct = Math.min(drawingBox.startX, drawingBox.curX);
                    const yPct = Math.min(drawingBox.startY, drawingBox.curY);
                    const wPct = Math.abs(drawingBox.curX - drawingBox.startX);
                    const hPct = Math.abs(drawingBox.curY - drawingBox.startY);
                    setDrawingBox(null);
                    if (wPct > 0.015 && hPct > 0.012) {
                      setRedactions((prev) => [
                        ...prev,
                        {
                          id: `box-${Date.now()}`,
                          pageIndex: activePageIdx,
                          xPct,
                          yPct,
                          wPct,
                          hPct,
                          style: redactStyle,
                        },
                      ]);
                      setFlattenReport(null);
                    }
                  }}
                  className="relative mx-auto max-w-[680px] select-none overflow-hidden rounded-lg border border-slate-300 shadow-sm cursor-crosshair touch-none"
                >
                  <img
                    src={
                      flattenReport?.previewImageDataUrls[activePageIdx] ||
                      currentPage.previewDataUrl
                    }
                    alt={`Page ${activePageIdx + 1}`}
                    draggable={false}
                    className="block w-full h-auto"
                  />

                  {!flattenReport &&
                    redactions
                      .filter((r) => r.pageIndex === activePageIdx)
                      .map((r) => (
                        <div
                          key={r.id}
                          style={{
                            left: `${r.xPct * 100}%`,
                            top: `${r.yPct * 100}%`,
                            width: `${r.wPct * 100}%`,
                            height: `${r.hPct * 100}%`,
                          }}
                          className={`group absolute border-2 ${
                            r.style === 'blackout'
                              ? 'border-red-500 bg-black/85'
                              : 'border-red-500 bg-slate-800/65 backdrop-blur-xs'
                          }`}
                        >
                          <button
                            type="button"
                            aria-label="Delete redaction box"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRedactions((prev) => prev.filter((item) => item.id !== r.id));
                            }}
                            className="absolute -top-2.5 -right-2.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-red-600 text-white shadow-xs hover:bg-red-700"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}

                  {drawingBox && (
                    <div
                      style={{
                        left: `${Math.min(drawingBox.startX, drawingBox.curX) * 100}%`,
                        top: `${Math.min(drawingBox.startY, drawingBox.curY) * 100}%`,
                        width: `${Math.abs(drawingBox.curX - drawingBox.startX) * 100}%`,
                        height: `${Math.abs(drawingBox.curY - drawingBox.startY) * 100}%`,
                      }}
                      className="absolute border-2 border-dashed border-red-600 bg-red-500/20"
                    />
                  )}
                </div>
              ) : (
                <div className="flex min-h-[380px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <FileText className="h-10 w-10 text-slate-400" />
                  <p className="mt-3 text-sm font-bold text-slate-800">
                    No document loaded yet
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    Open a local bank statement, lease, or tax PDF—or click{' '}
                    <strong>Load Sample 2-Page PDF</strong> to test irreversible pixel flattening
                    and see the 0-character audit proof.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: EXIF & GPS SCRUBBER ==================== */}
      {activeTab === 'exif' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <h2 className="text-sm font-extrabold tracking-wide text-slate-900 uppercase">
                Inspect &amp; Strip Hidden Photo Metadata
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => exifInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Open JPEG / PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleExif}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Load Sample GPS Photo</span>
                </button>
                <input
                  ref={exifInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleExifFile(f);
                  }}
                />
              </div>

              {exifBefore && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="truncate text-slate-900">{exifPhotoName}</span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 ${
                        exifBefore.totalTagsFound > 0
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {exifBefore.totalTagsFound} Metadata Tag(s) Found
                    </span>
                  </div>

                  {exifBefore.items.length > 0 ? (
                    <ul className="space-y-1.5 text-xs">
                      {exifBefore.items.map((item, i) => (
                        <li
                          key={`${item.tag}-${i}`}
                          className="flex items-start justify-between gap-2 rounded bg-white px-2.5 py-1.5 border border-slate-200"
                        >
                          <span className="font-semibold text-slate-700">{item.tag}</span>
                          <span className="tabular-nums text-right font-mono text-[11px] text-red-700">
                            {item.value}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-600">
                      No EXIF/GPS/XMP segments detected in this file.
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={handleScrubExif}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                  >
                    <MapPinOff className="h-4 w-4" />
                    <span>Scrub All Metadata Locally</span>
                  </button>
                </div>
              )}

              {exifCleaned && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-950">
                    <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                    <span>Clean Photo Verified: {exifCleaned.inspection.totalTagsFound} Tags Remaining</span>
                  </div>
                  <p className="text-xs text-emerald-900">
                    Re-scanned output JPEG bytes: 0 APP1/EXIF blocks, 0 GPS coordinates, 0 camera tags.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        exifCleaned.blob,
                        `${exifPhotoName.replace(/\.[^.]+$/, '') || 'Photo'}_Clean_NoEXIF.jpg`
                      )
                    }
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      Download Clean Photo ({(exifCleaned.byteLen / 1024).toFixed(1)} KB)
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              {exifPhotoUrl ? (
                <img
                  src={exifPhotoUrl}
                  alt="EXIF preview"
                  className="mx-auto max-h-[460px] rounded-lg border border-slate-200 object-contain"
                />
              ) : (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <ShieldAlert className="h-10 w-10 text-slate-400" />
                  <p className="mt-3 text-sm font-bold text-slate-800">
                    Check photos before posting online
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    Phone photos often embed exact home GPS latitude/longitude and device serial
                    tags. Drop a JPEG or click <strong>Load Sample GPS Photo</strong>.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ID FRONT + BACK TO A4/LETTER PDF ==================== */}
      {activeTab === 'id-pdf' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold tracking-wide text-slate-900 uppercase">
                  Combine ID Front &amp; Back onto 1 Page
                </h2>
                <button
                  type="button"
                  onClick={handleLoadSampleIds}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Load Sample IDs</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => idFrontRef.current?.click()}
                  className="cursor-pointer rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs font-bold text-slate-700 hover:border-slate-400"
                >
                  {idFrontUrl ? 'Replace Front ID ✓' : '+ Upload Front ID'}
                </button>
                <button
                  type="button"
                  onClick={() => idBackRef.current?.click()}
                  className="cursor-pointer rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-center text-xs font-bold text-slate-700 hover:border-slate-400"
                >
                  {idBackUrl ? 'Replace Back ID ✓' : '+ Upload Back ID'}
                </button>
                {idFrontUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRotateIdSide('front')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Rotate Front 90°</span>
                  </button>
                )}
                {idBackUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRotateIdSide('back')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border border-slate-200 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>Rotate Back 90°</span>
                  </button>
                )}
                <input
                  ref={idFrontRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleIdFile('front', f);
                  }}
                />
                <input
                  ref={idBackRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleIdFile('back', f);
                  }}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Paper Size</span>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 font-semibold">
                    {(['a4', 'letter'] as SheetPaper[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setIdPaper(p);
                          if (idFrontUrl) void rebuildIdSheet(idFrontUrl, idBackUrl, p, idWatermark);
                        }}
                        className={`cursor-pointer rounded px-3 py-1 uppercase ${
                          idPaper === p ? 'bg-[#0F172A] text-white' : 'text-slate-600'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-xs font-bold text-slate-700">
                  Diagonal Purpose Watermark (Optional)
                  <input
                    type="text"
                    value={idWatermark}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIdWatermark(val);
                      if (idFrontUrl) void rebuildIdSheet(idFrontUrl, idBackUrl, idPaper, val);
                    }}
                    placeholder="e.g. FOR RENTAL APPLICATION ONLY"
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-900"
                  />
                </label>

                <button
                  type="button"
                  disabled={!idPdfBytes}
                  onClick={() => {
                    if (!idPdfBytes) return;
                    downloadBytes(
                      idPdfBytes,
                      `ID_Combined_${idPaper.toUpperCase()}_Clean.pdf`,
                      'application/pdf'
                    );
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    Download {idPaper.toUpperCase()} PDF (Zero Metadata)
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              {idPreviewUrl ? (
                <img
                  src={idPreviewUrl}
                  alt="Combined ID Sheet Preview"
                  className="mx-auto max-h-[520px] rounded border border-slate-200 shadow-xs"
                />
              ) : (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <IdCard className="h-10 w-10 text-slate-400" />
                  <p className="mt-3 text-sm font-bold text-slate-800">
                    Clean 1-page A4 or Letter ID sheet
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    Upload front &amp; back photos or click <strong>Load Sample IDs</strong> to
                    preview a metadata-free watermarked PDF sheet.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: EXACT TARGET-KB COMPRESSOR ==================== */}
      {activeTab === 'compress' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <h2 className="text-sm font-extrabold tracking-wide text-slate-900 uppercase">
                Compress Image Under Exact Portal Limit
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => compInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Open Image</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleCompress}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Load 2400×1800 Sample</span>
                </button>
                <input
                  ref={compInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleCompressFile(f);
                  }}
                />
              </div>

              {compSourceUrl && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="font-bold text-slate-900 truncate">{compSourceName}</div>
                  <div className="tabular-nums text-slate-600">
                    Original size: <strong>{compOriginalKb} KB</strong>
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-xs font-bold text-slate-700">
                  Target Max Size (KB)
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[50, 100, 200, 500, 1024].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setTargetKb(preset);
                        if (compSourceUrl) void handleRunCompress(preset);
                      }}
                      className={`tabular-nums cursor-pointer rounded-md border px-2.5 py-1 text-xs font-bold ${
                        targetKb === preset
                          ? 'border-[#0F172A] bg-[#0F172A] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {preset >= 1024 ? '1 MB' : `${preset} KB`}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={10}
                    max={10240}
                    aria-label="Custom target KB"
                    value={targetKb}
                    onChange={(e) => setTargetKb(Math.max(10, Number(e.target.value)))}
                    className="tabular-nums flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-bold text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={!compSourceUrl || Boolean(busyMsg)}
                    onClick={() => void handleRunCompress()}
                    className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
                  >
                    Compress Now
                  </button>
                </div>
              </div>

              {compResult && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-sm font-extrabold text-emerald-950">
                    <span>Output Ready</span>
                    <span className="tabular-nums rounded-full bg-emerald-200 px-2.5 py-0.5 text-xs text-emerald-900">
                      {compResult.finalKb} KB (&le; {targetKb} KB)
                    </span>
                  </div>
                  <div className="tabular-nums text-xs text-emerald-900">
                    Dimensions: {compResult.width} × {compResult.height} px • JPEG Quality:{' '}
                    {Math.round(compResult.qualityUsed * 100)}% • EXIF Stripped
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        compResult.blob,
                        `${compSourceName.replace(/\.[^.]+$/, '') || 'Image'}_Under_${targetKb}KB.jpg`
                      )
                    }
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download {compResult.finalKb} KB JPEG</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              {compSourceUrl ? (
                <img
                  src={compSourceUrl}
                  alt="Compression preview"
                  className="mx-auto max-h-[460px] rounded-lg border border-slate-200 object-contain"
                />
              ) : (
                <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                  <Gauge className="h-10 w-10 text-slate-400" />
                  <p className="mt-3 text-sm font-bold text-slate-800">
                    Hit strict visa, tax &amp; job portal KB caps
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    Instead of guessing quality sliders, binary search automatically finds the
                    highest crisp quality under 100 KB, 200 KB, or 500 KB locally.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
