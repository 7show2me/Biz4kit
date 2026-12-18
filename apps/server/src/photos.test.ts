import { memoryFileStore } from "@Biz4kit/api/files";
import { describe, expect, it } from "vitest";

import { catalogPhotos } from "./photos";

describe("catalog photo route", () => {
  const files = memoryFileStore();
  const app = catalogPhotos(files);

  it("serves a stored photo with its type and nosniff", async () => {
    await files.put("catalog/ws1/p1", new Uint8Array([1, 2, 3]), "image/png");
    const res = await app.request("/files/catalog/ws1/p1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it("is 404 for a missing photo and for keys that try to leave the folder", async () => {
    const missing = await app.request("/files/catalog/ws1/none");
    const dots = await app.request("/files/catalog/ws1/..%2F..%2Fx");
    const up = await app.request("/files/catalog/..%2Fproofs/p1");
    expect([missing.status, dots.status, up.status]).toEqual([404, 404, 404]);
  });
});
