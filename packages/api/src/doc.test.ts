import { randomUUID } from "node:crypto";

import type { Session } from "@Biz4kit/auth";
import { user } from "@Biz4kit/db/schema/index";
import { appDb, hasDb } from "@Biz4kit/db/test/helpers";
import { createRouterClient } from "@orpc/server";
import { beforeAll, describe, expect, it } from "vitest";

import { memoryFileStore } from "./files";
import { appRouter } from "./routers/index";

const sessionOf = (id: string, email: string) =>
  ({
    user: { id, email, name: "Doc Owner", emailVerified: true },
    session: { id: randomUUID(), userId: id },
  }) as unknown as Session;

// The doc editor against the Neon test branch, as the app role (RLS on).
describe.skipIf(!hasDb)("doc editor", () => {
  const db = hasDb ? appDb() : (null as never);
  const files = memoryFileStore();
  const clientFor = (session: Session | null) =>
    createRouterClient(appRouter, {
      context: { db, session, files, webUrl: "https://app.example.test" },
    });
  const anon = clientFor(null);
  let owner: ReturnType<typeof clientFor>;
  let other: ReturnType<typeof clientFor>;
  let slug = "";
  let otherSlug = "";
  let customerId = "";

  async function member(name: string) {
    const id = randomUUID();
    const email = `doc-${id}@example.com`;
    await db.insert(user).values({ id, name: "Doc Owner", email });
    const c = clientFor(sessionOf(id, email));
    const ws = await c.workspace.createDemo({ name });
    return { c, slug: ws.slug };
  }

  const newReply = () =>
    owner.replies.create({
      slug,
      customerId,
      lines: [
        {
          itemId: null,
          name: "Haircut",
          qty: 1,
          ratePaise: 100_000,
          gstRate: 18,
          hsn: "9997",
        },
      ],
      payBy: "2099-12-31",
    });

  beforeAll(async () => {
    const a = await member("Doc Salon");
    ({ c: owner, slug } = a);
    const b = await member("Other Salon");
    ({ c: other, slug: otherSlug } = b);
    const c = await owner.customers.save({
      slug,
      name: "Doc Customer",
      phone: "+91 90000 00002",
      email: `customer-${randomUUID()}@example.com`,
    });
    customerId = c.id;
  });

  it("saves a new version under the same PI- number and keeps the old one", async () => {
    const reply = await newReply();
    const saved = await owner.doc.save({
      slug,
      id: reply.id,
      lines: [
        {
          itemId: null,
          name: "Haircut",
          qty: 2,
          ratePaise: 100_000,
          gstRate: 18,
          hsn: "9997",
        },
        {
          itemId: null,
          name: "Wash",
          qty: 1,
          ratePaise: 20_000,
          gstRate: 18,
          hsn: null,
        },
      ],
      scopeText: "Two visits in January.",
      discountPaise: 0,
      version: 1,
    });
    expect(saved.version).toBe(2);
    const d = await owner.invoices.get({ slug, id: reply.id });
    expect(d.piNumber).toBe(reply.piNumber);
    expect(d.version).toBe(2);
    expect(d.lines).toHaveLength(2);
    expect(d.scopeText).toBe("Two visits in January.");
    expect(d.totalPaise).toBe(220_000);
    expect(d.versions).toEqual([
      expect.objectContaining({ version: 1, totalPaise: 100_000 }),
    ]);
    // A second save from the stale version 1 is refused, not written over version 2.
    await expect(
      owner.doc.save({
        slug,
        id: reply.id,
        lines: [
          {
            itemId: null,
            name: "Haircut",
            qty: 1,
            ratePaise: 100_000,
            gstRate: 18,
            hsn: "9997",
          },
        ],
        scopeText: null,
        discountPaise: 0,
        version: 1,
      })
    ).rejects.toThrow(/saved version 2/iu);
  });

  it("rejects an empty document and a foreign workspace", async () => {
    const reply = await newReply();
    await expect(
      owner.doc.save({
        slug,
        id: reply.id,
        lines: [],
        scopeText: null,
        discountPaise: 0,
        version: 1,
      })
    ).rejects.toThrow();
    await expect(
      other.doc.save({
        slug: otherSlug,
        id: reply.id,
        lines: [
          {
            itemId: null,
            name: "X",
            qty: 1,
            ratePaise: 100,
            gstRate: null,
            hsn: null,
          },
        ],
        scopeText: null,
        discountPaise: 0,
        version: 1,
      })
    ).rejects.toThrow(/not found/iu);
  });

  it("keeps comments on the team side: stamped, in get, not in the customer PDF", async () => {
    const reply = await newReply();
    const c = await owner.doc.comment({
      slug,
      id: reply.id,
      text: "Check the rate",
    });
    expect(c.author).toBe("Doc Owner");
    const d = await owner.invoices.get({ slug, id: reply.id });
    expect(d.comments).toHaveLength(1);
    expect(d.view.rows.some((r) => r.kind === "comment")).toBe(true);
    const pdf = await owner.doc.pdf({ slug, id: reply.id });
    const text = Buffer.from(pdf.dataBase64, "base64").toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).not.toContain("Check the rate");
  });

  it("cannot be edited after the payment is approved", async () => {
    const reply = await newReply();
    const sent = await anon.pay.submitProof({
      token: reply.token,
      amountPaise: 100_000,
      method: "upi",
      reference: "UTR-DOC",
      file: {
        name: "proof.png",
        type: "image/png",
        dataBase64: Buffer.from("fake png bytes").toString("base64"),
      },
    });
    await owner.payments.approve({ slug, id: sent.paymentId });
    await expect(
      owner.doc.save({
        slug,
        id: reply.id,
        lines: [
          {
            itemId: null,
            name: "X",
            qty: 1,
            ratePaise: 100,
            gstRate: null,
            hsn: null,
          },
        ],
        scopeText: null,
        discountPaise: 0,
        version: 1,
      })
    ).rejects.toThrow(/cannot be edited/iu);
    const d = await owner.invoices.get({ slug, id: reply.id });
    expect(d.editable).toBe(false);
  });
});
