export interface RasterPdfPage {
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  widthPt: number;
  heightPt: number;
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/**
 * Writes a clean PDF 1.4 document containing ONLY raster JPEG XObjects (/DCTDecode).
 * Guarantees ZERO fonts, ZERO text operators (BT/ET/Tj), ZERO /Info metadata, and ZERO annotations.
 */
export function buildRasterPdf(pages: RasterPdfPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot build PDF with 0 pages');
  }

  const objects: Uint8Array[] = [];
  // Object numbering:
  // 1: Catalog
  // 2: Pages
  // For page i (0-based):
  //   pageObjId    = 3 + i * 3
  //   contentObjId = 3 + i * 3 + 1
  //   imageObjId   = 3 + i * 3 + 2

  const pageKids: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageKids.push(`${3 + i * 3} 0 R`);
  }

  // 1: Catalog
  objects.push(asciiBytes('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));
  // 2: Pages
  objects.push(
    asciiBytes(
      `2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(' ')}] /Count ${pages.length} >>\nendobj\n`
    )
  );

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;

    const wPt = Number(p.widthPt.toFixed(2));
    const hPt = Number(p.heightPt.toFixed(2));
    const streamCmd = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;

    objects.push(
      asciiBytes(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
      )
    );

    objects.push(
      asciiBytes(
        `${contentId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`
      )
    );

    const imgHeader = asciiBytes(
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    const imgFooter = asciiBytes('\nendstream\nendobj\n');
    objects.push(concatUint8([imgHeader, p.jpegBytes, imgFooter]));
  }

  const header = asciiBytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets: number[] = [];
  let cursor = header.length;
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefLines: string[] = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (const off of offsets) {
    xrefLines.push(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`;

  return concatUint8([header, ...objects, asciiBytes(xrefLines.join('')), asciiBytes(trailer)]);
}

/**
 * Extracts JPEG pixel dimensions from SOF0/SOF2 markers.
 */
export function getJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 < bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)) {
      if (i + 9 <= bytes.length) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width, height };
      }
    }
    i += 2 + segLen;
  }
  return null;
}
