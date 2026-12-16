import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { withLink, withWorkspace } from "./index";
import { customer, invoice, payment } from "./schema";
import { fillWorkspace } from "./test/fixtures";
import { appDb, hasDb, makeWorkspace } from "./test/helpers";

// Public links see one row through a narrow policy (migration token_links), never another workspace.
describe.skipIf(!hasDb)("public links (pay page, approve link)", () => {
  const db = hasDb ? appDb() : (null as never);
  let a = "";
  let b = "";
  let aInvoice = "";
  const aToken = `t-${randomUUID()}`;
  const aHash = `h-${randomUUID()}`;

  beforeAll(async () => {
    a = await makeWorkspace(db, "Link A");
    b = await makeWorkspace(db, "Link B");
    ({ invoiceId: aInvoice } = await fillWorkspace(db, a));
    await fillWorkspace(db, b);
    await withWorkspace(db, a, async (tx) => {
      await tx
        .update(invoice)
        .set({ token: aToken })
        .where(eq(invoice.id, aInvoice));
      await tx
        .update(payment)
        .set({ approveTokenHash: aHash })
        .where(eq(payment.invoiceId, aInvoice));
    });
  });

  it("finds the invoice's workspace from its token", async () => {
    const seen = await withLink(db, "invoice", aToken, async (tx, ws) => {
      const rows = await tx.select().from(invoice);
      return { ws, ids: rows.map((r) => r.id) };
    });
    expect(seen?.ws).toBe(a);
    expect(seen?.ids).toContain(aInvoice);
  });

  it("returns null for an unknown token", async () => {
    expect(
      await withLink(db, "invoice", "nope", () => Promise.resolve(1))
    ).toBeNull();
    expect(
      await withLink(db, "payment", "nope", () => Promise.resolve(1))
    ).toBeNull();
  });

  it("finds the payment's workspace from the approve hash", async () => {
    expect(
      await withLink(db, "payment", aHash, (_tx, ws) => Promise.resolve(ws))
    ).toBe(a);
  });

  it("shows no row of another workspace inside a link", async () => {
    const workspaces = await withLink(db, "invoice", aToken, async (tx) => {
      const inv = await tx.select().from(invoice);
      const cus = await tx.select().from(customer);
      return new Set([...inv, ...cus].map((r) => r.workspaceId));
    });
    expect([...(workspaces ?? [])]).toEqual([a]);
  });

  it("with only the token set, shows that one invoice and nothing else", async () => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.invoice_token', ${aToken}, true)`
      );
      return {
        invoices: await tx.select().from(invoice),
        customers: await tx.select().from(customer),
        payments: await tx.select().from(payment),
      };
    });
    expect(rows.invoices.map((r) => r.id)).toEqual([aInvoice]);
    expect(rows.customers).toEqual([]);
    expect(rows.payments).toEqual([]);
  });
});
