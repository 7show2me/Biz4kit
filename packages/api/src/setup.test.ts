import { randomUUID } from "node:crypto";

import type { Session } from "@Biz4kit/auth";
import { user } from "@Biz4kit/db/schema/index";
import { appDb, hasDb } from "@Biz4kit/db/test/helpers";
import { createRouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import { memoryFileStore } from "./files";
import { appRouter } from "./routers/index";

const sessionOf = (id: string, email: string) =>
  ({
    user: { id, email, name: "Test Owner", emailVerified: true },
    session: { id: randomUUID(), userId: id },
  }) as unknown as Session;

const unique = () => `t-${randomUUID().slice(0, 12)}`;

// Onboarding (WBS 1.4) against the Neon test branch, as the app role (RLS on).
describe.skipIf(!hasDb)("workspace setup", () => {
  const db = hasDb ? appDb() : (null as never);
  const files = memoryFileStore();
  const clientFor = (session: Session | null) =>
    createRouterClient(appRouter, { context: { db, session, files } });

  async function newUser() {
    const id = randomUUID();
    const email = `owner-${id}@example.com`;
    await db.insert(user).values({ id, name: "Test Owner", email });
    return clientFor(sessionOf(id, email));
  }

  it("creates a workspace with the user as Owner, Lite mode, closed until set", async () => {
    const c = await newUser();
    const slug = unique();
    const out = await c.setup.create({
      name: "Test Biz",
      slug,
      vertical: "Wholesaler",
      previousApp: "Vyapar",
    });
    expect(out.slug).toBe(slug);
    const got = await c.setup.get({ slug });
    expect(got).toMatchObject({
      name: "Test Biz",
      role: "owner",
      vertical: "Wholesaler",
      previousApp: "Vyapar",
      openingHours: {},
      modules: { board: false, customers: false, jobs: false, serials: true },
    });
  });

  it("refuses a bad slug and a taken slug", async () => {
    const c = await newUser();
    await expect(
      c.setup.create({ name: "X", slug: "Bad Slug" })
    ).rejects.toThrow(/small letters/u);
    const slug = unique();
    await c.setup.create({ name: "A", slug });
    const other = await newUser();
    await expect(other.setup.create({ name: "B", slug })).rejects.toThrow(
      /taken/u
    );
  });

  it("refuses a main colour under 4.5:1 and saves a good pair", async () => {
    const c = await newUser();
    const slug = unique();
    await c.setup.create({ name: "A", slug });
    await expect(
      c.setup.saveBrand({ slug, primary: "#ffeb3b", accent: "#0f766e" })
    ).rejects.toThrow(/4\.5:1/u);
    await c.setup.saveBrand({ slug, primary: "#9f1239", accent: "#0f766e" });
    const saved = await c.setup.get({ slug });
    expect(saved.brand).toMatchObject({
      primary: "#9f1239",
      accent: "#0f766e",
    });
  });

  it("stores a logo and returns it; refuses a non-image", async () => {
    const c = await newUser();
    const slug = unique();
    await c.setup.create({ name: "A", slug });
    const png = {
      name: "l.png",
      type: "image/png",
      dataBase64: Buffer.from("png").toString("base64"),
    };
    await c.setup.uploadLogo({ slug, file: png });
    const saved = await c.setup.get({ slug });
    expect(saved.logoUrl).toMatch(/^data:image\/png;base64,/u);
    await expect(
      c.setup.uploadLogo({ slug, file: { ...png, type: "application/pdf" } })
    ).rejects.toThrow(/image/u);
  });

  it("saves details, GSTIN state code, prefixes, terms and opening hours", async () => {
    const c = await newUser();
    const slug = unique();
    await c.setup.create({ name: "A", slug });
    await expect(c.setup.saveDetails({ slug, gstin: "BAD" })).rejects.toThrow(
      /GSTIN/u
    );
    await c.setup.saveDetails({
      slug,
      phone: "9000000000",
      gstin: "27AAKFG4821M1Z3",
      upi: "shop@upi",
      PI_prefix: "qt",
      INV_prefix: "tax",
      terms: "Pay within 7 days.",
    });
    await c.setup.saveHours({
      slug,
      hours: {
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
      },
    });
    const got = await c.setup.get({ slug });
    expect(got).toMatchObject({
      gstin: "27AAKFG4821M1Z3",
      stateCode: "27",
      upi: "shop@upi",
      numbering: { PI: { prefix: "QT" }, INV: { prefix: "TAX" } },
      terms: "Pay within 7 days.",
      openingHours: {
        mon: [
          ["09:00", "13:00"],
          ["16:00", "20:00"],
        ],
      },
    });
    await expect(
      c.setup.saveHours({ slug, hours: { mon: [["13:00", "09:00"]] } })
    ).rejects.toThrow(/hours/iu);
  });

  it("keeps another workspace out (tenant isolation) and needs sign-in", async () => {
    const a = await newUser();
    const slug = unique();
    await a.setup.create({ name: "A", slug });
    const b = await newUser();
    await expect(b.setup.get({ slug })).rejects.toThrow();
    await expect(
      b.setup.saveBrand({ slug, primary: "#9f1239", accent: "#0f766e" })
    ).rejects.toThrow();
    await expect(
      clientFor(null).setup.create({ name: "A", slug: unique() })
    ).rejects.toThrow();
  });

  it("done step: catalog link and price-list message", async () => {
    const c = await newUser();
    const slug = unique();
    await c.setup.create({ name: "Glow Salon", slug });
    const d = await c.setup.done({ slug });
    expect(d.catalogUrl).toBe(`https://${slug}.biz4kit.com`);
    expect(d.priceListMessage).toContain("Glow Salon");
    expect(d.priceListMessage).toContain(`${slug}.biz4kit.com`);
  });
});
