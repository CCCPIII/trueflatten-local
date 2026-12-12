export interface PdfByteAudit {
  hasPdfHeader: boolean;
  fontObjects: number;
  textOperators: number;
  metadataDicts: number;
  annotations: number;
  passed: boolean;
}

/**
 * Independently inspects PDF structural bytes outside binary DCTDecode image streams
 * to confirm whether text layers, font dictionaries, /Info metadata, or annotations exist.
 */
export function auditPdfBytes(pdfBytes: Uint8Array): PdfByteAudit {
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(pdfBytes);
  const hasPdfHeader = raw.startsWith('%PDF-');

  // Strip binary /DCTDecode image payloads so random JPEG bytes never create false positives
  const structuralText = raw.replace(
    /\/Filter\s*\/DCTDecode[\s\S]*?stream\r?\n[\s\S]*?\r?\nendstream/g,
    '/Filter /DCTDecode >> stream [IMAGE_BYTES] endstream'
  );

  const fontObjects = (structuralText.match(/\/Font\b/g) || []).length;
  const btOps = (structuralText.match(/\bBT\b/g) || []).length;
  const tjOps = (structuralText.match(/\bTj\b|\bTJ\b/g) || []).length;
  const textOperators = btOps + tjOps;
  const metadataDicts =
    (structuralText.match(/\/Info\b/g) || []).length +
    (structuralText.match(/\/Metadata\b/g) || []).length;
  const annotations = (structuralText.match(/\/Annots\b/g) || []).length;

  return {
    hasPdfHeader,
    fontObjects,
    textOperators,
    metadataDicts,
    annotations,
    passed:
      hasPdfHeader &&
      fontObjects === 0 &&
      textOperators === 0 &&
      metadataDicts === 0 &&
      annotations === 0,
  };
}
