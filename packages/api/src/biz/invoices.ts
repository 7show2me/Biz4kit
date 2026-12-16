// Pure invoice rules, ported from the locked prototype design/app/js/biz/invoices.js (D94).
// Money is in integer paise. Status, totals, GST split and open balance are derived, never stored (D60).

export type InvoiceKind = "reply" | "advance" | "balance" | "bill";
export type PaymentState = "pending" | "approved" | "rejected";
export type InvoiceStatus =
  | "draft"
  | "paid"
  | "pending"
  | "awaiting"
  | "expired"
  | "overdue"
  | "part_paid"
  | "due";

export interface LineInput {
  qty: number;
  ratePaise: number;
  gstRate: number | null;
  optional?: boolean;
  selected?: boolean;
}

export interface GstParty {
  gstin: string | null;
  stateCode: string | null;
}

export interface PaymentLike {
  amountPaise: number;
  status: PaymentState;
}

export interface InvoiceLike {
  kind: InvoiceKind;
  sharedAt: Date | string | null;
  payBy: string | null;
  dueDate: string | null;
}

export interface Totals {
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  gstOn: boolean;
}

const sum = <T>(xs: T[], f: (x: T) => number) =>
  xs.reduce((t, x) => t + (f(x) || 0), 0);

/** A reply or advance is not money owed (D75). */
export const isReplyLike = (kind: InvoiceKind) =>
  kind === "reply" || kind === "advance";

/** Line amount; an optional line the customer left out counts 0 (D102). */
export const lineAmount = (l: LineInput) =>
  l.optional && l.selected === false
    ? 0
    : Math.round((l.qty || 0) * (l.ratePaise || 0));

/** Customer GST state: stored, else the first two digits of the GSTIN. */
export const customerState = (c: GstParty | null | undefined) =>
  c?.stateCode || (c?.gstin ? c.gstin.slice(0, 2) : null);

/**
 * GST shows only when the workspace has a GSTIN; CGST + SGST inside the state, IGST outside.
 * An unknown customer state counts as the business's own state (prototype; CA to confirm B2C rules).
 */
export function totals(
  ws: GstParty,
  c: GstParty | null | undefined,
  lines: LineInput[],
  discountPaise = 0
): Totals {
  const subtotalPaise = sum(lines, lineAmount);
  const discount = Math.min(discountPaise || 0, subtotalPaise);
  const ratio = subtotalPaise ? (subtotalPaise - discount) / subtotalPaise : 0;
  const gstOn = Boolean(ws.gstin);
  const taxPaise = gstOn
    ? Math.round(
        sum(lines, (l) => lineAmount(l) * ratio * ((l.gstRate ?? 0) / 100))
      )
    : 0;
  const cState = customerState(c);
  const inter = Boolean(
    gstOn && cState && ws.stateCode && cState !== ws.stateCode
  );
  const half = Math.floor(taxPaise / 2);
  return {
    subtotalPaise,
    discountPaise: discount,
    taxPaise,
    cgstPaise: gstOn && !inter ? half : 0,
    sgstPaise: gstOn && !inter ? taxPaise - half : 0,
    igstPaise: inter ? taxPaise : 0,
    totalPaise: subtotalPaise - discount + taxPaise,
    gstOn,
  };
}

/** Approved payments only. */
export const paidOf = (payments: PaymentLike[]) =>
  sum(
    payments.filter((p) => p.status === "approved"),
    (p) => p.amountPaise
  );

export const openOf = (totalPaise: number, payments: PaymentLike[]) =>
  Math.max(0, totalPaise - paidOf(payments));

/** Derived status, as in the prototype's statusOf. `today` is an ISO date. */
export function statusOf(
  inv: InvoiceLike,
  totalPaise: number,
  payments: PaymentLike[],
  today: string
): InvoiceStatus {
  if (!inv.sharedAt) {
    return "draft";
  }
  const paid = paidOf(payments);
  if (paid >= totalPaise && totalPaise > 0) {
    return "paid";
  }
  if (payments.some((p) => p.status === "pending")) {
    return "pending";
  }
  if (isReplyLike(inv.kind)) {
    return inv.payBy && today > inv.payBy ? "expired" : "awaiting";
  }
  if (inv.dueDate && today > inv.dueDate) {
    return "overdue";
  }
  return paid > 0 ? "part_paid" : "due";
}

/** Indian financial year code: 2627 = Apr 2026 to Mar 2027. */
export function fyCode(isoDate: string) {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const y = month >= 4 ? year : year - 1;
  return `${String(y).slice(2)}${String(y + 1).slice(2)}`;
}

/** PI-2627-0047 (prototype takeNumber). */
export const formatNumber = (prefix: string, fy: string, n: number) =>
  `${prefix}-${fy}-${String(n).padStart(4, "0")}`;

/** Today's date in India (IST), as YYYY-MM-DD. */
export const todayIst = (now = new Date()) =>
  new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export function addDays(isoDate: string, n: number) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
