import { describe, expect, it } from "vitest";
import type { PdfImageField } from "../types";
import { signatureFieldsOf } from "./signature-fields";

function signatureField(address: string): PdfImageField {
  return {
    address,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    image: true,
    padding: 2,
  };
}

describe("signatureFieldsOf", () => {
  it("finds a single signature image field", () => {
    const field = signatureField("S26");

    expect(signatureFieldsOf({ signature: field })).toEqual([field]);
  });

  it("finds every signature image in an array", () => {
    const fields = [signatureField("S26"), signatureField("R27:S27")];

    expect(signatureFieldsOf({ signature: fields })).toEqual(fields);
  });

  it("returns an empty list when the template has no signature field", () => {
    expect(signatureFieldsOf({})).toEqual([]);
  });
});
