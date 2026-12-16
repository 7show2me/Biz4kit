// Pure payment and approval rules, ported from design/app/js/biz/payments.js and notify.js (D57, D74, D76).
import { createHash, randomBytes } from "node:crypto";

import { inr } from "./format";
import { openOf, statusOf } from "./invoices";
import type { InvoiceLike, PaymentLike } from "./invoices";

export type Method = "upi" | "bank" | "cash" | "card";
export type Role = "owner" | "manager" | "staff" | "accountant";

export const METHODS: Record<Method, string> = {
  upi: "UPI",
  bank: "Bank transfer",
  cash: "Cash",
  card: "Card",
};
const ROLES: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
  accountant: "Accountant",
};

/** The approve-from-email link lasts 48 h from the upload and works once (D57). */
export const APPROVE_LINK_HOURS = 48;

/** Can this invoice take a payment? */
export function payable(
  inv: InvoiceLike & { cancelled: boolean },
  totalPaise: number,
  payments: PaymentLike[],
  today: string
): { ok: boolean; reason: string } {
  if (inv.cancelled) {
    return { ok: false, reason: "This invoice was cancelled." };
  }
  if (!inv.sharedAt) {
    return { ok: false, reason: "This invoice has not been shared yet." };
  }
  const st = statusOf(inv, totalPaise, payments, today);
  if (st === "paid") {
    return { ok: false, reason: "This invoice is already paid." };
  }
  if (st === "expired") {
    return {
      ok: false,
      reason: `This request is no longer valid: it expired on ${inv.payBy}.`,
    };
  }
  return { ok: true, reason: "" };
}

/** Why a new payment cannot be recorded, or "" (overpayment refused, proof for UPI / bank). */
export function canRecord(
  p: { amountPaise: number; method: Method; hasProof: boolean },
  totalPaise: number,
  payments: PaymentLike[]
): string {
  if (!(Number.isInteger(p.amountPaise) && p.amountPaise > 0)) {
    return "Enter the amount received.";
  }
  const pendingSum = payments
    .filter((x) => x.status === "pending")
    .reduce((t, x) => t + x.amountPaise, 0);
  const room = openOf(totalPaise, payments) - pendingSum;
  if (p.amountPaise > room) {
    return `That is more than is still open (${inr(Math.max(0, room))}). Overpayments are not accepted.`;
  }
  if ((p.method === "upi" || p.method === "bank") && !p.hasProof) {
    return `Attach the ${METHODS[p.method]} screenshot or receipt as proof.`;
  }
  return "";
}

export interface Approver {
  id: string;
  role: Role;
}
export interface ApprovalSettings {
  managerApprovalsEnabled: boolean;
  managerLimitPaise: number | null;
}

/** Active members who could approve this amount. */
export const approvers = <M extends Approver>(
  members: M[],
  amountPaise: number,
  s: ApprovalSettings
) =>
  members.filter(
    (m) =>
      m.role === "owner" ||
      (m.role === "manager" &&
        s.managerApprovalsEnabled &&
        s.managerLimitPaise !== null &&
        amountPaise < s.managerLimitPaise)
  );

/** Why this member may not approve, or "". `active` = the workspace's active members. */
export function cannotApprove(
  pay: { amountPaise: number; uploadedById: string | null },
  me: Approver,
  s: ApprovalSettings,
  active: Approver[]
): string {
  if (me.role === "manager") {
    if (!s.managerApprovalsEnabled) {
      return "Payment approvals by Managers are off. The Owner approves.";
    }
    if (
      !(s.managerLimitPaise !== null && pay.amountPaise < s.managerLimitPaise)
    ) {
      return `Managers approve payments below ${inr(s.managerLimitPaise ?? 0)}. The Owner approves this one.`;
    }
  } else if (me.role !== "owner") {
    return `${ROLES[me.role]} cannot approve payments.`;
  }
  if (
    pay.uploadedById &&
    pay.uploadedById === me.id &&
    approvers(active, pay.amountPaise, s).some((m) => m.id !== me.id)
  ) {
    return "You uploaded this proof. Someone else must approve it.";
  }
  return "";
}

/** D76: a payment made against an older version is applied to the latest, with a note of the difference. */
export function approveNote(
  payVersion: number,
  invoiceVersion: number,
  totalPaise: number,
  history: { version: number; totalPaise: number }[]
): string | null {
  if (payVersion >= invoiceVersion) {
    return null;
  }
  const old = history.find((h) => h.version === payVersion);
  const diff = totalPaise - (old?.totalPaise ?? totalPaise);
  return `Paid against version ${payVersion}; applied to version ${invoiceVersion}${diff ? ` (difference ${inr(diff)})` : ""}.`;
}

/** A random URL-safe token (pay page, approve link). */
export const newToken = () => randomBytes(24).toString("base64url");

/** Only this hash of the approve token is stored (D57). */
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function linkState(
  p: {
    status: string;
    approveTokenUsedAt: Date | null;
    approveTokenExpiresAt: Date | null;
  },
  now: Date
): "ok" | "used" | "expired" {
  if (p.status !== "pending" || p.approveTokenUsedAt) {
    return "used";
  }
  if (!p.approveTokenExpiresAt || now > p.approveTokenExpiresAt) {
    return "expired";
  }
  return "ok";
}
