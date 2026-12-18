// Owner procedures of the sale loop (contract: _briefs/contract.md). All take `slug`.
import { randomUUID } from "node:crypto";

import { withUser, withWorkspace } from "@Biz4kit/db";
import {
  catalogItem,
  customer,
  invoice,
  invoiceLine,
  member,
  message,
  payment,
  workspace,
} from "@Biz4kit/db/schema/index";
import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import {
  COMMENT_MAX,
  SCOPE_MAX,
  canEditDoc,
  canWriteDoc,
  normalizeDoc,
  snapshotOf,
} from "../biz/doc";
import type { DocLine, VersionSnapshot } from "../biz/doc";
import { viewToPdf } from "../biz/doc-pdf";
import { addDays, customerState, todayIst } from "../biz/invoices";
import { newToken } from "../biz/payments";
import { protectedProcedure, workspaceProcedure } from "../index";
import {
  approvePayment,
  fail,
  docLines,
  docView,
  figures,
  iso,
  lineOut,
  loadInvoice,
  loadInvoices,
  nextNumber,
  num,
  payPath,
  refreshCache,
  rejectPayment,
  sendEmail,
  summary,
  templateOf,
  invoiceVars,
  workspaceRow,
} from "../loop";

const slug = z.string().min(1);
const id = z.uuid();
const paise = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const gstRate = z.number().min(0).max(100).nullable();
const text = z.string().trim().max(500);
const optText = text.nullable().optional();

// ---------- workspace ----------

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "")
    .slice(0, 30) || "demo";

export const workspaceRouter = {
  mine: protectedProcedure.handler(({ context }) => {
    const userId = context.session.user.id;
    return withUser(context.db, userId, (tx) =>
      tx
        .select({
          id: workspace.id,
          slug: workspace.slug,
          name: workspace.name,
          role: member.role,
        })
        .from(member)
        .innerJoin(workspace, eq(member.workspaceId, workspace.id))
        .where(and(eq(member.userId, userId), eq(member.status, "active")))
        .orderBy(asc(workspace.name))
    );
  }),
  // Dev helper until onboarding (WBS 1.4): a workspace with the signed-in user as active Owner.
  createDemo: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      if (process.env.NODE_ENV === "production") {
        throw new ORPCError("FORBIDDEN", { message: "Not available." });
      }
      const wsId = randomUUID();
      const wsSlug = `${slugify(input.name)}-${wsId.slice(0, 6)}`;
      const { user } = context.session;
      await withWorkspace(context.db, wsId, async (tx) => {
        await tx
          .insert(workspace)
          .values({ id: wsId, name: input.name, slug: wsSlug });
        await tx.insert(member).values({
          userId: user.id,
          name: user.name || user.email,
          email: user.email,
          role: "owner",
          status: "active",
        });
      });
      return { slug: wsSlug };
    }),
};

// ---------- catalog ----------

const itemOut = (r: typeof catalogItem.$inferSelect) => ({
  id: r.id,
  name: r.name,
  pricePaise: Number(r.pricePaise),
  gstRate: num(r.gstRate),
  hsn: r.hsn,
  unit: r.unit,
  category: r.category,
  description: r.description,
  showPrice: r.showPrice,
  active: r.active,
});

export const catalogRouter = {
  list: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const rows = await tx
        .select()
        .from(catalogItem)
        .orderBy(asc(catalogItem.sort), asc(catalogItem.name));
      return rows.map(itemOut);
    })
  ),
  save: workspaceProcedure
    .input(
      z.object({
        slug,
        id: id.optional(),
        name: text.min(1),
        pricePaise: paise,
        gstRate,
        hsn: optText,
        unit: optText,
        category: optText,
        description: z.string().max(5000).nullable().optional(),
        showPrice: z.boolean(),
      })
    )
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const values = {
          name: input.name,
          pricePaise: BigInt(input.pricePaise),
          gstRate: input.gstRate === null ? null : String(input.gstRate),
          hsn: input.hsn ?? null,
          unit: input.unit ?? null,
          category: input.category ?? null,
          description: input.description ?? null,
          showPrice: input.showPrice,
        };
        const [row] = input.id
          ? await tx
              .update(catalogItem)
              .set(values)
              .where(eq(catalogItem.id, input.id))
              .returning()
          : await tx.insert(catalogItem).values(values).returning();
        if (!row) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        return itemOut(row);
      })
    ),
};

// ---------- customers ----------

const customerOut = (r: typeof customer.$inferSelect) => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  email: r.email,
  gstin: r.gstin,
  stateCode: r.stateCode,
});
const phone = z
  .string()
  .transform((v) => v.replaceAll(/[\s()-]/gu, ""))
  .pipe(z.string().regex(/^\+[1-9][0-9]{6,14}$/u, "Phone as +91…"));
const emptyToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

export const customersRouter = {
  list: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const rows = await tx.select().from(customer).orderBy(asc(customer.name));
      return rows.map(customerOut);
    })
  ),
  save: workspaceProcedure
    .input(
      z.object({
        slug,
        id: id.optional(),
        name: text.min(1),
        phone: z.preprocess(emptyToNull, phone.nullable().optional()),
        email: z.preprocess(emptyToNull, z.email().nullable().optional()),
        gstin: z.preprocess(
          emptyToNull,
          z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[0-9]{2}[0-9A-Z]{13}$/u, "GSTIN is 15 characters")
            .nullable()
            .optional()
        ),
        stateCode: z.preprocess(
          emptyToNull,
          z
            .string()
            .regex(/^[0-9]{2}$/u)
            .nullable()
            .optional()
        ),
      })
    )
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const values = {
          name: input.name,
          phone: input.phone ?? null,
          email: input.email ?? null,
          gstin: input.gstin ?? null,
          // Place of supply: from the GSTIN when there is one.
          stateCode: input.stateCode ?? input.gstin?.slice(0, 2) ?? null,
        };
        const [row] = input.id
          ? await tx
              .update(customer)
              .set(values)
              .where(eq(customer.id, input.id))
              .returning()
          : await tx.insert(customer).values(values).returning();
        if (!row) {
          throw fail("Customer not found.", "NOT_FOUND");
        }
        return customerOut(row);
      })
    ),
};

// ---------- replies ----------

export const repliesRouter = {
  // Create and share a reply (proforma): PI- number, pay link, email to the customer (D60, message 4).
  create: workspaceProcedure
    .input(
      z.object({
        slug,
        customerId: id,
        lines: z
          .array(
            z.object({
              itemId: id.nullable(),
              name: text.min(1),
              qty: z.number().positive().max(1e9),
              ratePaise: paise,
              gstRate,
              hsn: z.string().trim().max(20).nullable(),
            })
          )
          .min(1, "Add at least one line with a quantity.")
          .max(200),
        payBy: z.iso.date().optional(),
      })
    )
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const [cust] = await tx
          .select()
          .from(customer)
          .where(eq(customer.id, input.customerId));
        if (!cust) {
          throw fail("Pick a customer first.");
        }
        // Pay-by: given, else the workspace's reply validity; no invented default.
        const payBy =
          input.payBy ??
          (ws.replyValidDays ? addDays(todayIst(), ws.replyValidDays) : null);
        const piNumber = await nextNumber(tx, ws, "PI");
        const token = newToken();
        const [row] = await tx
          .insert(invoice)
          .values({
            kind: "reply",
            customerId: cust.id,
            piNumber,
            token,
            payBy,
            sharedAt: new Date(),
          })
          .returning();
        if (!row) {
          throw new Error("invoice insert returned nothing");
        }
        await tx.insert(invoiceLine).values(
          input.lines.map((l, sort) => ({
            invoiceId: row.id,
            itemId: l.itemId,
            name: l.name,
            qty: String(l.qty),
            ratePaise: BigInt(l.ratePaise),
            gstRate: l.gstRate === null ? null : String(l.gstRate),
            hsn: l.hsn,
            sort,
          }))
        );
        const { x } = await refreshCache(tx, ws, row.id);
        if (cust.email) {
          await sendEmail(tx, ws, {
            to: cust.email,
            template: await templateOf(tx, 4),
            vars: invoiceVars(ws, x, {
              webUrl: context.webUrl,
              sender: context.ws.memberName,
            }),
            recordId: row.id,
            byMemberId: context.ws.memberId,
          });
        }
        return { id: row.id, piNumber, token };
      })
    ),
};

// ---------- invoices ----------

