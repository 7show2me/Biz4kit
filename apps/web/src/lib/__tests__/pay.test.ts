import { describe, expect, it } from "vitest";

import {
  MAX_PROOF_BYTES,
  checkProofFile,
  inr,
  rupees,
  taxLabels,
  upiLink,
} from "../pay";

describe("upiLink", () => {
  it("puts the amount in rupees with 2 decimals from paise", () => {
    const link = upiLink({
      amountPaise: 123_450,
      name: "Glow Salon",
      note: "PI-0007",
      upi: "glow@okaxis",
    });
    expect(link).toContain("am=1234.50");
    expect(link.startsWith("upi://pay?")).toBe(true);
    expect(link).toContain("cu=INR");
  });

  it("encodes the payee name, address and note", () => {
    const link = upiLink({
      amountPaise: 100,
      name: "Asha & Co Salon",
      note: "PI 1/2",
      upi: "asha+co@upi",
    });
    expect(link).toContain("pn=Asha%20%26%20Co%20Salon");
    expect(link).toContain("pa=asha%2Bco%40upi");
    expect(link).toContain("tn=PI%201%2F2");
    expect(link).toContain("am=1.00");
  });

  it("rupees keeps 2 decimals for whole amounts", () => {
    expect(rupees(500_000)).toBe("5000.00");
    expect(rupees(5)).toBe("0.05");
  });
});

describe("checkProofFile", () => {
  it("accepts an image or a PDF up to 5 MB", () => {
    expect(checkProofFile({ size: 1000, type: "image/jpeg" })).toBeNull();
    expect(checkProofFile({ size: 1000, type: "image/png" })).toBeNull();
    expect(
      checkProofFile({ size: MAX_PROOF_BYTES, type: "application/pdf" })
    ).toBeNull();
  });

  it("refuses a file over 5 MB", () => {
    expect(
      checkProofFile({ size: MAX_PROOF_BYTES + 1, type: "image/png" })
    ).toMatch(/5 MB/u);
  });

  it("refuses other file types", () => {
    expect(checkProofFile({ size: 10, type: "text/plain" })).toMatch(
      /image or a PDF/u
    );
    expect(checkProofFile({ size: 10, type: "" })).not.toBeNull();
  });
});

describe("money and tax labels", () => {
  it("formats paise as rupees, Indian grouping", () => {
    expect(inr(12_345_600)).toBe("₹1,23,456");
    expect(inr(150)).toBe("₹1.50");
  });

  it("shows the rate only when every line has one rate", () => {
    const line = { amountPaise: 1, hsn: null, name: "x", qty: 1, ratePaise: 1 };
    expect(taxLabels([{ ...line, gstRate: 18 }])).toEqual({
      half: " 9%",
      whole: " 18%",
    });
    expect(
      taxLabels([
        { ...line, gstRate: 18 },
        { ...line, gstRate: 5 },
      ])
    ).toEqual({ half: "", whole: "" });
  });
});
