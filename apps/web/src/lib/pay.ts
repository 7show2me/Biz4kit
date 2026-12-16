// Pure helpers for the customer pay page (screen p-pay) and approve-from-email (approve-link).

import type { CSSProperties } from "react";

import type { BusinessBrand, Line } from "./pay-api";
import { FAMILIES } from "./status";
import type { Family } from "./status";

// Payment methods and their words, as design/app/js/biz/payments.js METHODS.
export const METHODS = {
  upi: "UPI",
  bank: "Bank transfer",
  cash: "Cash",
  card: "Card",
} as const;

export const methodLabel = (m: string): string =>
  (METHODS as Record<string, string>)[m] ?? "Payment";

// Paise to rupees with 2 decimals, the form a UPI app reads ("1234.50").
export const rupees = (paise: number): string => (paise / 100).toFixed(2);

// "₹1,234" or "₹1,234.50": Indian grouping, paise shown only when not zero.
export function inr(paise: number): string {
  const abs = Math.abs(paise);
  const whole = abs % 100 === 0;
  const text = (abs / 100).toLocaleString("en-IN", {
    maximumFractionDigits: whole ? 0 : 2,
    minimumFractionDigits: whole ? 0 : 2,
  });
  return `${paise < 0 ? "−" : ""}₹${text}`;
}

// UPI deep link (NPCI linking spec): payee address, payee name, amount, currency, note.
export function upiLink({
  upi,
  name,
  amountPaise,
  note,
}: {
  amountPaise: number;
  name: string;
  note: string;
  upi: string;
}): string {
  const q = [
    `pa=${encodeURIComponent(upi)}`,
    `pn=${encodeURIComponent(name)}`,
    `am=${rupees(amountPaise)}`,
    "cu=INR",
    `tn=${encodeURIComponent(note)}`,
  ];
  return `upi://pay?${q.join("&")}`;
}

// Proof files: a screenshot or PDF from a UPI or bank app, at most 5 MB.
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export function checkProofFile(file: {
  size: number;
  type: string;
}): string | null {
  if (file.type !== "application/pdf" && !file.type.startsWith("image/")) {
    return "Choose an image or a PDF.";
  }
  if (file.size > MAX_PROOF_BYTES) {
    return "The file is larger than 5 MB.";
  }
  return null;
}

export async function readBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  const chunk = 0x80_00;
  for (let i = 0; i < bytes.length; i += chunk) {
    text += String.fromCodePoint(...bytes.subarray(i, i + chunk));
  }
  return btoa(text);
}

// "Mon 5 Jan", as design/app/js/core/util.js fmtDate.
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) {
    return "";
  }
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAY[date.getDay()]} ${date.getDate()} ${MON[date.getMonth()]}`;
}

export const firstName = (n: string): string => n.trim().split(" ")[0] ?? "";

// "CGST 9%" when every line has one rate, else just "CGST" (docBlock in portal.js).
export function taxLabels(lines: Line[]) {
  const rates = [...new Set(lines.map((l) => l.gstRate ?? 0))];
  const one = rates.length === 1 ? rates[0] : null;
  return {
    half: one === null ? "" : ` ${one / 2}%`,
    whole: one === null ? "" : ` ${one}%`,
  };
}

// The status family a status key belongs to: a reply (PI only) or an invoice.
export function invoiceFamily(status: string): Family | null {
  if ((FAMILIES.Reply as readonly string[]).includes(status)) {
    return "Reply";
  }
  if ((FAMILIES.Invoice as readonly string[]).includes(status)) {
    return "Invoice";
  }
  return null;
}

// Customer pages use the business's own colours (D34), set on the page root.
export function bizTheme(brand: BusinessBrand | null): CSSProperties {
  const primary = brand?.primary || "var(--customer-text)";
  const vars: Record<string, string> = {
    "--biz": primary,
    "--biz-accent": brand?.accent || primary,
    "--biz-foreground": brand?.primary ? "#ffffff" : "var(--customer-page)",
    "--biz-soft": `color-mix(in oklch, ${primary} 8%, white)`,
  };
  return vars as CSSProperties;
}
