import { describe, expect, it } from "vitest";
import * as pdfLib from "pdf-lib";
import { PDFDocument } from "pdf-lib";
import type { InvoiceItem } from "../types";
import { appendInvoicesToPdf } from "./nup";
import { loadPdfDocument, repairSwallowedObjectHeader } from "./pdf-load";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Mirrors the structure produced by the `ULC` invoice generator: the first
 * indirect object header shares a line with the `%%ULC` header comment, so a
 * sequential parser skips the object and the page `/Contents` reference
 * dangles. The content stream is uncompressed to keep the fixture readable.
 */
function swallowedHeaderPdf(): Uint8Array {
  return encoder.encode(
    [
      "%PDF-1.7",
      "%%ULC:1.01.01 5 0 obj",
      "<</Length 16>>",
      "stream",
      "0 0 100 100 re f",
      "endstream",
      "endobj",
      "4 0 obj",
      "<</Type/Page/Parent 3 0 R/MediaBox [0 0 100 100]/Resources <<>>/Contents 5 0 R>>",
      "endobj",
      "3 0 obj",
      "<</Type/Pages/Kids [4 0 R]/Count 1>>",
      "endobj",
      "1 0 obj",
      "<</Type/Catalog/Pages 3 0 R>>",
      "endobj",
      "trailer",
      "<</Size 6/Root 1 0 R>>",
      "startxref",
      "0",
      "%%EOF",
      "",
    ].join("\n"),
  );
}

describe("repairSwallowedObjectHeader", () => {
  it("moves a commented-out object header onto its own line", () => {
    const source = swallowedHeaderPdf();
    const repaired = repairSwallowedObjectHeader(source, 5);
    if (!repaired) {
      throw new Error("expected the commented object header to be repaired");
    }

    expect(repaired.byteLength).toBe(source.byteLength);
    expect(decoder.decode(repaired)).toContain("%%ULC:1.01.01\n5 0 obj");
  });

  it("ignores headers for other object numbers", () => {
    expect(
      repairSwallowedObjectHeader(swallowedHeaderPdf(), 4),
    ).toBeUndefined();
  });

  it("ignores object headers that already start a line", () => {
    expect(
      repairSwallowedObjectHeader(encoder.encode("%PDF-1.7\n5 0 obj\n"), 5),
    ).toBeUndefined();
  });
});

describe("loadPdfDocument", () => {
  it("recovers a page whose contents object was swallowed by a comment", async () => {
    const document = await loadPdfDocument(swallowedHeaderPdf(), pdfLib);
    const [page] = document.getPages();

    expect(page).toBeDefined();
    expect(page.node.Contents()).toBeDefined();
  });

  it("leaves well-formed invoices alone", async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([300, 500]);
    page.drawRectangle({ x: 10, y: 10, width: 40, height: 40 });

    const document = await loadPdfDocument(await pdf.save(), pdfLib);

    expect(document.getPages()[0].node.Contents()).toBeDefined();
  });

  it("assembles a repaired invoice into a sheet", async () => {
    const bytes = swallowedHeaderPdf();
    const invoice: InvoiceItem = {
      id: "swallowed-header",
      name: "swallowed-header.pdf",
      path: "C:/tmp/swallowed-header.pdf",
      bytes,
      pageCount: 1,
      size: bytes.byteLength,
    };

    const output = await PDFDocument.create();
    await appendInvoicesToPdf(output, [invoice], 1);

    expect(output.getPageCount()).toBe(1);
    const saved = await output.save();
    expect(saved.byteLength).toBeGreaterThan(0);
  });
});
