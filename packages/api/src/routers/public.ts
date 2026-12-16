// Public procedures (no sign-in): the customer pay page /i/<token> and the approve link /a/<token> (D57).
// Each finds its one row by token through a narrow policy (withLink), then works inside that workspace.
import { randomUUID } from "node:crypto";

import { withLink } from "@Biz4kit/db";
import { invoice, payment } from "@Biz4kit/db/schema/index";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { inr } from "../biz/format";
import { todayIst } from "../biz/invoices";
import {
  APPROVE_LINK_HOURS,
  approvers,
  canRecord,
  hashToken,
  linkState,
  newToken,
  payable,
} from "../biz/payments";
import { PROOF_WAITING } from "../biz/templates";
import { MAX_PROOF_BYTES, proofTypeAllowed } from "../files";
import { publicProcedure } from "../index";
import {
  activeMembers,
  approvePayment,
  fail,
  figures,
  invoiceVars,
  lineOut,
  linkOf,
  loadInvoice,
  rejectPayment,
  sendEmail,
  workspaceRow,
} from "../loop";

const token = z.string().min(10).max(200);
const notFound = () => fail("This link is not valid.", "NOT_FOUND");

async function invoiceIdOfToken(
  tx: Parameters<Parameters<typeof withLink>[3]>[0],
  t: string
) {
  const [row] = await tx
    .select({ id: invoice.id })
    .from(invoice)
    .where(eq(invoice.token, t));
  if (!row) {
    throw notFound();
  }
  return row.id;
}

export const payRouter = {
  get: publicProcedure
    .input(z.object({ token }))
    .handler(async ({ context, input }) => {
      const out = await withLink(
        context.db,
        "invoice",
        input.token,
        async (tx, wsId) => {
          const ws = await workspaceRow(tx, wsId);
          const x = await loadInvoice(
            tx,
            await invoiceIdOfToken(tx, input.token)
          );
          const f = figures(ws, x);
          return {
            business: {
              name: ws.name,
              upi: ws.upi,
              bank: ws.bank ?? null,
              brand: ws.brand,
            },
            customerName: x.cust?.name ?? "",
            piNumber: x.inv.piNumber,
            invNumber: x.inv.invNumber,
            lines: x.lines.map(lineOut),
            totals: f.totals,
            paidPaise: f.paidPaise,
            openPaise: f.openPaise,
            status: f.status,
            payBy: x.inv.payBy,
          };
        }
      );
      if (!out) {
        throw notFound();
      }
      return out;
    }),

  submitProof: publicProcedure
    .input(
      z.object({
        token,
        amountPaise: z.number().int().max(Number.MAX_SAFE_INTEGER),
        method: z.enum(["upi", "bank", "cash", "card"]),
        reference: z.string().trim().max(100).optional(),
        file: z
          .object({
            name: z.string().trim().min(1).max(200),
            type: z.string().max(100),
            dataBase64: z
              .string()
              .max(Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 8),
          })
          .optional(),
      })
    )
    .handler(async ({ context, input }) => {
      let bytes: Buffer | null = null;
      if (input.file) {
        if (!proofTypeAllowed(input.file.type)) {
          throw fail("Upload a photo or a PDF.");
        }
        bytes = Buffer.from(input.file.dataBase64, "base64");
        if (bytes.length === 0 || bytes.length > MAX_PROOF_BYTES) {
          throw fail("The file must be 5 MB or smaller.");
        }
      }
      const out = await withLink(
        context.db,
        "invoice",
        input.token,
        async (tx, wsId) => {
          const ws = await workspaceRow(tx, wsId);
          const invoiceId = await invoiceIdOfToken(tx, input.token);
          // One payment at a time per invoice: the open balance check below must see the others.
          await tx
            .select({ id: invoice.id })
            .from(invoice)
            .where(eq(invoice.id, invoiceId))
            .for("update");
          const x = await loadInvoice(tx, invoiceId);
          const f = figures(ws, x);
          const can = payable(x.inv, f.totalPaise, f.pays, todayIst());
          if (!can.ok) {
            throw fail(can.reason);
          }
          const why = canRecord(
            {
              amountPaise: input.amountPaise,
              method: input.method,
              hasProof: Boolean(bytes),
            },
            f.totalPaise,
            f.pays
          );
          if (why) {
            throw fail(why);
          }
          const paymentId = randomUUID();
          const proofKey = `proofs/${wsId}/${paymentId}`;
          if (bytes && input.file) {
            await context.files.put(proofKey, bytes, input.file.type);
          }
          const approveToken = newToken();
          const now = new Date();
          await tx.insert(payment).values({
            id: paymentId,
            invoiceId,
            amountPaise: BigInt(input.amountPaise),
            method: input.method,
            reference: input.reference || null,
            proof: input.file ? { key: proofKey, name: input.file.name } : null,
            byCustomer: true,
            uploadedAt: now,
            status: "pending",
            version: x.inv.version,
            approveTokenHash: hashToken(approveToken),
            approveTokenExpiresAt: new Date(
              now.getTime() + APPROVE_LINK_HOURS * 3_600_000
            ),
          });
          await tx
            .update(invoice)
            .set({ cachedStatus: "pending" })
            .where(eq(invoice.id, invoiceId));
          // The approvers' "proof waiting" email with the approve-from-email link (D57).
          const to = approvers(await activeMembers(tx), input.amountPaise, {
            managerApprovalsEnabled: ws.managerApprovalsEnabled,
            managerLimitPaise:
              ws.managerLimitPaise === null
                ? null
                : Number(ws.managerLimitPaise),
          });
          if (to.length) {
            const vars = invoiceVars(ws, x, {
              webUrl: context.webUrl,
              amountPaise: input.amountPaise,
            });
            await sendEmail(tx, ws, {
              to: to.map((m) => m.email).join(", "),
              template: PROOF_WAITING,
              vars: {
                ...vars,
                amount: inr(input.amountPaise),
                approver_first: to[0]?.name.split(" ")[0] || "there",
                by: x.cust?.name || "The customer",
                customer: x.cust?.name || "a customer",
                approve_link: linkOf(context.webUrl, `/a/${approveToken}`),
              },
              recordId: invoiceId,
              byMemberId: null,
            });
          }
          return { paymentId, status: "pending" as const };
        }
      );
      if (!out) {
        throw notFound();
      }
      return out;
    }),
};

