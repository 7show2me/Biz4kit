import { describe, expect, it } from "vitest";

import {
  canEditDoc,
  canWriteDoc,
  docFromParts,
  docToParts,
  normalizeDoc,
  renderDoc,
  snapshotOf,
} from "./doc";
import type { Doc } from "./doc";
import { totals } from "./invoices";

const ws = { gstin: "27AAAAA0000A1Z5", stateCode: "27" };
const header = {
  businessName: "Loop Salon",
  number: "PI-2627-0001",
  customerName: "Test Customer",
  payBy: "2026-12-31",
};
const lines = [
  { name: "Haircut", qty: 2, ratePaise: 50_000, gstRate: 18, hsn: "9997" },
  { name: "Wash", qty: 1, ratePaise: 20_000, gstRate: 18, hsn: null },
];
const doc = (): Doc =>
  docFromParts({
    lines,
    scopeText: "Two visits in January.",
    discountPaise: 0,
    comments: [
      { id: "c1", author: "Asha", text: "Check the rate", at: "2026-12-18" },
    ],
  });

describe("doc model", () => {
  it("round trips through the stored parts", () => {
    const d = doc();
    const parts = docToParts(d);
    expect(parts.lines).toHaveLength(2);
    expect(parts.scopeText).toBe("Two visits in January.");
    expect(parts.comments).toHaveLength(1);
    expect(docFromParts(parts)).toEqual(d);
  });

  it("needs at least one line with a quantity", () => {
    expect(() => normalizeDoc({ blocks: [] })).toThrow(/line/iu);
    const d = doc();
    expect(() =>
      normalizeDoc({
        blocks: d.blocks.map((b) =>
          b.type === "lines" ? { ...b, lines: [] } : b
        ),
      })
    ).toThrow(/line/iu);
  });

  it("drops empty scope and keeps one block of each kind", () => {
    const d = docFromParts({
      lines,
      scopeText: "   ",
      discountPaise: 0,
      comments: [],
    });
    expect(d.blocks.filter((b) => b.type === "scope")).toHaveLength(0);
    expect(d.blocks.filter((b) => b.type === "lines")).toHaveLength(1);
    expect(d.blocks.filter((b) => b.type === "totals")).toHaveLength(1);
  });
});

describe("renderDoc", () => {
  it("uses the shared money rules: CGST + SGST inside the state", () => {
    const v = renderDoc(doc(), {
      ws,
      customer: { gstin: null, stateCode: "27" },
      header,
      audience: "customer",
    });
    const text = v.rows.map((r) => r.cells.join(" | "));
    expect(text).toContain("Taxable | ₹1,200");
    expect(text.some((t) => t.startsWith("CGST 9%"))).toBe(true);
    expect(text.some((t) => t.startsWith("SGST 9%"))).toBe(true);
    expect(text.some((t) => t.startsWith("IGST"))).toBe(false);
    expect(text).toContain("Total | ₹1,416");
  });

  it("uses IGST for another state", () => {
    const v = renderDoc(doc(), {
      ws,
      customer: { gstin: null, stateCode: "29" },
      header,
      audience: "customer",
    });
    const text = v.rows.map((r) => r.cells.join(" | "));
    expect(text.some((t) => t.startsWith("IGST 18%"))).toBe(true);
    expect(text.some((t) => t.startsWith("CGST"))).toBe(false);
  });

  it("shows no GST rows without a workspace GSTIN", () => {
    const v = renderDoc(doc(), {
      ws: { gstin: null, stateCode: null },
      customer: null,
      header,
      audience: "customer",
    });
    const text = v.rows.map((r) => r.cells.join(" | "));
    expect(text.some((t) => /GST/u.test(t))).toBe(false);
    expect(text).toContain("Total | ₹1,200");
  });

  it("shows comments to the team only, never to the customer", () => {
    const base = { ws, customer: null, header };
    const mine = renderDoc(doc(), { ...base, audience: "owner" });
    const theirs = renderDoc(doc(), { ...base, audience: "customer" });
    expect(mine.rows.some((r) => r.kind === "comment")).toBe(true);
    expect(theirs.rows.some((r) => r.kind === "comment")).toBe(false);
  });
});

describe("versions and edit rule", () => {
  it("snapshots the version being replaced", () => {
    const s = snapshotOf({
      version: 1,
      totalPaise: 141_600,
      lines,
      scopeText: "x",
      discountPaise: 0,
      savedAt: "2026-12-18T10:00:00.000Z",
      by: "Asha",
    });
    expect(s).toMatchObject({ version: 1, totalPaise: 141_600, by: "Asha" });
  });

  it("blocks edits after a payment is approved or an INV- number exists", () => {
    const open = { invNumber: null, cancelled: false };
    expect(canEditDoc(open, [])).toBe(true);
    expect(canEditDoc(open, [{ status: "pending" }])).toBe(true);
    expect(canEditDoc(open, [{ status: "approved" }])).toBe(false);
    expect(canEditDoc({ ...open, invNumber: "INV-2627-0001" }, [])).toBe(false);
    expect(canEditDoc({ ...open, cancelled: true }, [])).toBe(false);
  });
});

describe("doc review fixes", () => {
  it("leaves the Accountant read-only (D91)", () => {
    expect(canWriteDoc("accountant")).toBe(false);
    expect(canWriteDoc("staff")).toBe(true);
    expect(canWriteDoc("owner")).toBe(true);
  });

  it("counts an unticked optional line as 0, as the shared totals do (D102)", () => {
    const withOptional = [
      ...lines,
      {
        name: "Extra",
        qty: 1,
        ratePaise: 30_000,
        gstRate: 18,
        hsn: null,
        optional: true,
        selected: false,
      },
    ];
    const view = renderDoc(
      docFromParts({
        lines: withOptional,
        scopeText: null,
        discountPaise: 0,
        comments: [],
      }),
      { ws, customer: ws, header, audience: "customer" }
    );
    const t = totals(ws, ws, withOptional, 0);
    const grand = view.rows.find((r) => r.kind === "grand");
    const extra = view.rows.find((r) => r.cells[0] === "Extra");
    expect(t.subtotalPaise).toBe(120_000);
    expect(grand?.cells[1]).toBe(
      renderDoc(doc(), {
        ws,
        customer: ws,
        header,
        audience: "customer",
      }).rows.find((r) => r.kind === "grand")?.cells[1]
    );
    expect(extra?.cells[3]).toBe("₹0");
  });
});
