import type { FormInstance, InvoiceItem, NupCount } from "../types";
import { createId } from "../forms/defaults";
import { pickInvoicePaths, pickItineraryPaths, readPdfFile } from "./files";

export interface InvoiceImportResult {
  items: InvoiceItem[];
  errors: string[];
}

export type PdfAttachmentKind = "invoice" | "itinerary";

const KIND_LABEL: Record<PdfAttachmentKind, string> = {
  invoice: "发票",
  itinerary: "打车行程单",
};

function baseName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

export async function loadPdfAttachment(
  path: string,
  kind: PdfAttachmentKind,
): Promise<InvoiceItem> {
  const label = KIND_LABEL[kind];
  const bytes = await readPdfFile(path);
  let pageCount: number;
  try {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    pageCount = pdf.getPageCount();
  } catch (error) {
    throw new Error(
      `无法读取${label} ${baseName(path)}：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (pageCount <= 0) {
    throw new Error(`${label} ${baseName(path)} 没有可导入的页面`);
  }

  return {
    id: createId(),
    name: baseName(path),
    path,
    bytes,
    pageCount,
    size: bytes.byteLength,
  };
}

export async function importPdfAttachments(
  kind: PdfAttachmentKind,
): Promise<InvoiceImportResult> {
  const paths =
    kind === "invoice"
      ? await pickInvoicePaths()
      : await pickItineraryPaths();
  const items: InvoiceItem[] = [];
  const errors: string[] = [];

  for (const path of paths) {
    try {
      items.push(await loadPdfAttachment(path, kind));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  return { items, errors };
}

export function importInvoices(): Promise<InvoiceImportResult> {
  return importPdfAttachments("invoice");
}

export function importItineraries(): Promise<InvoiceImportResult> {
  return importPdfAttachments("itinerary");
}

export function totalInvoicePages(invoices: readonly InvoiceItem[]): number {
  return invoices.reduce((total, invoice) => total + invoice.pageCount, 0);
}

export function totalItineraryPages(
  itineraries: readonly InvoiceItem[],
): number {
  return itineraries.reduce(
    (total, itinerary) => total + itinerary.pageCount,
    0,
  );
}

export function nupSheetCount(
  invoices: readonly InvoiceItem[],
  perSheet: NupCount,
): number {
  return Math.ceil(totalInvoicePages(invoices) / perSheet);
}

export function formPageCount(instances: readonly FormInstance[]): number {
  return instances.length;
}
