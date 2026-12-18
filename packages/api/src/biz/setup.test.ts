import { describe, expect, it } from "vitest";

import {
  checkBrand,
  checkGstin,
  checkHours,
  checkPrefixes,
  checkSlug,
  contrastWhite,
  modulesFor,
  slugify,
} from "./setup";

describe("slug (D47: <slug>.biz4kit.com, DNS label form)", () => {
  it("suggests a slug from the business name", () => {
    expect(slugify("Glow & Co. Salon!")).toBe("glow-co-salon");
    expect(slugify("  ")).toBe("");
  });
  it("accepts small letters, digits and inner hyphens", () => {
    expect(checkSlug("glow-salon-2")).toBe(true);
    expect(checkSlug("a")).toBe(true);
  });
  it("rejects capitals, spaces, edge hyphens, dots and over 63 characters", () => {
    for (const bad of [
      "Glow",
      "glow salon",
      "-glow",
      "glow-",
      "a.b",
      "",
      "a".repeat(64),
    ]) {
      expect(checkSlug(bad)).toBe(false);
    }
  });
});

describe("brand colours and the contrast gate", () => {
  it("measures white labels on a colour (WCAG)", () => {
    expect(contrastWhite("#000000")).toBeCloseTo(21, 0);
    expect(contrastWhite("#ffffff")).toBeCloseTo(1, 1);
    expect(contrastWhite("nope")).toBe(0);
  });
  it("accepts a dark main colour", () => {
    expect(checkBrand({ primary: "#9f1239", accent: "#0f766e" })).toBeNull();
  });
  it("refuses a main colour under 4.5:1 and says the ratio", () => {
    expect(checkBrand({ primary: "#ffeb3b", accent: "#0f766e" })).toMatch(
      /4\.5:1/u
    );
  });
  it("refuses a value that is not a hex colour", () => {
    expect(checkBrand({ primary: "red", accent: "#0f766e" })).toMatch(/hex/u);
    expect(checkBrand({ primary: "#9f1239", accent: "#zzz" })).toMatch(/hex/u);
  });
});

describe("GSTIN", () => {
  it("accepts the 15-character form", () => {
    expect(checkGstin("27AAKFG4821M1Z3")).toBe(true);
  });
  it("rejects a short or lower-case value", () => {
    expect(checkGstin("27AAKFG4821M1Z")).toBe(false);
    expect(checkGstin("27aakfg4821m1z3")).toBe(false);
  });
});

describe("numbering prefixes (D60)", () => {
  it("upper-cases and accepts 1 to 6 letters", () => {
    expect(checkPrefixes("pi", "inv")).toEqual({ PI: "PI", INV: "INV" });
  });
  it("refuses digits, empty and over 6 letters", () => {
    expect(checkPrefixes("P1", "INV")).toBeNull();
    expect(checkPrefixes("", "INV")).toBeNull();
    expect(checkPrefixes("PI", "ABCDEFG")).toBeNull();
  });
  it("refuses two equal prefixes: separate series", () => {
    expect(checkPrefixes("DOC", "doc")).toBeNull();
  });
});

describe("opening hours (D97, D99)", () => {
  it("accepts up to two ranges a day; a missing day is closed", () => {
    expect(
      checkHours({
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
        tue: [],
      })
    ).toEqual({
      mon: [
        ["09:00", "13:00"],
        ["16:00", "20:00"],
      ],
    });
  });
  it("refuses three ranges, an end before the start and overlap", () => {
    expect(
      checkHours({
        mon: [
          ["09:00", "10:00"],
          ["11:00", "12:00"],
          ["13:00", "14:00"],
        ],
      })
    ).toBeNull();
    expect(checkHours({ mon: [["13:00", "09:00"]] })).toBeNull();
    expect(
      checkHours({
        mon: [
          ["09:00", "13:00"],
          ["12:00", "14:00"],
        ],
      })
    ).toBeNull();
  });
  it("refuses a bad time or an unknown day", () => {
    expect(checkHours({ mon: [["9am", "5pm"]] })).toBeNull();
    expect(checkHours({ funday: [["09:00", "10:00"]] })).toBeNull();
  });
  it("sorts ranges so the earlier one comes first", () => {
    expect(
      checkHours({
        mon: [
          ["16:00", "20:00"],
          ["09:00", "13:00"],
        ],
      })
    ).toEqual({
      mon: [
        ["09:00", "13:00"],
        ["16:00", "20:00"],
      ],
    });
  });
});

describe("starter modules (D85)", () => {
  it("turns serials on for Wholesaler and Manufacturer only", () => {
    expect(modulesFor("Wholesaler").serials).toBe(true);
    expect(modulesFor("Manufacturer").serials).toBe(true);
    expect(modulesFor("Salon or spa").serials).toBe(false);
    expect(modulesFor("Salon or spa")).toEqual({
      board: false,
      customers: false,
      jobs: false,
      serials: false,
    });
  });
});
