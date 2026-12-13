import { describe, expect, it } from 'vitest';
import { inspectJpegMetadata } from './exifTools';
import { buildRasterPdf, getJpegDimensions } from './pdfBuilder';
import { auditPdfBytes } from './pdfVerifier';
import {
  buildSampleSensitivePdfBytes,
  bytesToBase64Chunked,
  injectSampleExifSegment,
} from './sampleDocs';

// Minimal valid 1x1 JPEG bytes with SOF0 marker
const MINIMAL_CLEAN_JPEG = new Uint8Array([
  0xff, 0xd8, // SOI
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, 0x01, 0x11, 0x00, // SOF0: 32x16
  0xff, 0xd9, // EOI
]);

describe('PDF builder and verifier', () => {
  it('detects selectable text/fonts in the synthetic sensitive sample PDF', () => {
    const samplePdf = buildSampleSensitivePdfBytes();
    const audit = auditPdfBytes(samplePdf);
    expect(audit.hasPdfHeader).toBe(true);
    expect(audit.fontObjects).toBeGreaterThan(0);
    expect(audit.textOperators).toBeGreaterThan(0);
    expect(audit.passed).toBe(false);
  });

  it('builds a zero-text-layer raster PDF passing all byte audit checks', () => {
    const dims = getJpegDimensions(MINIMAL_CLEAN_JPEG);
    expect(dims).toEqual({ width: 32, height: 16 });

    const outPdf = buildRasterPdf([
      {
        jpegBytes: MINIMAL_CLEAN_JPEG,
        pixelWidth: 32,
        pixelHeight: 16,
        widthPt: 612,
        heightPt: 792,
      },
    ]);
    const audit = auditPdfBytes(outPdf);
    expect(audit.hasPdfHeader).toBe(true);
    expect(audit.fontObjects).toBe(0);
    expect(audit.textOperators).toBe(0);
    expect(audit.metadataDicts).toBe(0);
    expect(audit.annotations).toBe(0);
    expect(audit.passed).toBe(true);
  });
});

describe('EXIF & GPS inspector', () => {
  it('detects injected Camera, Timestamp, and GPS coordinates, and reports 0 on clean JPEG', () => {
    const cleanAudit = inspectJpegMetadata(MINIMAL_CLEAN_JPEG);
    expect(cleanAudit.isJpeg).toBe(true);
    expect(cleanAudit.totalTagsFound).toBe(0);
    expect(cleanAudit.gpsFound).toBe(false);

    const dirtyJpeg = injectSampleExifSegment(MINIMAL_CLEAN_JPEG);
    const dirtyAudit = inspectJpegMetadata(dirtyJpeg);
    expect(dirtyAudit.app1Found).toBe(true);
    expect(dirtyAudit.gpsFound).toBe(true);
    expect(dirtyAudit.totalTagsFound).toBeGreaterThanOrEqual(5);
    expect(dirtyAudit.items.some((x) => x.tag === 'GPS Latitude')).toBe(true);
    expect(dirtyAudit.items.some((x) => x.tag === 'Camera Model')).toBe(true);
  });

  it('encodes >100KB buffers via bytesToBase64Chunked without stack overflow', () => {
    const big = new Uint8Array(120_000);
    for (let i = 0; i < big.length; i++) big[i] = i & 0xff;
    const b64 = bytesToBase64Chunked(big);
    expect(b64.length).toBeGreaterThan(150_000);
    expect(atob(b64.slice(0, 16)).length).toBe(12);
  });
});
