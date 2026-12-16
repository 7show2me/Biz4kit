import { describe, expect, it } from "vitest";

import {
  addDays,
  customerState,
  formatNumber,
  fyCode,
  lineAmount,
  openOf,
  paidOf,
  statusOf,
  totals,
} from "./invoices";

const line = (qty: number, ratePaise: number, gstRate: number | null = 18) => ({
  qty,
  ratePaise,
  gstRate,
});

describe("lineAmount", () => {
  it("is qty × rate, in whole paise", () => {
    expect(lineAmount(line(2, 80_000))).toBe(160_000);
    expect(lineAmount(line(1.5, 333))).toBe(500);
  });
  it("is 0 for an optional line the customer left out (D102)", () => {
    expect(
      lineAmount({ ...line(1, 100), optional: true, selected: false })
    ).toBe(0);
  });
});

describe("totals: GST split", () => {
  const ws = { gstin: "27AAAAA0000A1Z5", stateCode: "27" };
  it("has no GST when the workspace has no GSTIN", () => {
    const t = totals({ gstin: null, stateCode: "27" }, null, [
      line(1, 100_000),
    ]);
    expect(t).toMatchObject({
      subtotalPaise: 100_000,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalPaise: 100_000,
      gstOn: false,
    });
  });
  it("splits CGST + SGST inside the state", () => {
    const t = totals(ws, { stateCode: "27", gstin: null }, [line(1, 100_001)]);
    // 18% of 100001 = 18000.18 → 18000, half each.
    expect(t.cgstPaise).toBe(9000);
    expect(t.sgstPaise).toBe(9000);
    expect(t.igstPaise).toBe(0);
    expect(t.totalPaise).toBe(118_001);
  });
  it("gives the odd paise to SGST", () => {
    const t = totals(ws, null, [line(1, 50, 18)]);
    expect(t.cgstPaise).toBe(4);
    expect(t.sgstPaise).toBe(5);
  });
  it("uses IGST when the customer is in another state", () => {
    const t = totals(ws, { stateCode: "29", gstin: null }, [line(1, 10_000)]);
    expect(t).toMatchObject({ cgstPaise: 0, sgstPaise: 0, igstPaise: 1800 });
  });
  it("takes the customer state from the GSTIN when none is stored", () => {
    const t = totals(ws, { stateCode: null, gstin: "07BBBBB1111B1Z5" }, [
      line(1, 10_000),
    ]);
    expect(t.igstPaise).toBe(1800);
  });
  it("treats an unknown customer state as the business's own state", () => {
    const t = totals(ws, { stateCode: null, gstin: null }, [line(1, 10_000)]);
    expect(t.cgstPaise + t.sgstPaise).toBe(1800);
  });
  it("counts a null GST rate as 0 and spreads a discount over the lines", () => {
    const t = totals(
      ws,
      null,
      [line(1, 10_000, null), line(1, 10_000, 10)],
      5000
    );
    expect(t.subtotalPaise).toBe(20_000);
    expect(t.discountPaise).toBe(5000);
    expect(t.cgstPaise + t.sgstPaise).toBe(750);
    expect(t.totalPaise).toBe(15_750);
  });
});

describe("customerState", () => {
  it("prefers the stored code, then the GSTIN, else null", () => {
    expect(customerState({ stateCode: "24", gstin: "27X" })).toBe("24");
    expect(customerState({ stateCode: null, gstin: "27X" })).toBe("27");
    expect(customerState(null)).toBeNull();
  });
});

describe("paid, open and status", () => {
  const pays = [
    { amountPaise: 300, status: "approved" as const },
    { amountPaise: 200, status: "pending" as const },
    { amountPaise: 900, status: "rejected" as const },
  ];
  it("counts only approved payments as paid", () => {
    expect(paidOf(pays)).toBe(300);
    expect(openOf(1000, pays)).toBe(700);
    expect(openOf(200, pays)).toBe(0);
  });
  const base = {
    kind: "reply" as const,
    sharedAt: new Date(),
    payBy: "2026-12-20",
    dueDate: null,
  };
  const today = "2026-12-16";
  it("is draft until shared", () => {
    expect(statusOf({ ...base, sharedAt: null }, 1000, [], today)).toBe(
      "draft"
    );
  });
  it("is paid when approved payments cover a total above 0", () => {
    expect(
      statusOf(base, 1000, [{ amountPaise: 1000, status: "approved" }], today)
    ).toBe("paid");
  });
  it("is pending while a payment waits", () => {
    expect(statusOf(base, 1000, pays, today)).toBe("pending");
  });
  it("a reply is awaiting, or expired after its pay-by date (D75)", () => {
    expect(statusOf(base, 1000, [], today)).toBe("awaiting");
    expect(statusOf(base, 1000, [], "2026-12-21")).toBe("expired");
    expect(statusOf({ ...base, payBy: null }, 1000, [], "2030-01-01")).toBe(
      "awaiting"
    );
  });
  it("a bill is due, part paid or overdue", () => {
    const bill = { ...base, kind: "bill" as const, dueDate: "2026-12-20" };
    expect(statusOf(bill, 1000, [], today)).toBe("due");
    expect(
      statusOf(bill, 1000, [{ amountPaise: 1, status: "approved" }], today)
    ).toBe("part_paid");
    expect(statusOf(bill, 1000, [], "2026-12-21")).toBe("overdue");
  });
});

describe("numbers", () => {
  it("uses the Indian financial year", () => {
    expect(fyCode("2026-04-01")).toBe("2627");
    expect(fyCode("2027-03-31")).toBe("2627");
    expect(fyCode("2026-03-31")).toBe("2526");
  });
  it("formats PI-2627-0047", () => {
    expect(formatNumber("PI", "2627", 47)).toBe("PI-2627-0047");
    expect(formatNumber("INV", "2627", 12_345)).toBe("INV-2627-12345");
  });
  it("adds days to an ISO date", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});
