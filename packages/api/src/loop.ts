// Shared data steps of the sale loop. Every function runs inside a workspace transaction (RLS set).
import { takeNumber } from "@Biz4kit/db";
import type { Transaction } from "@Biz4kit/db";
import {
  customer,
  invoice,
  invoiceLine,
  member,
  message,
  messageTemplate,
  payment,
  workspace,
} from "@Biz4kit/db/schema/index";
import { ORPCError } from "@orpc/server";
import { asc, eq, inArray } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { docFromParts, renderDoc } from "./biz/doc";
import type { DocComment, DocLine } from "./biz/doc";
import { fill, fmtLong, inr } from "./biz/format";
import {
  formatNumber,
  fyCode,
  openOf,
  paidOf,
  statusOf,
  todayIst,
  totals,
} from "./biz/invoices";
import type { InvoiceStatus, PaymentState } from "./biz/invoices";
import { approveNote, cannotApprove } from "./biz/payments";
import type { Approver } from "./biz/payments";
import { DEFAULT_TEMPLATES, T } from "./biz/templates";
import type { Template } from "./biz/templates";

export type WorkspaceRow = typeof workspace.$inferSelect;
type InvoiceRow = typeof invoice.$inferSelect;
type LineRow = typeof invoiceLine.$inferSelect;
type PaymentRow = typeof payment.$inferSelect;
type CustomerRow = typeof customer.$inferSelect;

export const fail = (text: string, code = "BAD_REQUEST") =>
  new ORPCError(code, { message: text });

export const num = (v: bigint | string | number | null | undefined) =>
  v === null || v === undefined ? null : Number(v);
export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export async function workspaceRow(tx: Transaction, id: string) {
  const [ws] = await tx.select().from(workspace).where(eq(workspace.id, id));
  if (!ws) {
    throw fail("Workspace not found.", "NOT_FOUND");
  }
  return ws;
}

/** Next gap-free PI- / INV- number: the counter row stays locked until the transaction ends (D60, D71). */
export async function nextNumber(
  tx: Transaction,
  ws: WorkspaceRow,
  series: "PI" | "INV"
) {
  const fy = fyCode(todayIst());
  const n = await takeNumber(tx, { series, fy });
  return formatNumber(ws.numbering[series]?.prefix ?? series, fy, n);
}

// ---------- invoices ----------

export interface Loaded {
  inv: InvoiceRow;
  lines: LineRow[];
  payments: PaymentRow[];
  cust: CustomerRow | null;
}

const lineInput = (l: LineRow) => ({
  qty: Number(l.qty),
  ratePaise: Number(l.ratePaise),
  gstRate: num(l.gstRate),
  optional: l.optional,
  selected: l.selected,
});
const payState = (p: PaymentRow) => ({
  amountPaise: Number(p.amountPaise),
  status: p.status as PaymentState,
});

export async function loadInvoices(
  tx: Transaction,
  where: SQL | undefined
): Promise<Loaded[]> {
  const invs = await tx.select().from(invoice).where(where);
  if (!invs.length) {
    return [];
  }
  const ids = invs.map((i) => i.id);
  // One transaction = one connection: queries run one after the other.
  const lines = await tx
    .select()
    .from(invoiceLine)
    .where(inArray(invoiceLine.invoiceId, ids))
    .orderBy(asc(invoiceLine.sort));
  const pays = await tx
    .select()
    .from(payment)
    .where(inArray(payment.invoiceId, ids));
  const custs = await tx
    .select()
    .from(customer)
    .where(
      inArray(
        customer.id,
        invs.map((i) => i.customerId)
      )
    );
  return invs.map((inv) => ({
    inv,
    lines: lines.filter((l) => l.invoiceId === inv.id),
    payments: pays.filter((p) => p.invoiceId === inv.id),
    cust: custs.find((c) => c.id === inv.customerId) ?? null,
  }));
}

export async function loadInvoice(tx: Transaction, id: string) {
  const [one] = await loadInvoices(tx, eq(invoice.id, id));
  if (!one) {
    throw fail("Invoice not found.", "NOT_FOUND");
  }
  return one;
}

/** Totals, paid, open and status of one invoice (all derived). */
export function figures(ws: WorkspaceRow, x: Loaded, today = todayIst()) {
  const t = totals(
    ws,
    x.cust,
    x.lines.map(lineInput),
    Number(x.inv.discountPaise)
  );
  const pays = x.payments.map(payState);
  const status: InvoiceStatus = statusOf(x.inv, t.totalPaise, pays, today);
  return {
    totals: {
      subtotalPaise: t.subtotalPaise,
      cgstPaise: t.cgstPaise,
      sgstPaise: t.sgstPaise,
      igstPaise: t.igstPaise,
      totalPaise: t.totalPaise,
    },
    totalPaise: t.totalPaise,
    paidPaise: paidOf(pays),
    openPaise: openOf(t.totalPaise, pays),
    pays,
    status,
  };
}

