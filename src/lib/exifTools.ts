export interface DetectedMetadataItem {
  tag: string;
  value: string;
  category: 'location' | 'device' | 'timestamp' | 'software' | 'segment';
}

export interface JpegInspectionResult {
  isJpeg: boolean;
  app1Found: boolean;
  gpsFound: boolean;
  items: DetectedMetadataItem[];
  totalTagsFound: number;
}

function readU16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset + 2 > bytes.length) return 0;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset + 4 > bytes.length) return 0;
  return littleEndian
    ? (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
        0
    : ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
        0;
}

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  const end = Math.min(bytes.length, offset + len);
  let s = '';
  for (let i = offset; i < end; i++) {
    const ch = bytes[i];
    if (ch === 0) break;
    if (ch >= 32 && ch <= 126) s += String.fromCharCode(ch);
  }
  return s.trim();
}

function readRational(bytes: Uint8Array, offset: number, le: boolean): number {
  const num = readU32(bytes, offset, le);
  const den = readU32(bytes, offset + 4, le);
  return den === 0 ? 0 : num / den;
}

function formatGpsDms(bytes: Uint8Array, offset: number, le: boolean, ref: string): string {
  const d = readRational(bytes, offset, le);
  const m = readRational(bytes, offset + 8, le);
  const s = readRational(bytes, offset + 16, le);
  const dec = d + m / 60 + s / 3600;
  return `${d.toFixed(0)}° ${m.toFixed(0)}' ${s.toFixed(1)}" ${ref} (${dec.toFixed(4)}°)`;
}

/**
 * Pure-TS JPEG segment & TIFF/EXIF/GPS IFD parser. Inspects Maker, Model, Software,
 * DateTime, GPSLatitude, GPSLongitude, and XMP/IPTC segments locally.
 */
export function inspectJpegMetadata(bytes: Uint8Array): JpegInspectionResult {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return {
      isJpeg: false,
      app1Found: false,
      gpsFound: false,
      items: [],
      totalTagsFound: 0,
    };
  }

  const items: DetectedMetadataItem[] = [];
  let app1Found = false;
  let gpsFound = false;

  let pos = 2;
  while (pos + 4 < bytes.length) {
    if (bytes[pos] !== 0xff) break;
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const segDataStart = pos + 4;
    const segEnd = Math.min(bytes.length, pos + 2 + segLen);

    if (marker === 0xe1 && segDataStart + 6 <= segEnd) {
      const header = readAscii(bytes, segDataStart, 5);
      if (header === 'Exif') {
        app1Found = true;
        const tiffStart = segDataStart + 6;
        if (tiffStart + 8 <= segEnd) {
          const endianTag = String.fromCharCode(bytes[tiffStart], bytes[tiffStart + 1]);
          const le = endianTag === 'II';
          const ifd0Rel = readU32(bytes, tiffStart + 4, le);
          const ifd0 = tiffStart + ifd0Rel;
          if (ifd0 + 2 <= segEnd) {
            const count = readU16(bytes, ifd0, le);
            let gpsIfdRel = 0;

            for (let e = 0; e < count; e++) {
              const entryOff = ifd0 + 2 + e * 12;
              if (entryOff + 12 > segEnd) break;
              const tagId = readU16(bytes, entryOff, le);
              const typeId = readU16(bytes, entryOff + 2, le);
              const valCount = readU32(bytes, entryOff + 4, le);
              const valOrOff = readU32(bytes, entryOff + 8, le);

              if (tagId === 0x8825) {
                gpsIfdRel = valOrOff;
                continue;
              }

              if (typeId === 2 && valCount > 0) {
                const strStart = valCount <= 4 ? entryOff + 8 : tiffStart + valOrOff;
                const val = readAscii(bytes, strStart, valCount);
                if (val) {
                  if (tagId === 0x010f) items.push({ tag: 'Camera Make', value: val, category: 'device' });
                  else if (tagId === 0x0110) items.push({ tag: 'Camera Model', value: val, category: 'device' });
                  else if (tagId === 0x0131) items.push({ tag: 'Software', value: val, category: 'software' });
                  else if (tagId === 0x0132) items.push({ tag: 'Capture Timestamp', value: val, category: 'timestamp' });
                }
              }
            }

            if (gpsIfdRel > 0) {
              const gpsIfd = tiffStart + gpsIfdRel;
              if (gpsIfd + 2 <= segEnd) {
                const gCount = readU16(bytes, gpsIfd, le);
                let latRef = 'N';
                let lonRef = 'E';
                let latOff = 0;
                let lonOff = 0;
                for (let g = 0; g < gCount; g++) {
                  const ge = gpsIfd + 2 + g * 12;
                  if (ge + 12 > segEnd) break;
                  const gTag = readU16(bytes, ge, le);
                  const gVal = readU32(bytes, ge + 8, le);
                  if (gTag === 1) latRef = String.fromCharCode(bytes[ge + 8]) || 'N';
                  if (gTag === 2) latOff = tiffStart + gVal;
                  if (gTag === 3) lonRef = String.fromCharCode(bytes[ge + 8]) || 'E';
                  if (gTag === 4) lonOff = tiffStart + gVal;
                }
                if (latOff > 0 && latOff + 24 <= segEnd) {
                  gpsFound = true;
                  items.push({
                    tag: 'GPS Latitude',
                    value: formatGpsDms(bytes, latOff, le, latRef),
                    category: 'location',
                  });
                }
                if (lonOff > 0 && lonOff + 24 <= segEnd) {
                  gpsFound = true;
                  items.push({
                    tag: 'GPS Longitude',
                    value: formatGpsDms(bytes, lonOff, le, lonRef),
                    category: 'location',
                  });
                }
              }
            }
          }
        }
      } else {
        items.push({ tag: 'APP1 XMP / Extended Metadata', value: `${segLen} bytes`, category: 'segment' });
      }
    } else if (marker === 0xed) {
      items.push({ tag: 'APP13 IPTC / Photoshop Block', value: `${segLen} bytes`, category: 'segment' });
    } else if (marker === 0xfe) {
      items.push({ tag: 'JPEG Comment Block', value: `${segLen} bytes`, category: 'segment' });
    }

    pos += 2 + Math.max(2, segLen);
  }

  return {
    isJpeg: true,
    app1Found,
    gpsFound,
    items,
    totalTagsFound: items.length,
  };
}

/**
 * Re-encodes any image via HTML5 Canvas, completely stripping EXIF, GPS, XMP, IPTC,
 * comments, and orientation quirks into a fresh clean JPEG or PNG.
 */
export async function stripImageMetadata(
  img: HTMLImageElement,
  format: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.92
): Promise<{ blob: Blob; bytes: Uint8Array; inspection: JpegInspectionResult }> {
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

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode clean image'))),
      format,
      format === 'image/jpeg' ? quality : undefined
    );
  });

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const inspection =
    format === 'image/jpeg'
      ? inspectJpegMetadata(bytes)
      : { isJpeg: false, app1Found: false, gpsFound: false, items: [], totalTagsFound: 0 };

  return { blob, bytes, inspection };
}
