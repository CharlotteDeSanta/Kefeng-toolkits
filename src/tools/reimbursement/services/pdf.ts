import type { PDFImage } from "pdf-lib";
import type {
  FormInstance,
  InvoiceItem,
  ItineraryItem,
  NupCount,
  SignatureImage,
} from "../types";
import { hasSignatureField } from "../forms/approvals";
import {
  buildPdfValues,
  collectValueStrings,
} from "../forms/pdf-values";
import { embedReimbursementFonts } from "./fonts";
import { appendInvoicesToPdf, appendItinerariesToPdf } from "./nup";
import { drawPdfFields, drawSignatureImage } from "./pdf-renderer";
import { decodeSignature } from "./signature";
import { signatureFieldsOf } from "./signature-fields";
import { loadTemplate } from "./templates";

export interface BuildReimbursementPdfOptions {
  instances: readonly FormInstance[];
  invoices: readonly InvoiceItem[];
  itineraries?: readonly ItineraryItem[];
  nup: NupCount;
  signature?: SignatureImage | null;
  onProgress?: (message: string) => void;
}

export async function buildReimbursementPdf(
  options: BuildReimbursementPdfOptions,
): Promise<Uint8Array> {
  const {
    instances,
    invoices,
    itineraries = [],
    nup,
    signature,
    onProgress,
  } = options;
  if (
    instances.length === 0 &&
    invoices.length === 0 &&
    itineraries.length === 0
  ) {
    throw new Error("没有可导出的报销单、发票或行程单");
  }

  const { PDFDocument } = await import("pdf-lib");
  const output = await PDFDocument.create();

  let signatureImage: PDFImage | null = null;
  if (signature && instances.some((instance) => hasSignatureField(instance.type))) {
    const decoded = decodeSignature(signature);
    try {
      signatureImage =
        decoded.mime === "image/png"
          ? await output.embedPng(decoded.bytes)
          : await output.embedJpg(decoded.bytes);
    } catch (error) {
      throw new Error(
        `签名图片无法嵌入 PDF：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  const valuesList = instances.map((instance) => buildPdfValues(instance));
  const dynamicText: string[] = [];
  for (const values of valuesList) {
    collectValueStrings(values, dynamicText);
  }

  const fonts =
    instances.length > 0
      ? await embedReimbursementFonts(output, dynamicText.join(""))
      : null;

  for (let index = 0; index < instances.length; index += 1) {
    const instance = instances[index];
    onProgress?.(`正在生成：${instance.title}`);
    const { bytes, meta } = await loadTemplate(instance.type);
    const template = await PDFDocument.load(bytes);
    const [page] = await output.copyPages(template, [0]);
    output.addPage(page);
    if (fonts) {
      drawPdfFields(page, meta.fields, valuesList[index], fonts);
    }
    if (signatureImage) {
      for (const signatureField of signatureFieldsOf(meta.fields)) {
        drawSignatureImage(page, signatureField, signatureImage);
      }
    }
  }

  await appendInvoicesToPdf(output, invoices, nup, onProgress);
  await appendItinerariesToPdf(output, itineraries, onProgress);
  onProgress?.("正在写入 PDF…");

  return output.save({ useObjectStreams: true });
}
