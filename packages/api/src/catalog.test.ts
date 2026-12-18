import { randomUUID } from "node:crypto";

import type { Session } from "@Biz4kit/auth";
import { withWorkspace } from "@Biz4kit/db";
import { member, user, workspace } from "@Biz4kit/db/schema/index";
import { appDb, hasDb } from "@Biz4kit/db/test/helpers";
import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { memoryFileStore } from "./files";
import { appRouter } from "./routers/index";

const sessionOf = (id: string, email: string) =>
  ({
    user: { id, email, name: "Test Owner", emailVerified: true },
    session: { id: randomUUID(), userId: id },
  }) as unknown as Session;

const png = (bytes = "fake png") => ({
  name: "photo.png",
  type: "image/png",
  dataBase64: Buffer.from(bytes).toString("base64"),
});

const base = {
  gstRate: null,
  showPrice: true,
  description: null,
  hsn: null,
  unit: null,
  category: null,
};

// Catalog (WBS 2.1) against the Neon test branch, as the app role (RLS on).
describe.skipIf(!hasDb)("catalog", () => {
  const db = hasDb ? appDb() : (null as never);
  const files = memoryFileStore();
  const webUrl = "https://app.example.test";
  const clientFor = (session: Session | null) =>
    createRouterClient(appRouter, {
      context: { db, session, files, webUrl },
    });
  const anon = clientFor(null);

  async function newOwner(name: string) {
    const id = randomUUID();
    const email = `owner-${id}@example.com`;
    await db.insert(user).values({ id, name: "Test Owner", email });
    const client = clientFor(sessionOf(id, email));
    const { slug } = await client.workspace.createDemo({ name });
    const mine = await client.workspace.mine();
    const wsId = mine.find((w) => w.slug === slug)?.id ?? "";
    return { client, slug, wsId, userId: id, email };
  }

  let a: Awaited<ReturnType<typeof newOwner>>;
  let b: Awaited<ReturnType<typeof newOwner>>;
  const ids: string[] = [];

  beforeAll(async () => {
    a = await newOwner("Cat Salon A");
    b = await newOwner("Cat Salon B");
    const rows = await Promise.all(
      [
        ["Haircut", "Hair"],
        ["Colour", "Hair"],
        ["Facial", "Skin"],
      ].map(([name, category]) =>
        a.client.catalog.save({
          ...base,
          slug: a.slug,
          name: name ?? "",
          category,
          pricePaise: 50_000,
        })
      )
    );
    const byName = new Map(rows.map((r) => [r.name, r.id]));
    ids.push(
      byName.get("Haircut") ?? "",
      byName.get("Colour") ?? "",
      byName.get("Facial") ?? ""
    );
  });

  it("saves a MOQ and refuses 0", async () => {
    const saved = await a.client.catalog.save({
      ...base,
      slug: a.slug,
      id: ids[0],
      name: "Haircut",
      category: "Hair",
      pricePaise: 50_000,
      moq: 3,
    });
    expect(saved.moq).toBe(3);
    await expect(
      a.client.catalog.save({
        ...base,
        slug: a.slug,
        name: "Bad",
        pricePaise: 1,
        moq: 0,
      })
    ).rejects.toThrow();
  });

  it("drag order: reorder changes the list and the public page; other workspaces are untouched", async () => {
    const other = await b.client.catalog.save({
      ...base,
      slug: b.slug,
      name: "B item",
      pricePaise: 100,
    });
    await a.client.catalog.reorder({
      slug: a.slug,
      ids: [ids[2] ?? "", ids[0] ?? "", ids[1] ?? "", other.id],
    });
    const list = await a.client.catalog.list({ slug: a.slug });
    expect(list.map((i) => i.name)).toEqual(["Facial", "Haircut", "Colour"]);
    const pub = await anon.catalogPublic.get({ slug: a.slug });
    expect(pub.items.map((i) => i.name)).toEqual([
      "Facial",
      "Haircut",
      "Colour",
    ]);
    expect(pub.categories).toEqual(["Skin", "Hair"]);
    const bList = await b.client.catalog.list({ slug: b.slug });
    expect(bList).toHaveLength(1);
    expect(bList[0]?.sort).toBe(0);
  });

  it("public page hides prices marked hidden and items taken off the catalog", async () => {
    await a.client.catalog.toggle({
      slug: a.slug,
      id: ids[1] ?? "",
      field: "showPrice",
    });
    await a.client.catalog.toggle({
      slug: a.slug,
      id: ids[2] ?? "",
      field: "active",
    });
    const pub = await anon.catalogPublic.get({ slug: a.slug });
    expect(pub.items.map((i) => i.name)).toEqual(["Haircut", "Colour"]);
    const hidden = pub.items.find((i) => i.name === "Colour");
    expect(hidden?.pricePaise).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain("50000");
    expect(pub.items.find((i) => i.name === "Haircut")?.pricePaise).toBe(
      50_000
    );
    expect(pub.business).not.toHaveProperty("gstin");
    await expect(
      anon.catalogPublic.get({ slug: "no-such-slug-here" })
    ).rejects.toThrow();
  });

  it("photos: png only, 4 per item, 5 MB, own workspace only; bytes are stored and removable", async () => {
    const id = ids[0] ?? "";
    const withPhoto = await a.client.catalog.addPhoto({
      slug: a.slug,
      id,
      file: png(),
    });
    expect(withPhoto.photos).toHaveLength(1);
    const key = `catalog/${a.wsId}/${withPhoto.photos[0]}`;
    const stored = await files.get(key);
    expect(stored?.type).toBe("image/png");

    await expect(
      a.client.catalog.addPhoto({
        slug: a.slug,
        id,
        file: { ...png(), type: "image/svg+xml" },
      })
    ).rejects.toThrow(/image/u);
    await expect(
      a.client.catalog.addPhoto({
        slug: a.slug,
        id,
        file: png("x".repeat(5 * 1024 * 1024 + 1)),
      })
    ).rejects.toThrow(/5 MB/u);
    await expect(
      b.client.catalog.addPhoto({ slug: b.slug, id, file: png() })
    ).rejects.toThrow(/not found/iu);

    for (let n = 0; n < 3; n += 1) {
      // oxlint-disable-next-line no-await-in-loop -- photo list is read, changed and written: one at a time
      await a.client.catalog.addPhoto({ slug: a.slug, id, file: png() });
    }
    await expect(
      a.client.catalog.addPhoto({ slug: a.slug, id, file: png() })
    ).rejects.toThrow(/4 photos/u);

    const pub = await anon.catalogPublic.get({ slug: a.slug });
    expect(pub.items.find((i) => i.id === id)?.photos[0]).toBe(
      `/files/catalog/${a.wsId}/${withPhoto.photos[0]}`
    );

    const after = await a.client.catalog.removePhoto({
      slug: a.slug,
      id,
      photoId: withPhoto.photos[0] ?? "",
    });
    expect(after.photos).toHaveLength(3);
    expect(await files.get(key)).toBeNull();
  });

  it("serial, model and cover fields are kept only when the business has the feature on (D85)", async () => {
    const id = ids[2] ?? "";
    const input = {
      ...base,
      slug: a.slug,
      id,
      name: "Facial",
      pricePaise: 50_000,
      tracked: true,
      model: "X1",
      modelNo: "X-100",
      cover: "warranty" as const,
      coverMonths: 12,
      trackBatch: true,
    };
    const before = await a.client.catalog.info({ slug: a.slug });
    expect(before.serials).toBe(false);
    const off = await a.client.catalog.save(input);
    expect(off).toMatchObject({ tracked: false, model: null, cover: null });

    await withWorkspace(db, a.wsId, (tx) =>
      tx
        .update(workspace)
        .set({ modules: { serials: true } })
        .where(eq(workspace.id, a.wsId))
    );
    const after = await a.client.catalog.info({ slug: a.slug });
    expect(after.serials).toBe(true);
    const on = await a.client.catalog.save(input);
    expect(on).toMatchObject({
      tracked: true,
      model: "X1",
      modelNo: "X-100",
      cover: "warranty",
      coverMonths: 12,
      trackBatch: true,
    });
    await expect(
      a.client.catalog.save({ ...input, coverMonths: null })
    ).rejects.toThrow(/months/u);
  });

  it("CSV: preview suggests columns, import adds good rows and reports bad lines, repeat import skips names", async () => {
    const csvText =
      'Item Name,Rate,Category,Tax Percentage\nWax,"1,200",Skin,18\n,5,Skin,\nPedicure,abc,Skin,\n';
    const prev = await a.client.catalog.importPreview({
      slug: a.slug,
      csvText,
    });
    expect(prev.headers).toEqual([
      "Item Name",
      "Rate",
      "Category",
      "Tax Percentage",
    ]);
    expect(prev.mapping).toMatchObject({
      name: 0,
      price: 1,
      category: 2,
      gstRate: 3,
    });
    expect(prev.rowCount).toBe(3);
    const done = await a.client.catalog.import({
      slug: a.slug,
      csvText,
      mapping: prev.mapping,
    });
    expect(done.added).toBe(1);
    expect(done.errors.map((e) => e.line)).toEqual([3, 4]);
    const all = await a.client.catalog.list({ slug: a.slug });
    const wax = all.find((i) => i.name === "Wax");
    expect(wax).toMatchObject({ pricePaise: 120_000, gstRate: 18 });
    const again = await a.client.catalog.import({
      slug: a.slug,
      csvText,
      mapping: prev.mapping,
    });
    expect(again.added).toBe(0);
    await expect(
      a.client.catalog.import({
        slug: a.slug,
        csvText,
        mapping: { name: 0 },
      })
    ).rejects.toThrow(/price/u);
  });

  it("CSV: a large file (more rows than one insert can bind) is imported in full", async () => {
    const c = await newOwner("Bulk Traders");
    const lines = Array.from({ length: 8000 }, (_, i) => `Part ${i},${i + 1}`);
    const done = await c.client.catalog.import({
      slug: c.slug,
      csvText: ["Name,Price", ...lines].join("\n"),
      mapping: { name: 0, price: 1 },
    });
    expect(done).toEqual({ added: 8000, errors: [] });
    const all = await c.client.catalog.list({ slug: c.slug });
    expect(all).toHaveLength(8000);
    expect(new Set(all.map((i) => i.sort)).size).toBe(8000);
  }, 60_000);

  it("price-list message uses the Price list template and the public link", async () => {
    const c = await a.client.customers.save({
      slug: a.slug,
      name: "Asha Rao",
      phone: "+91 90000 00002",
    });
    const m = await a.client.catalog.shareMessage({
      slug: a.slug,
      customerId: c.id,
    });
    expect(m.link).toBe(`${webUrl}/c/${a.slug}`);
    expect(m.subject).toBe("Our price list — Cat Salon A");
    expect(m.body).toBe(
      `Hi Asha, here is our current price list from Cat Salon A. Tap to browse and request a quote: ${webUrl}/c/${a.slug} — Test, Cat Salon A`
    );
  });

  it("staff cannot change the catalog; they can still read it", async () => {
    const id = randomUUID();
    const email = `staff-${id}@example.com`;
    await db.insert(user).values({ id, name: "Staff", email });
    await withWorkspace(db, a.wsId, (tx) =>
      tx.insert(member).values({
        userId: id,
        name: "Staff",
        email,
        role: "staff",
        status: "active",
      })
    );
    const staff = clientFor(sessionOf(id, email));
    const seen = await staff.catalog.list({ slug: a.slug });
    expect(seen.length).toBeGreaterThan(0);
    await expect(
      staff.catalog.save({ ...base, slug: a.slug, name: "X", pricePaise: 1 })
    ).rejects.toThrow(/permission/iu);
    await expect(
      staff.catalog.reorder({ slug: a.slug, ids: [] })
    ).rejects.toThrow(/permission/iu);
  });

  it("a signed-in user of another workspace cannot read or change this catalog", async () => {
    await expect(b.client.catalog.list({ slug: a.slug })).rejects.toThrow();
    await expect(
      b.client.catalog.toggle({
        slug: a.slug,
        id: ids[0] ?? "",
        field: "active",
      })
    ).rejects.toThrow();
  });
});
