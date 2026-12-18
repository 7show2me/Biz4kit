import { describe, expect, it } from "vitest";

import { docFromParts, renderDoc } from "./doc";
import { pdfGlyphs, pdfTextRows, viewToPdf } from "./doc-pdf";

const view = () =>
  renderDoc(
    docFromParts({
      lines: [
        {
          name: "Haircut",
          qty: 2,
          ratePaise: 50_000,
          gstRate: 18,
          hsn: "9997",
        },
      ],
      scopeText: "Two visits (January)  backslash",
      discountPaise: 0,
      comments: [],
    }),
    {
      ws: { gstin: "27AAAAA0000A1Z5", stateCode: "27" },
      customer: { gstin: null, stateCode: "29" },
      header: {
        businessName: "Loop Salon",
        number: "PI-2627-0001",
        customerName: "Test Customer",
        payBy: null,
      },
      audience: "customer",
    }
  );

describe("viewToPdf", () => {
  it("writes a PDF file", () => {
    const bytes = viewToPdf(view());
    expect(Buffer.from(bytes.slice(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(Buffer.from(bytes.slice(-6)).toString("latin1")).toContain("%%EOF");
  });

  it("carries every row of the view, in order, text only", () => {
    const v = view();
    const got = pdfTextRows(viewToPdf(v));
    expect(got).toEqual(v.rows.map((r) => r.cells.map(pdfGlyphs)));
  });

  it("starts a new page when the rows do not fit", () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({
      kind: "text" as const,
      cells: [`row ${i}`],
    }));
    const bytes = viewToPdf({ rows });
    const pages = Buffer.from(bytes)
      .toString("latin1")
      .match(/\/Type \/Page\b/gu);
    expect(pages?.length).toBeGreaterThan(1);
    expect(pdfTextRows(bytes)).toHaveLength(120);
  });
});
