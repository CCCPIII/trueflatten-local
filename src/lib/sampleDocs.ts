import { buildRasterPdf } from './pdfBuilder';

function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(len);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/**
 * Generates a real 2-page synthetic Rental / Bank Statement PDF containing selectable
 * Helvetica text streams (fake SSN, account number, phone) so users & tests can see
 * selectable characters BEFORE redaction and 0 characters AFTER TrueFlatten.
 */
export function buildSampleSensitivePdfBytes(): Uint8Array {
  const page1Stream = [
    'BT',
    '/F1 18 Tf 54 770 Td (MONTHLY BANK & RENTAL VERIFICATION STATEMENT) Tj',
    '/F1 11 Tf 0 -28 Td (Account Holder: Alex Mercer   |   Statement Period: Nov 2026) Tj',
    '0 -22 Td (SSN / Tax ID: 123-45-6789   [SENSITIVE - REDACT BEFORE SENDING]) Tj',
    '0 -22 Td (Checking Account #: 4490-8812-0039   Routing: 021000021) Tj',
    '0 -22 Td (Phone: (555) 019-2834   Email: alex.mercer.sample@example.invalid) Tj',
    '0 -22 Td (Home Address: 742 Evergreen Terrace, Apt 4B, Springfield) Tj',
    '0 -32 Td (Summary Balances (OK to keep visible):) Tj',
    '0 -20 Td (Opening Balance: $4,820.00    Ending Balance: $5,410.50) Tj',
    '0 -20 Td (Employer Payroll Deposit: +$3,200.00   Rent Paid: -$1,650.00) Tj',
    'ET',
  ].join('\n');

  const page2Stream = [
    'BT',
    '/F1 16 Tf 54 770 Td (PAGE 2 — REFERENCE & EMERGENCY CONTACT) Tj',
    '/F1 11 Tf 0 -28 Td (Driver License #: DL-9981-4420-CA) Tj',
    '0 -22 Td (Emergency Contact SSN: 987-65-4321) Tj',
    '0 -22 Td (Direct Deposit Verification Code: VERIFY-88219) Tj',
    '0 -30 Td (Tip: Draw red boxes over sensitive lines and click Flatten & Verify.) Tj',
    'ET',
  ].join('\n');

  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>\nendobj\n',
    `4 0 obj\n<< /Length ${page1Stream.length} >>\nstream\n${page1Stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    `6 0 obj\n<< /Length ${page2Stream.length} >>\nstream\n${page2Stream}\nendstream\nendobj\n`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const header = '%PDF-1.4\n';
  let cursor = header.length;
  const offsets: number[] = [];
  for (const o of objs) {
    offsets.push(cursor);
    cursor += o.length;
  }
  const xref = [
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`,
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
  ].join('');
  const trailer = `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;

  return concat([ascii(header), ...objs.map(ascii), ascii(xref), ascii(trailer)]);
}

function writeU16BE(buf: number[], val: number) {
  buf.push((val >> 8) & 0xff, val & 0xff);
}

function writeU32BE(buf: number[], val: number) {
  buf.push((val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff);
}

function writeStrBytes(buf: number[], s: string) {
  for (let i = 0; i < s.length; i++) buf.push(s.charCodeAt(i) & 0xff);
}

/**
 * Injects a synthetic Big-Endian ("MM") EXIF APP1 segment containing Camera Make/Model,
 * Software, DateTime, and GPS coordinates (37°46'30" N, 122°25'10" W) into a JPEG.
 */
export function injectSampleExifSegment(cleanJpeg: Uint8Array): Uint8Array {
  if (cleanJpeg.length < 4 || cleanJpeg[0] !== 0xff || cleanJpeg[1] !== 0xd8) {
    throw new Error('Expected valid JPEG');
  }

  // Build TIFF payload starting at offset 0 of TIFF block
  const tiff: number[] = [];
  // TIFF header: "MM", 42, IFD0 offset = 8
  writeStrBytes(tiff, 'MM');
  writeU16BE(tiff, 42);
  writeU32BE(tiff, 8);

  const makeStr = 'SamplePhone Labs\0';
  const modelStr = 'SampleCam Pro 15\0';
  const swStr = 'LensOS 18.2\0';
  const dtStr = '2026:12:13 02:15:00\0';

  // IFD0 at offset 8: 5 entries -> 2 + 5*12 + 4 = 66 bytes -> ends at offset 74
  const ifd0Count = 5;
  const afterIfd0 = 8 + 2 + ifd0Count * 12 + 4; // 74
  const makeOff = afterIfd0;
  const modelOff = makeOff + makeStr.length;
  const swOff = modelOff + modelStr.length;
  const dtOff = swOff + swStr.length;
  const gpsIfdOff = dtOff + dtStr.length;

  const gpsCount = 4;
  const afterGpsIfd = gpsIfdOff + 2 + gpsCount * 12 + 4;
  const latDataOff = afterGpsIfd; // 24 bytes (3 rationals)
  const lonDataOff = latDataOff + 24; // 24 bytes (3 rationals)

  writeU16BE(tiff, ifd0Count);
  const addIfdEntry = (tag: number, type: number, count: number, valOrOff: number) => {
    writeU16BE(tiff, tag);
    writeU16BE(tiff, type);
    writeU32BE(tiff, count);
    writeU32BE(tiff, valOrOff);
  };

  addIfdEntry(0x010f, 2, makeStr.length, makeOff);
  addIfdEntry(0x0110, 2, modelStr.length, modelOff);
  addIfdEntry(0x0131, 2, swStr.length, swOff);
  addIfdEntry(0x0132, 2, dtStr.length, dtOff);
  addIfdEntry(0x8825, 4, 1, gpsIfdOff);
  writeU32BE(tiff, 0); // next IFD = 0

  writeStrBytes(tiff, makeStr);
  writeStrBytes(tiff, modelStr);
  writeStrBytes(tiff, swStr);
  writeStrBytes(tiff, dtStr);

  // GPS IFD: LatRef 'N', Lat, LonRef 'W', Lon
  writeU16BE(tiff, gpsCount);
  // 1: GPSLatitudeRef = "N\0" inline
  writeU16BE(tiff, 1);
  writeU16BE(tiff, 2);
  writeU32BE(tiff, 2);
  tiff.push(0x4e, 0x00, 0x00, 0x00);
  // 2: GPSLatitude
  addIfdEntry(2, 5, 3, latDataOff);
  // 3: GPSLongitudeRef = "W\0" inline
  writeU16BE(tiff, 3);
  writeU16BE(tiff, 2);
  writeU32BE(tiff, 2);
  tiff.push(0x57, 0x00, 0x00, 0x00);
  // 4: GPSLongitude
  addIfdEntry(4, 5, 3, lonDataOff);
  writeU32BE(tiff, 0);

  // Lat 37 deg, 46 min, 30 sec
  writeU32BE(tiff, 37); writeU32BE(tiff, 1);
  writeU32BE(tiff, 46); writeU32BE(tiff, 1);
  writeU32BE(tiff, 30); writeU32BE(tiff, 1);
  // Lon 122 deg, 25 min, 10 sec
  writeU32BE(tiff, 122); writeU32BE(tiff, 1);
  writeU32BE(tiff, 25); writeU32BE(tiff, 1);
  writeU32BE(tiff, 10); writeU32BE(tiff, 1);

  const app1Body = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]; // "Exif\0\0" + TIFF
  const segLen = app1Body.length + 2;
  const app1Segment = new Uint8Array([
    0xff,
    0xe1,
    (segLen >> 8) & 0xff,
    segLen & 0xff,
    ...app1Body,
  ]);

  return concat([cleanJpeg.subarray(0, 2), app1Segment, cleanJpeg.subarray(2)]);
}

export function bytesToBase64Chunked(bytes: Uint8Array): string {
  const CHUNK = 0x2000; // 8192 bytes per chunk avoids call-stack limits in WebKit/Safari
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export async function generateSampleGpsPhotoBytes(): Promise<{
  bytes: Uint8Array;
  dataUrl: string;
  fileName: string;
}> {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const grad = ctx.createLinearGradient(0, 0, 1600, 1200);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(0.55, '#1E3A5F');
  grad.addColorStop(1, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1600, 1200);

  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(90, 90, 1420, 1020);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 58px system-ui, sans-serif';
  ctx.fillText('SAMPLE PHOTO WITH GPS & EXIF', 150, 230);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 32px system-ui, sans-serif';
  ctx.fillText('Contains synthetic Camera Model, Timestamp, and Home GPS coordinates', 150, 300);
  ctx.fillStyle = '#34D399';
  ctx.font = '600 30px ui-monospace, monospace';
  ctx.fillText('37° 46\' 30" N , 122° 25\' 10" W  •  SampleCam Pro 15', 150, 390);

  const cleanBlob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', 0.92)
  );
  const cleanBytes = new Uint8Array(await cleanBlob.arrayBuffer());
  const withExif = injectSampleExifSegment(cleanBytes);
  const b64 = bytesToBase64Chunked(withExif);
  return {
    bytes: withExif,
    dataUrl: `data:image/jpeg;base64,${b64}`,
    fileName: 'Apartment_Listing_Photo_With_GPS.jpg',
  };
}

export async function generateSampleIdCardImages(): Promise<{
  frontUrl: string;
  backUrl: string;
}> {
  const renderCard = (side: 'FRONT' | 'BACK') => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 630;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = side === 'FRONT' ? '#EFF6FF' : '#F8FAFC';
    ctx.fillRect(0, 0, 1000, 630);
    ctx.strokeStyle = '#1E40AF';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 960, 590);

    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(20, 20, 960, 96);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.fillText(`SPECIMEN IDENTIFICATION CARD — ${side}`, 56, 80);

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 28px system-ui, sans-serif';
    if (side === 'FRONT') {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(60, 160, 220, 280);
      ctx.fillStyle = '#475569';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText('PHOTO', 132, 310);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 30px system-ui, sans-serif';
      ctx.fillText('NAME: SAMPLE, JORDAN A.', 320, 200);
      ctx.font = '500 24px ui-monospace, monospace';
      ctx.fillText('ID #: XX-000-SAMPLE-99', 320, 260);
      ctx.fillText('DOB : 1994-05-14', 320, 310);
      ctx.fillText('EXP : 2030-05-14', 320, 360);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(60, 165, 880, 95);
      ctx.fillStyle = '#475569';
      ctx.font = '500 24px ui-monospace, monospace';
      ctx.fillText('ISSUER: DEMO VERIFICATION AUTHORITY', 60, 320);
      ctx.fillText('RESTRICTIONS: NONE • SAMPLE TEMPLATE ONLY', 60, 368);
      ctx.fillStyle = '#CBD5E1';
      for (let x = 60; x < 900; x += 18) {
        ctx.fillRect(x, 430, (x % 3 === 0 ? 10 : 5), 110);
      }
    }
    return c.toDataURL('image/png');
  };

  return {
    frontUrl: renderCard('FRONT'),
    backUrl: renderCard('BACK'),
  };
}

export async function generateSampleLargeImageUrl(): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 2400;
  c.height = 1800;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 2400, 1800);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(0.5, '#065F46');
  grad.addColorStop(1, '#1E293B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2400, 1800);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = `rgba(255,255,255,${((i % 7) + 1) * 0.025})`;
    ctx.fillRect((i * 521) % 2400, (i * 389) % 1800, 14, 14);
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 88px system-ui, sans-serif';
  ctx.fillText('2400 × 1800 HIGH-RES SAMPLE', 220, 860);
  ctx.font = '500 44px system-ui, sans-serif';
  ctx.fillText('Test exact target-KB portal compression locally', 220, 950);
  return c.toDataURL('image/jpeg', 0.96);
}

// Keep buildRasterPdf referenced cleanly for standalone PDF helpers if needed
export { buildRasterPdf };