export const lineOut = (l: LineRow) => {
  const x = lineInput(l);
  return {
    name: l.name,
    qty: x.qty,
    ratePaise: x.ratePaise,
    gstRate: x.gstRate,
    hsn: l.hsn,
    amountPaise:
      x.optional && x.selected === false ? 0 : Math.round(x.qty * x.ratePaise),
  };
};

export function summary(ws: WorkspaceRow, x: Loaded) {
  const f = figures(ws, x);
  return {
    id: x.inv.id,
    piNumber: x.inv.piNumber,
    invNumber: x.inv.invNumber,
    customerName: x.cust?.name ?? "",
    totalPaise: f.totalPaise,
    paidPaise: f.paidPaise,
    status: f.status,
    createdAt: x.inv.createdAt.toISOString(),
  };
}

/** Keep the list cache (cached_total_paise, cached_status) in step. */
export async function refreshCache(
  tx: Transaction,
  ws: WorkspaceRow,
  invoiceId: string
) {
  const x = await loadInvoice(tx, invoiceId);
  const f = figures(ws, x);
  await tx
    .update(invoice)
    .set({ cachedTotalPaise: BigInt(f.totalPaise), cachedStatus: f.status })
    .where(eq(invoice.id, invoiceId));
  return { x, f };
}

// ---------- outbox ----------

export async function activeMembers(tx: Transaction) {
  return await tx
    .select()
    .from(member)
    .where(eq(member.status, "active"))
    .orderBy(asc(member.createdAt));
}

export async function templateOf(
  tx: Transaction,
  n: number
): Promise<Template> {
  const [own] = await tx
    .select()
    .from(messageTemplate)
    .where(eq(messageTemplate.number, n));
  const fallback = DEFAULT_TEMPLATES[n];
  if (own) {
    return { number: n, name: own.name, subject: own.subject, body: own.body };
  }
  if (!fallback) {
    throw new Error(`No template ${n}`);
  }
  return fallback;
}

export const payPath = (token: string | null) => `/i/${token ?? ""}`;
export const linkOf = (webUrl: string | undefined, p: string) =>
  `${(webUrl ?? "").replace(/\/$/u, "")}${p}`;

export function invoiceVars(
  ws: WorkspaceRow,
  x: Loaded,
  opts: { webUrl?: string; sender?: string; amountPaise?: number }
) {
  const no = x.inv.invNumber || x.inv.piNumber || "";
  const name = x.cust?.name ?? "";
  return {
    business: ws.name,
    customer: name,
    customer_first: name.split(" ")[0] ?? "",
    link: linkOf(opts.webUrl, payPath(x.inv.token)),
    upi: ws.upi,
    upi_id: ws.upi,
    phone: ws.phone,
    sender: (opts.sender ?? "").split(" ")[0] ?? "",
    doc_no: no,
    quote_no: no,
    invoice_no: no,
    amount: inr(opts.amountPaise ?? figures(ws, x).totalPaise),
    valid_until: fmtLong(x.inv.payBy),
    due_date: fmtLong(x.inv.dueDate),
  };
}

/** The outbox: a sent email row in `message`, logged instead of sent (no email provider yet, BIZ-94). */
export async function sendEmail(
  tx: Transaction,
  ws: WorkspaceRow,
  m: {
    to: string;
    template: Template;
    vars: Record<string, string | number | null | undefined>;
    recordId: string | null;
    byMemberId: string | null;
  }
) {
  const members = await activeMembers(tx);
  const owner = members.find((x) => x.role === "owner");
  const subject = m.template.subject
    ? fill(m.template.subject, m.vars)
    : `${m.template.name} · ${ws.name}`;
  const body = fill(m.template.body, m.vars);
  const [row] = await tx
    .insert(message)
    .values({
      channel: "email",
      status: "sent",
      fromName: ws.name,
      replyTo: owner?.email ?? null,
      to: m.to,
      subject,
      body,
      templateNumber: m.template.number,
      recordType: "invoice",
      recordId: m.recordId,
      byMemberId: m.byMemberId,
    })
    .returning();
  if (process.env.NODE_ENV !== "production") {
    console.log(`[outbox] email to ${m.to}: ${subject}\n${body}`);
  }
  return row;
}

// ---------- approval ----------

export interface Decider {
  id: string;
  name: string;
  role: Approver["role"];
}

async function lockedPayment(tx: Transaction, id: string) {
  const [p] = await tx
    .select()
    .from(payment)
    .where(eq(payment.id, id))
    .for("update");
  if (!p) {
    throw fail("Payment not found.", "NOT_FOUND");
  }
  if (p.status !== "pending") {
    throw fail("This payment is already decided.", "CONFLICT");
  }
  return p;
}

const settingsOf = (ws: WorkspaceRow) => ({
  managerApprovalsEnabled: ws.managerApprovalsEnabled,
  managerLimitPaise: num(ws.managerLimitPaise),
});

