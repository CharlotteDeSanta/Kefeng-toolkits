import type { PDFDocument, PDFRef } from "pdf-lib";

export type PdfLibModule = typeof import("pdf-lib");

// Object headers live close to the file header; scanning further would risk
// matching text inside binary stream data.
const HEADER_SCAN_BYTES = 4096;
const LINE_FEED = 0x0a;
const SPACE = 0x20;
const TAB = 0x09;
const UNRECOVERABLE_MESSAGE =
  "PDF 结构异常：页面内容对象缺失，无法自动修复";

function toLatin1(bytes: Uint8Array, limit: number): string {
  let text = "";
  for (let index = 0; index < limit; index += 1) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

/**
 * Some invoice generators (e.g. `ULC 1.01.01`) emit a header comment and the
 * first indirect object on the same line:
 *
 *     %%ULC:1.01.01 5 0 obj
 *
 * PDF comments run to the end of the line, so a sequential parser never sees
 * object 5 and the page `/Contents` reference dangles. Replacing the separator
 * with a line feed repairs the file without shifting any byte offsets.
 */
export function repairSwallowedObjectHeader(
  bytes: Uint8Array,
  objectNumber: number,
): Uint8Array | undefined {
  const limit = Math.min(bytes.length, HEADER_SCAN_BYTES);
  const head = toLatin1(bytes, limit);
  const pattern = new RegExp(
    `(^|\\n)(%[^\\n]*?)([ \\t])(${objectNumber}[ \\t]+\\d+[ \\t]+obj\\b)`,
  );
  const match = pattern.exec(head);
  if (!match) {
    return undefined;
  }

  const separatorIndex =
    match.index + (match[1] ?? "").length + (match[2] ?? "").length;
  const separator = bytes[separatorIndex];
  if (separator !== SPACE && separator !== TAB) {
    return undefined;
  }

  const repaired = bytes.slice();
  repaired[separatorIndex] = LINE_FEED;
  return repaired;
}

function findMissingContentsRef(
  document: PDFDocument,
  pdfLib: PdfLibModule,
): PDFRef | undefined {
  const { PDFArray, PDFName, PDFRef: PdfRefClass } = pdfLib;
  for (const page of document.getPages()) {
    const contents = page.node.get(PDFName.of("Contents"));
    const refs =
      contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const entry of refs) {
      if (entry instanceof PdfRefClass && !document.context.lookup(entry)) {
        return entry;
      }
    }
  }
  return undefined;
}

/**
 * Loads an invoice PDF, repairing the "commented-out object header" defect
 * produced by some tax-invoice generators before `pdf-lib` trips over it.
 */
export async function loadInvoicePdf(
  bytes: Uint8Array,
  pdfLib: PdfLibModule,
): Promise<PDFDocument> {
  const document = await pdfLib.PDFDocument.load(bytes, {
    updateMetadata: false,
  });
  const missing = findMissingContentsRef(document, pdfLib);
  if (!missing) {
    return document;
  }

  const repaired = repairSwallowedObjectHeader(bytes, missing.objectNumber);
  if (!repaired) {
    throw new Error(UNRECOVERABLE_MESSAGE);
  }

  const recovered = await pdfLib.PDFDocument.load(repaired, {
    updateMetadata: false,
  });
  if (findMissingContentsRef(recovered, pdfLib)) {
    throw new Error(UNRECOVERABLE_MESSAGE);
  }
  return recovered;
}
