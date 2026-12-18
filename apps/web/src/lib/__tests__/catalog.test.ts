import { describe, expect, it } from "vitest";

import {
  assetUrl,
  catalogUrl,
  checkPhotoFile,
  groupByCategory,
  moqLabel,
  nudge,
} from "../catalog";

describe("catalog helpers", () => {
  it("groups by category in order of first appearance, uncategorised last", () => {
    const groups = groupByCategory([
      { category: "Skin", id: 1 },
      { category: null, id: 2 },
      { category: "Hair", id: 3 },
      { category: "Skin", id: 4 },
    ]);
    expect(groups.map((g) => g.category)).toEqual(["Skin", "Hair", null]);
    expect(groups[0]?.items.map((i) => i.id)).toEqual([1, 4]);
  });

  it("shows a MOQ only above 1", () => {
    expect(moqLabel(null, "pcs")).toBe("");
    expect(moqLabel(1, "pcs")).toBe("");
    expect(moqLabel(12, "pcs")).toBe("Min. order 12 pcs");
    expect(moqLabel(5, null)).toBe("Min. order 5");
  });

  it("moves an id one place and stops at the ends", () => {
    expect(nudge(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(nudge(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(nudge(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(nudge(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });

  it("builds the page link and the photo address", () => {
    expect(catalogUrl("https://app.example.test/", "demo")).toBe(
      "https://app.example.test/c/demo"
    );
    expect(assetUrl("/files/catalog/w/p", "http://localhost:3001/")).toBe(
      "http://localhost:3001/files/catalog/w/p"
    );
  });

  it("checks a photo: raster image up to 5 MB", () => {
    expect(checkPhotoFile({ size: 10, type: "image/png" })).toBeNull();
    expect(checkPhotoFile({ size: 10, type: "image/svg+xml" })).toMatch(/PNG/u);
    expect(
      checkPhotoFile({ size: 10, type: "application/pdf" })
    ).not.toBeNull();
    expect(
      checkPhotoFile({ size: 5 * 1024 * 1024 + 1, type: "image/jpeg" })
    ).toMatch(/5 MB/u);
  });
});
