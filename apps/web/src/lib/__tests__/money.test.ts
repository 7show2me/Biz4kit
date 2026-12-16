import { describe, expect, it } from "vitest";

import { fmtDate, formatPaise, paiseToRupees, rupeesToPaise } from "../money";

describe("money in paise", () => {
  it("formats paise as rupees with Indian grouping, like the prototype inr()", () => {
    expect(formatPaise(0)).toBe("₹0");
    expect(formatPaise(80_000)).toBe("₹800");
    expect(formatPaise(12_345_600)).toBe("₹1,23,456");
    expect(formatPaise(150_050)).toBe("₹1,500.50");
    expect(formatPaise(5)).toBe("₹0.05");
    expect(formatPaise(-25_000)).toBe("−₹250");
  });

  it("reads rupees typed by the owner into paise", () => {
    expect(rupeesToPaise("800")).toBe(80_000);
    expect(rupeesToPaise("1,250.5")).toBe(125_050);
    expect(rupeesToPaise("₹ 99.99")).toBe(9999);
    expect(rupeesToPaise("0")).toBe(0);
  });

  it("refuses text that is not a rupee amount", () => {
    expect(rupeesToPaise("")).toBeNull();
    expect(rupeesToPaise("abc")).toBeNull();
    expect(rupeesToPaise("-5")).toBeNull();
    expect(rupeesToPaise("1.234")).toBeNull();
  });

  it("round-trips paise through the input value", () => {
    for (const paise of [0, 1, 99, 100, 125_050, 12_345_600]) {
      expect(rupeesToPaise(paiseToRupees(paise))).toBe(paise);
    }
    expect(paiseToRupees(120_000)).toBe("1200");
    expect(paiseToRupees(125_050)).toBe("1250.50");
  });

  it("shows dates as the prototype does", () => {
    expect(fmtDate("2026-10-28")).toBe("Wed 28 Oct");
    expect(fmtDate(null)).toBe("");
  });
});
