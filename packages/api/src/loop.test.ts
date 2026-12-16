import { randomUUID } from "node:crypto";

import type { Session } from "@Biz4kit/auth";
import { withWorkspace } from "@Biz4kit/db";
import { payment, user } from "@Biz4kit/db/schema/index";
import { appDb, hasDb } from "@Biz4kit/db/test/helpers";
import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { hashToken } from "./biz/payments";
import { memoryFileStore } from "./files";
import { appRouter } from "./routers/index";

const sessionOf = (id: string, email: string) =>
  ({
    user: { id, email, name: "Test Owner", emailVerified: true },
    session: { id: randomUUID(), userId: id },
  }) as unknown as Session;
const linkIn = (body: string) =>
  /\/a\/(?<token>[\w-]+)/u.exec(body)?.groups?.token ?? "";
const seq = (no: string) => Number(no.split("-")[2]);

// The whole sale loop against the Neon test branch, as the app role (RLS on).
describe.skipIf(!hasDb)("sale loop", () => {
  const db = hasDb ? appDb() : (null as never);
  const files = memoryFileStore();
  const webUrl = "https://app.example.test";

  const clientFor = (session: Session | null) =>
    createRouterClient(appRouter, {
      context: { db, session, files, webUrl },
    });
  const anon = clientFor(null);

  async function newUser() {
    const id = randomUUID();
    const email = `owner-${id}@example.com`;
    await db.insert(user).values({ id, name: "Test Owner", email });
    return { client: clientFor(sessionOf(id, email)), email };
  }

  let owner: Awaited<ReturnType<typeof newUser>>;
  let slug = "";
  let customerId = "";
  let itemId = "";
  let wsId = "";
  type Mail = Awaited<ReturnType<typeof owner.client.outbox.list>>[number];
  const findMail = async (pred: (m: Mail) => boolean) => {
    const all = await owner.client.outbox.list({ slug });
    return all.find(pred);
  };

  const png = {
    name: "proof.png",
    type: "image/png",
    dataBase64: Buffer.from("fake png bytes").toString("base64"),
  };

  const newReply = (ratePaise = 100_000) =>
    owner.client.replies.create({
      slug,
      customerId,
      lines: [
        {
          itemId,
          name: "Haircut",
          qty: 1,
          ratePaise,
          gstRate: 18,
          hsn: "9997",
        },
      ],
      payBy: "2099-12-31",
    });

  beforeAll(async () => {
    owner = await newUser();
    ({ slug } = await owner.client.workspace.createDemo({
      name: "Loop Salon",
    }));
    const item = await owner.client.catalog.save({
      slug,
      name: "Haircut",
      pricePaise: 100_000,
      gstRate: 18,
      hsn: "9997",
      unit: "visit",
      category: "Hair",
      description: null,
      showPrice: true,
    });
    itemId = item.id;
    const c = await owner.client.customers.save({
      slug,
      name: "Test Customer",
      phone: "+91 90000 00001",
      email: `customer-${randomUUID()}@example.com`,
    });
    customerId = c.id;
    const mine = await owner.client.workspace.mine();
    wsId = mine.find((w) => w.slug === slug)?.id ?? "";
  });

  it("lists the new workspace for its owner", async () => {
    const mine = await owner.client.workspace.mine();
    expect(mine).toContainEqual(
      expect.objectContaining({ slug, name: "Loop Salon", role: "owner" })
    );
  });

  it("creates a reply with the next gap-free PI- number and emails the pay link", async () => {
    const a = await newReply();
    const b = await newReply();
    expect(a.piNumber).toMatch(/^PI-\d{4}-\d{4}$/u);
    expect(seq(b.piNumber)).toBe(seq(a.piNumber) + 1);
    const mail = await findMail((m) => m.body.includes(`/i/${b.token}`));
    expect(mail?.subject).toBe(`Your price ${b.piNumber} from Loop Salon`);
    const detail = await owner.client.invoices.get({ slug, id: a.id });
    expect(detail).toMatchObject({
      status: "awaiting",
      payPath: `/i/${a.token}`,
      totals: { subtotalPaise: 100_000, totalPaise: 100_000 },
    });
  });

  it("runs proof → pending → approve from email → INV- and paid; the link works once", async () => {
    const reply = await newReply();
    const page = await anon.pay.get({ token: reply.token });
    expect(page).toMatchObject({
      piNumber: reply.piNumber,
      openPaise: 100_000,
      status: "awaiting",
    });

    await expect(
      anon.pay.submitProof({
        token: reply.token,
        amountPaise: 100_000,
        method: "upi",
      })
    ).rejects.toThrow(/screenshot or receipt/u);
    await expect(
      anon.pay.submitProof({
        token: reply.token,
        amountPaise: 100_001,
        method: "upi",
        file: png,
      })
    ).rejects.toThrow(/Overpayments/u);

    const sent = await anon.pay.submitProof({
      token: reply.token,
      amountPaise: 100_000,
      method: "upi",
      reference: "UTR123",
      file: png,
    });
    expect(sent.status).toBe("pending");
    const after = await anon.pay.get({ token: reply.token });
    expect(after.status).toBe("pending");

    const pending = await owner.client.payments.pending({ slug });
    expect(pending).toContainEqual(
      expect.objectContaining({ id: sent.paymentId, hasProof: true })
    );
    const proof = await owner.client.payments.proof({
      slug,
      id: sent.paymentId,
    });
    expect(proof).toEqual({
      name: "proof.png",
      type: "image/png",
      dataBase64: png.dataBase64,
    });

    const mail = await findMail((m) =>
      Boolean(m.subject?.startsWith(`Payment proof waiting: ${reply.piNumber}`))
    );
    expect(mail?.to).toBe(owner.email);
    const approveToken = linkIn(mail?.body ?? "");
    expect(approveToken).not.toBe("");

    // Only the hash is stored (D57).
    const [stored] = await withWorkspace(db, wsId, (tx) =>
      tx.select().from(payment).where(eq(payment.id, sent.paymentId))
    );
    expect(stored?.approveTokenHash).toBe(hashToken(approveToken));
    expect(Object.values(stored ?? {}).map(String)).not.toContain(approveToken);

    expect(await anon.approve.get({ token: approveToken })).toMatchObject({
      piNumber: reply.piNumber,
      amountPaise: 100_000,
      expired: false,
      used: false,
    });
    const done = await anon.approve.decide({
      token: approveToken,
      decision: "approve",
    });
    expect(done.invoiceStatus).toBe("paid");
    expect(done.invNumber).toMatch(/^INV-\d{4}-\d{4}$/u);

    await expect(
      anon.approve.decide({ token: approveToken, decision: "approve" })
    ).rejects.toThrow(/already used/u);
    const again = await anon.approve.get({ token: approveToken });
    expect(again.used).toBe(true);

    const detail = await owner.client.invoices.get({ slug, id: reply.id });
    expect(detail).toMatchObject({
      status: "paid",
      invNumber: done.invNumber,
      paidPaise: 100_000,
    });
    const receipt = await findMail(
      (m) => m.subject === `Receipt for ${done.invNumber}`
    );
    expect(receipt).toBeDefined();
  });

  it("approves in the app and refuses an expired link", async () => {
    const reply = await newReply(50_000);
    const sent = await anon.pay.submitProof({
      token: reply.token,
      amountPaise: 20_000,
      method: "cash",
    });
    const result = await owner.client.payments.approve({
      slug,
      id: sent.paymentId,
    });
    // Part of a reply paid: not covered, so no INV- number yet.
    expect(result).toEqual({ invoiceStatus: "awaiting", invNumber: null });

    const late = await anon.pay.submitProof({
      token: reply.token,
      amountPaise: 30_000,
      method: "upi",
      file: png,
    });
    const mail = await findMail((m) =>
      Boolean(
        m.subject?.startsWith(`Payment proof waiting: ${reply.piNumber} · ₹300`)
      )
    );
    const t = linkIn(mail?.body ?? "");
    await withWorkspace(db, wsId, (tx) =>
      tx
        .update(payment)
        .set({ approveTokenExpiresAt: new Date(Date.now() - 1000) })
        .where(eq(payment.id, late.paymentId))
    );
    const old = await anon.approve.get({ token: t });
    expect(old.expired).toBe(true);
    await expect(
      anon.approve.decide({ token: t, decision: "approve" })
    ).rejects.toThrow(/expired/u);
    await expect(
      owner.client.payments.reject({ slug, id: late.paymentId, note: " " })
    ).rejects.toThrow(/Say why/u);
    expect(
      await owner.client.payments.reject({
        slug,
        id: late.paymentId,
        note: "Blurry",
      })
    ).toEqual({ ok: true });
  });

  it("refuses a bad file", async () => {
    const reply = await newReply();
    await expect(
      anon.pay.submitProof({
        token: reply.token,
        amountPaise: 1000,
        method: "upi",
        file: { ...png, type: "text/html" },
      })
    ).rejects.toThrow(/photo or a PDF/u);
  });

  it("refuses reads across workspaces", async () => {
    const other = await newUser();
    const { slug: otherSlug } = await other.client.workspace.createDemo({
      name: "Other Salon",
    });
    const reply = await newReply();
    await expect(
      owner.client.catalog.list({ slug: otherSlug })
    ).rejects.toThrow(/not a member/u);
    await expect(
      other.client.invoices.get({ slug, id: reply.id })
    ).rejects.toThrow(/not a member/u);
    await expect(
      other.client.invoices.get({ slug: otherSlug, id: reply.id })
    ).rejects.toThrow(/not found/u);
    expect(await other.client.invoices.list({ slug: otherSlug })).toEqual([]);
    expect(await other.client.outbox.list({ slug: otherSlug })).toEqual([]);
    await expect(anon.pay.get({ token: "x".repeat(32) })).rejects.toThrow(
      /not valid/u
    );
    await expect(anon.catalog.list({ slug })).rejects.toThrow();
  });
});