/** Approve one pending payment; INV- number when approved payments cover the total (D57, D60, D71, D74, D76). */
export async function approvePayment(
  tx: Transaction,
  ws: WorkspaceRow,
  paymentId: string,
  me: Decider,
  webUrl: string | undefined
) {
  const p = await lockedPayment(tx, paymentId);
  // Lock the invoice too, so two approvals of one invoice run one after the other.
  await tx
    .select({ id: invoice.id })
    .from(invoice)
    .where(eq(invoice.id, p.invoiceId))
    .for("update");
  const active = await activeMembers(tx);
  const why = cannotApprove(
    { amountPaise: Number(p.amountPaise), uploadedById: p.uploadedById },
    me,
    settingsOf(ws),
    active
  );
  if (why) {
    throw fail(why, "FORBIDDEN");
  }
  const before = await loadInvoice(tx, p.invoiceId);
  const f0 = figures(ws, before);
  if (Number(p.amountPaise) > f0.openPaise) {
    throw fail(
      `This is more than the open balance (${inr(f0.openPaise)}). It cannot be approved.`
    );
  }
  const history = (
    before.inv.history as { version?: number; totalPaise?: number }[]
  )
    .filter((h) => typeof h.version === "number")
    .map((h) => ({ version: h.version ?? 0, totalPaise: h.totalPaise ?? 0 }));
  const note = approveNote(
    p.version,
    before.inv.version,
    f0.totalPaise,
    history
  );
  const now = new Date();
  await tx
    .update(payment)
    .set({
      status: "approved",
      decidedById: me.id,
      decidedAt: now,
      selfApproved: p.uploadedById === me.id,
      note: note ?? p.note,
      approveTokenUsedAt: p.approveTokenHash ? now : null,
    })
    .where(eq(payment.id, p.id));
  let { x, f } = await refreshCache(tx, ws, p.invoiceId);
  let { invNumber } = x.inv;
  if (f.paidPaise >= f.totalPaise && !invNumber) {
    invNumber = await nextNumber(tx, ws, "INV");
    await tx.update(invoice).set({ invNumber }).where(eq(invoice.id, x.inv.id));
    ({ x, f } = await refreshCache(tx, ws, p.invoiceId));
    if (x.cust?.email) {
      await sendEmail(tx, ws, {
        to: x.cust.email,
        template: await templateOf(tx, T.paymentReceived),
        vars: invoiceVars(ws, x, {
          webUrl,
          sender: me.name,
          amountPaise: Number(p.amountPaise),
        }),
        recordId: x.inv.id,
        byMemberId: me.id,
      });
    }
  }
  return { invoiceStatus: f.status, invNumber };
}

/** Reject with a note; the uploader (a member) is told (message 16). */
export async function rejectPayment(
  tx: Transaction,
  ws: WorkspaceRow,
  paymentId: string,
  me: Decider,
  note: string,
  webUrl: string | undefined
) {
  const p = await lockedPayment(tx, paymentId);
  const why = cannotApprove(
    { amountPaise: Number(p.amountPaise), uploadedById: null },
    me,
    settingsOf(ws),
    await activeMembers(tx)
  );
  if (why) {
    throw fail(why, "FORBIDDEN");
  }
  if (!note.trim()) {
    throw fail("Say why, so the uploader can fix it.");
  }
  const now = new Date();
  await tx
    .update(payment)
    .set({
      status: "rejected",
      decidedById: me.id,
      decidedAt: now,
      note,
      approveTokenUsedAt: p.approveTokenHash ? now : null,
    })
    .where(eq(payment.id, p.id));
  const { x, f } = await refreshCache(tx, ws, p.invoiceId);
  if (p.uploadedById) {
    const [up] = await tx
      .select()
      .from(member)
      .where(eq(member.id, p.uploadedById));
    if (up) {
      await sendEmail(tx, ws, {
        to: up.email,
        template: await templateOf(tx, T.proofRejected),
        vars: {
          ...invoiceVars(ws, x, { webUrl, sender: me.name }),
          reject_note: note,
        },
        recordId: x.inv.id,
        byMemberId: me.id,
      });
    }
  }
  return { invoiceStatus: f.status, invNumber: x.inv.invNumber };
}

// ---------- doc editor ----------

export const docLines = (x: Loaded): DocLine[] =>
  x.lines.map((l) => ({
    name: l.name,
    qty: Number(l.qty),
    ratePaise: Number(l.ratePaise),
    gstRate: num(l.gstRate),
    hsn: l.hsn,
    optional: l.optional,
    selected: l.selected,
  }));

export const docOf = (x: Loaded) =>
  docFromParts({
    lines: docLines(x),
    scopeText: x.inv.scopeText,
    discountPaise: Number(x.inv.discountPaise),
    comments: x.inv.comments as DocComment[],
  });

/** The one view the web page and the PDF both draw (WBS 2.3). */
export const docView = (
  ws: WorkspaceRow,
  x: Loaded,
  audience: "customer" | "owner"
) =>
  renderDoc(docOf(x), {
    ws,
    customer: x.cust,
    header: {
      businessName: ws.name,
      number: x.inv.invNumber ?? x.inv.piNumber,
      customerName: x.cust?.name ?? "",
      payBy: x.inv.invNumber ? null : x.inv.payBy,
    },
    audience,
  });