export const invoicesRouter = {
  list: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const ws = await workspaceRow(tx, context.ws.id);
      const all = await loadInvoices(tx, eq(invoice.cancelled, false));
      return all
        .toSorted(
          (a, b) => b.inv.createdAt.getTime() - a.inv.createdAt.getTime()
        )
        .map((x) => summary(ws, x));
    })
  ),
  get: workspaceProcedure
    .input(z.object({ slug, id }))
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const x = await loadInvoice(tx, input.id);
        const f = figures(ws, x);
        return {
          ...summary(ws, x),
          payBy: x.inv.payBy,
          lines: x.lines.map(lineOut),
          itemIds: x.lines.map((l) => l.itemId),
          totals: f.totals,
          version: x.inv.version,
          scopeText: x.inv.scopeText,
          discountPaise: Number(x.inv.discountPaise),
          comments: x.inv.comments,
          editable: canEditDoc(x.inv, x.payments),
          versions: (x.inv.history as Partial<VersionSnapshot>[])
            .filter((h) => typeof h.version === "number" && h.lines)
            .map((h) => ({
              version: h.version ?? 0,
              totalPaise: h.totalPaise ?? 0,
              lines: h.lines ?? [],
              scopeText: h.scopeText ?? null,
              discountPaise: h.discountPaise ?? 0,
              savedAt: h.savedAt ?? "",
              by: h.by ?? "",
            }))
            .toSorted((a, b) => b.version - a.version),
          view: docView(ws, x, "owner"),
          // What the live preview in the editor needs to render the same view (no customer GSTIN is sent).
          gst: {
            ws: { gstin: ws.gstin, stateCode: ws.stateCode },
            customer: { gstin: null, stateCode: customerState(x.cust) },
          },
          header: {
            businessName: ws.name,
            number: x.inv.invNumber ?? x.inv.piNumber,
            customerName: x.cust?.name ?? "",
            payBy: x.inv.invNumber ? null : x.inv.payBy,
          },
          payments: x.payments
            .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map((p) => ({
              id: p.id,
              amountPaise: Number(p.amountPaise),
              method: p.method,
              reference: p.reference,
              status: p.status,
              uploadedAt: iso(p.uploadedAt),
              decidedAt: iso(p.decidedAt),
              byCustomer: p.byCustomer,
            })),
          payPath: payPath(x.inv.token),
        };
      })
    ),
};

const docLineInput = z.object({
  itemId: id.nullable().optional(),
  name: text.min(1),
  // invoice_line.qty is numeric(12, 3): at most 9 whole digits and 3 decimals, and above 0.
  qty: z
    .number()
    .min(0.001)
    .max(999_999_999.999)
    .refine((q) => Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6, {
      message: "Quantity has at most 3 decimals.",
    }),
  ratePaise: paise,
  gstRate,
  hsn: z.string().trim().max(20).nullable(),
});

const readOnly = () =>
  fail(
    "The Accountant role is read-only. It cannot edit documents.",
    "FORBIDDEN"
  );

export const docRouter = {
  // Save the edited blocks as a new version under the same number (D60). The replaced version goes to history.
  save: workspaceProcedure
    .input(
      z.object({
        slug,
        id,
        // The version the editor started from: a save over a newer version is refused, not lost.
        version: z.number().int().positive(),
        lines: z.array(docLineInput).min(1, "Add at least one line.").max(200),
        scopeText: z.string().max(SCOPE_MAX).nullable(),
        discountPaise: paise,
      })
    )
    .handler(({ context, input }) => {
      if (!canWriteDoc(context.ws.role)) {
        throw readOnly();
      }
      return context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const [locked] = await tx
          .select({ id: invoice.id })
          .from(invoice)
          .where(eq(invoice.id, input.id))
          .for("update");
        if (!locked) {
          throw fail("Invoice not found.", "NOT_FOUND");
        }
        const before = await loadInvoice(tx, input.id);
        if (!canEditDoc(before.inv, before.payments)) {
          throw fail(
            "This document is paid or closed. It cannot be edited.",
            "CONFLICT"
          );
        }
        if (before.inv.version !== input.version) {
          throw fail(
            `Someone saved version ${before.inv.version} after you opened this document. Open it again to see the changes.`,
            "CONFLICT"
          );
        }
        // Optional lines carry the customer's tick (D102); this editor does not keep it yet.
        if (before.lines.some((l) => l.optional)) {
          throw fail(
            "Documents with optional lines cannot be edited here yet.",
            "CONFLICT"
          );
        }
        if (before.lines.some((l) => l.serial)) {
          throw fail(
            "Lines with serial numbers cannot be edited here yet.",
            "CONFLICT"
          );
        }
        const kept = input.lines.filter((l) => l.qty > 0 && l.name.trim());
        let lines: DocLine[] = [];
        try {
          const d = normalizeDoc({
            blocks: [
              { type: "scope", text: input.scopeText ?? "" },
              { type: "lines", lines: kept },
              { type: "totals", discountPaise: input.discountPaise },
            ],
          });
          lines = d.blocks.flatMap((b) => (b.type === "lines" ? b.lines : []));
        } catch (error) {
          throw fail(
            error instanceof Error ? error.message : "Check the document."
          );
        }
        const f0 = figures(ws, before);
        const snapshot = snapshotOf({
          version: before.inv.version,
          totalPaise: f0.totalPaise,
          lines: docLines(before),
          scopeText: before.inv.scopeText,
          discountPaise: Number(before.inv.discountPaise),
          savedAt: new Date().toISOString(),
          by: context.ws.memberName,
        });
        await tx.delete(invoiceLine).where(eq(invoiceLine.invoiceId, input.id));
        await tx.insert(invoiceLine).values(
          lines.map((l, sort) => ({
            invoiceId: input.id,
            itemId: kept[sort]?.itemId ?? null,
            name: l.name,
            qty: String(l.qty),
            ratePaise: BigInt(l.ratePaise),
            gstRate: l.gstRate === null ? null : String(l.gstRate),
            hsn: l.hsn,
            sort,
          }))
        );
        await tx
          .update(invoice)
          .set({
            version: before.inv.version + 1,
            history: [...(before.inv.history as unknown[]), snapshot],
            scopeText: input.scopeText?.trim() || null,
            discountPaise: BigInt(input.discountPaise),
          })
          .where(eq(invoice.id, input.id));
        const { f } = await refreshCache(tx, ws, input.id);
        return { version: before.inv.version + 1, totalPaise: f.totalPaise };
      });
    }),
  // A team comment, stamped with the signed-in member. Never shown to the customer.
  comment: workspaceProcedure
    .input(
      z.object({ slug, id, text: z.string().trim().min(1).max(COMMENT_MAX) })
    )
    .handler(({ context, input }) => {
      if (!canWriteDoc(context.ws.role)) {
        throw readOnly();
      }
      return context.ws.run(async (tx) => {
        const [row] = await tx
          .select()
          .from(invoice)
          .where(eq(invoice.id, input.id))
          .for("update");
        if (!row) {
          throw fail("Invoice not found.", "NOT_FOUND");
        }
        const comment = {
          id: randomUUID(),
          author: context.ws.memberName,
          text: input.text,
          at: new Date().toISOString(),
        };
        await tx
          .update(invoice)
          .set({ comments: [...row.comments, comment] })
          .where(eq(invoice.id, input.id));
        return comment;
      });
    }),
  // The PDF of the document the customer sees: the same view as the web page, without team comments.
  pdf: workspaceProcedure
    .input(z.object({ slug, id }))
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const x = await loadInvoice(tx, input.id);
        const bytes = viewToPdf(docView(ws, x, "customer"));
        return {
          name: `${x.inv.invNumber ?? x.inv.piNumber ?? "document"}.pdf`,
          type: "application/pdf",
          dataBase64: Buffer.from(bytes).toString("base64"),
        };
      })
    ),
};