// ---------- approve-from-email (D57: 48 h, single use, only the hash stored) ----------

async function paymentOfHash(
  tx: Parameters<Parameters<typeof withLink>[3]>[0],
  hash: string,
  lock: boolean
) {
  const q = tx.select().from(payment).where(eq(payment.approveTokenHash, hash));
  const [p] = lock ? await q.for("update") : await q;
  if (!p) {
    throw notFound();
  }
  return p;
}

export const approveRouter = {
  get: publicProcedure
    .input(z.object({ token }))
    .handler(async ({ context, input }) => {
      const hash = hashToken(input.token);
      const out = await withLink(
        context.db,
        "payment",
        hash,
        async (tx, wsId) => {
          const ws = await workspaceRow(tx, wsId);
          const p = await paymentOfHash(tx, hash, false);
          const x = await loadInvoice(tx, p.invoiceId);
          const state = linkState(p, new Date());
          return {
            businessName: ws.name,
            piNumber: x.inv.piNumber,
            customerName: x.cust?.name ?? "",
            amountPaise: Number(p.amountPaise),
            method: p.method,
            reference: p.reference,
            expired: state === "expired",
            used: state === "used",
          };
        }
      );
      if (!out) {
        throw notFound();
      }
      return out;
    }),

  decide: publicProcedure
    .input(
      z.object({
        token,
        decision: z.enum(["approve", "reject"]),
        // Rejecting needs a reason, as on the Approvals screen (prototype payments.reject).
        note: z.string().max(1000).optional(),
      })
    )
    .handler(async ({ context, input }) => {
      const hash = hashToken(input.token);
      const out = await withLink(
        context.db,
        "payment",
        hash,
        async (tx, wsId) => {
          const ws = await workspaceRow(tx, wsId);
          const p = await paymentOfHash(tx, hash, true);
          const state = linkState(p, new Date());
          if (state === "used") {
            throw fail(
              "This link was already used: the payment is decided.",
              "CONFLICT"
            );
          }
          if (state === "expired") {
            throw fail(
              "This link has expired. The payment still waits in Approvals.",
              "GONE"
            );
          }
          // The email went to the approvers; the link acts as the first one who may decide.
          const members = await activeMembers(tx);
          const me = approvers(members, Number(p.amountPaise), {
            managerApprovalsEnabled: ws.managerApprovalsEnabled,
            managerLimitPaise:
              ws.managerLimitPaise === null
                ? null
                : Number(ws.managerLimitPaise),
          }).find((m) => m.role === "owner");
          if (!me) {
            throw fail("No Owner can approve this payment.", "FORBIDDEN");
          }
          const decider = { id: me.id, name: me.name, role: me.role };
          return input.decision === "approve"
            ? await approvePayment(tx, ws, p.id, decider, context.webUrl)
            : await rejectPayment(
                tx,
                ws,
                p.id,
                decider,
                input.note ?? "",
                context.webUrl
              );
        }
      );
      if (!out) {
        throw notFound();
      }
      return out;
    }),
};
