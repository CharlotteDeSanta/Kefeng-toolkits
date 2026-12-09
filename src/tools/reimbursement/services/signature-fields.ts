import type { PdfFieldNode, PdfImageField } from "../types";
import { isPdfImageField } from "../types";

/**
 * 收集 `signature` 节点下的全部签名图片字段。
 * 单个对象和数组都支持，便于同一模板在一页上放置多处签名。
 */
export function signatureFieldsOf(fields: PdfFieldNode): PdfImageField[] {
  if (isPdfImageField(fields)) {
    return [fields];
  }
  if (Array.isArray(fields)) {
    return fields.flatMap((child) => signatureFieldsOf(child));
  }
  if (typeof fields === "object" && fields !== null) {
    const record = fields as unknown as Record<string, PdfFieldNode>;
    return record.signature ? signatureFieldsOf(record.signature) : [];
  }
  return [];
}