// ---------- payments ----------

const decider = (ws: {
  memberId: string;
  memberName: string;
  role: "owner" | "manager" | "staff" | "accountant";
}) => ({ id: ws.memberId, name: ws.memberName, role: ws.role });

export const paymentsRouter = {
  pending: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const rows = await tx
        .select({ p: payment, inv: invoice, customerName: customer.name })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .innerJoin(customer, eq(invoice.customerId, customer.id))
        .where(eq(payment.status, "pending"))
        .orderBy(desc(payment.uploadedAt));
      return rows.map(({ p, inv, customerName }) => ({
        id: p.id,
        invoiceId: inv.id,
        piNumber: inv.piNumber,
        customerName,
        amountPaise: Number(p.amountPaise),
        method: p.method,
        reference: p.reference,
        hasProof: Boolean(p.proof),
        uploadedAt: iso(p.uploadedAt),
      }));
    })
  ),
  proof: workspaceProcedure
    .input(z.object({ slug, id }))
    .handler(async ({ context, input }) => {
      const [p] = await context.ws.run((tx) =>
        tx.select().from(payment).where(eq(payment.id, input.id))
      );
      if (!p?.proof) {
        throw fail("No proof file.", "NOT_FOUND");
      }
      const file = await context.files.get(p.proof.key);
      if (!file) {
        throw fail("The proof file is missing.", "NOT_FOUND");
      }
      return {
        name: p.proof.name,
        type: file.type,
        dataBase64: Buffer.from(file.bytes).toString("base64"),
      };
    }),
  approve: workspaceProcedure
    .input(z.object({ slug, id }))
    .handler(({ context, input }) =>
      context.ws.run(async (tx) =>
        approvePayment(
          tx,
          await workspaceRow(tx, context.ws.id),
          input.id,
          decider(context.ws),
          context.webUrl
        )
      )
    ),
  reject: workspaceProcedure
    .input(z.object({ slug, id, note: z.string().max(1000) }))
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        await rejectPayment(
          tx,
          await workspaceRow(tx, context.ws.id),
          input.id,
          decider(context.ws),
          input.note,
          context.webUrl
        );
        return { ok: true as const };
      })
    ),
};

// ---------- outbox ----------

export const outboxRouter = {
  list: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const rows = await tx
        .select()
        .from(message)
        .orderBy(desc(message.sentAt))
        .limit(200);
      return rows.map((m) => ({
        id: m.id,
        to: m.to,
        subject: m.subject,
        body: m.body,
        createdAt: m.sentAt.toISOString(),
      }));
    })
  ),
};
