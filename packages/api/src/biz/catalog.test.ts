import { describe, expect, it } from "vitest";

import {
  MAX_ITEM_PHOTOS,
  minQty,
  moveIds,
  parseCsv,
  planImport,
  rupeesToPaise,
  suggestMapping,
} from "./catalog";

describe("parseCsv", () => {
  it("reads quoted commas, doubled quotes and line breaks inside quotes", () => {
    const rows = parseCsv(
      '\uFEFFName,Price\r\n"Cut, wash",300\n"Say ""hi""",10\n"two\nlines",5\n\n'
    );
    expect(rows.map((r) => r.cells)).toEqual([
      ["Name", "Price"],
      ["Cut, wash", "300"],
      ['Say "hi"', "10"],
      ["two\nlines", "5"],
    ]);
    expect(rows.map((r) => r.line)).toEqual([1, 2, 3, 4]);
  });
});

describe("suggestMapping", () => {
  it("suggests columns from Vyapar, Zoho, Refrens and Dukaan style headers", () => {
    expect(
      suggestMapping(["Item name", "Sale price", "Category", "HSN", "Tax rate"])
    ).toMatchObject({ name: 0, price: 1, category: 2, hsn: 3, gstRate: 4 });
    expect(
      suggestMapping([
        "Item Name",
        "Rate",
        "Usage unit",
        "HSN/SAC",
        "Description",
      ])
    ).toMatchObject({ name: 0, price: 1, unit: 2, hsn: 3, description: 4 });
    expect(
      suggestMapping(["Product name", "Price", "Category", "Description"])
    ).toMatchObject({ name: 0, price: 1, category: 2, description: 3 });
  });

  it("does not guess between a price and a discounted price, and uses a column once", () => {
    const m = suggestMapping(["Name", "Price", "Discounted price"]);
    expect(m.price).toBe(1);
    expect(Object.values(m).filter((v) => v === 2)).toHaveLength(0);
  });
});

describe("rupeesToPaise", () => {
  it("accepts rupees with symbol, commas and paise; refuses the rest", () => {
    expect(rupeesToPaise("₹1,250.50")).toBe(125_050);
    expect(rupeesToPaise("300")).toBe(30_000);
    expect(rupeesToPaise("")).toBeNull();
    expect(rupeesToPaise("abc")).toBeNull();
    expect(rupeesToPaise("-5")).toBeNull();
    expect(rupeesToPaise("1.234")).toBeNull();
  });
});

const rows = (...r: string[][]) =>
  r.map((cells, i) => ({ line: i + 2, cells }));

describe("planImport", () => {
  const mapping = { name: 0, price: 1, category: 2, gstRate: 3, moq: 4 };
  it("keeps good rows and reports bad ones by line number", () => {
    const out = planImport(
      rows(
        ["Beard trim", "300", "Hair", "18%", "2"],
        ["", "100", "Hair", "", ""],
        ["Facial", "x", "Skin", "", ""],
        ["Wax", "500", "Skin", "abc", ""],
        ["Spa", "900", "Skin", "", "0"],
        ["beard TRIM", "300", "Hair", "", ""]
      ),
      mapping,
      new Set()
    );
    expect(out.items).toEqual([
      expect.objectContaining({
        name: "Beard trim",
        pricePaise: 30_000,
        category: "Hair",
        gstRate: 18,
        moq: 2,
      }),
    ]);
    expect(out.errors.map((e) => e.line)).toEqual([3, 4, 5, 6, 7]);
    expect(out.errors[4]?.msg).toMatch(/already/u);
  });

  it("skips names already in the catalog", () => {
    const out = planImport(
      rows(["Haircut", "100", "", "", ""]),
      mapping,
      new Set(["haircut"])
    );
    expect(out.items).toHaveLength(0);
    expect(out.errors[0]?.msg).toMatch(/already/u);
  });

  it("refuses MOQs and texts the item editor would refuse", () => {
    const long = "x".repeat(501);
    const out = planImport(
      rows(
        ["Bolt", "1", "", "", "99999999999"],
        [long, "1", "", "", ""],
        ["Nut", "1", long, "", ""],
        ["Washer", "1", "", "", "1000000"]
      ),
      mapping,
      new Set()
    );
    expect(out.items.map((i) => i.name)).toEqual(["Washer"]);
    expect(out.errors.map((e) => e.line)).toEqual([2, 3, 4]);
    expect(out.errors[0]?.msg).toMatch(/minimum order/u);
  });

  it("needs a name column and a price column", () => {
    expect(() => planImport(rows(["a", "1"]), { name: 0 }, new Set())).toThrow(
      /price/u
    );
  });
});

describe("minQty, moveIds and limits", () => {
  it("minQty is 1 without a MOQ", () => {
    expect(minQty(null)).toBe(1);
    expect(minQty(1)).toBe(1);
    expect(minQty(12)).toBe(12);
  });
  it("moveIds puts the moved id before the target", () => {
    expect(moveIds(["a", "b", "c", "d"], "d", 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveIds(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
  });
  it("allows 4 photos per item as the prototype does", () => {
    expect(MAX_ITEM_PHOTOS).toBe(4);
  });
});
