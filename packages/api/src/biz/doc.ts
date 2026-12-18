// The document block model shared by replies (PI-) and invoices (INV-) (WBS 2.3, D60: no quote editor).
// A doc is a list of blocks: scope text, lines, totals (with GST) and team comments. The same
// `renderDoc` view feeds the web page and the PDF, so the two cannot drift apart.
// Money is in integer paise. The totals and GST rules are the ones in ./invoices; nothing is repeated here.

import { inr } from "./format";
import { lineAmount, totals } from "./invoices";
import type { GstParty, LineInput } from "./invoices";

export interface DocLine {
  name: string;
  qty: number;
  ratePaise: number;
  gstRate: number | null;
  hsn: string | null;
  /** An optional line the customer may untick on the pay page (D102); unticked counts 0. */
  optional?: boolean;
  selected?: boolean;
}

export interface DocComment {
  id: string;
  author: string;
  text: string;
  at: string;
}

export type DocBlock =
  | { type: "scope"; text: string }
  | { type: "lines"; lines: DocLine[] }
  | { type: "totals"; discountPaise: number }
  | { type: "comments"; comments: DocComment[] };

export interface Doc {
  blocks: DocBlock[];
}

/** The parts as stored: invoice_line rows, invoice.scope_text, invoice.discount_paise, invoice.comments. */
export interface DocParts {
  lines: DocLine[];
  scopeText: string | null;
  discountPaise: number;
  comments: DocComment[];
}

export const SCOPE_MAX = 5000;
export const COMMENT_MAX = 1000;

/** Blocks always sit in this order: scope, lines, totals, comments. */
export function docFromParts(p: DocParts): Doc {
  const blocks: DocBlock[] = [];
  const scope = (p.scopeText ?? "").trim();
  if (scope) {
    blocks.push({ type: "scope", text: scope });
  }
  blocks.push(
    { type: "lines", lines: p.lines },
    { type: "totals", discountPaise: p.discountPaise }
  );
  if (p.comments.length) {
    blocks.push({ type: "comments", comments: p.comments });
  }
  return { blocks };
}

export function docToParts(d: Doc): DocParts {
  const out: DocParts = {
    lines: [],
    scopeText: null,
    discountPaise: 0,
    comments: [],
  };
  for (const b of d.blocks) {
    if (b.type === "scope") {
      out.scopeText = b.text;
    } else if (b.type === "lines") {
      out.lines = b.lines;
    } else if (b.type === "totals") {
      out.discountPaise = b.discountPaise;
    } else {
      out.comments = b.comments;
    }
  }
  return out;
}

/** Check and tidy a doc: one block of each kind, at least one line with a quantity, text within limits. */
export function normalizeDoc(d: Doc): Doc {
  const p = docToParts(d);
  const lines = p.lines
    .map((l) => ({ ...l, name: l.name.trim() }))
    .filter((l) => l.qty > 0 && l.name);
  if (!lines.length) {
    throw new Error("Add at least one line with a quantity.");
  }
  const scope = (p.scopeText ?? "").trim();
  if (scope.length > SCOPE_MAX) {
    throw new Error(`Scope text is at most ${SCOPE_MAX} characters.`);
  }
  return docFromParts({ ...p, lines, scopeText: scope || null });
}

/** A document can change only until a payment is approved; the number stays and the version goes up (D60). */
export const canEditDoc = (
  inv: { invNumber: string | null; cancelled: boolean },
  payments: { status: string }[]
) =>
  !inv.invNumber &&
  !inv.cancelled &&
  !payments.some((p) => p.status === "approved");

/** The Accountant is read-only plus export (D91): no saving and no comments. */
export const canWriteDoc = (role: string) => role !== "accountant";

export interface VersionSnapshot {
  version: number;
  totalPaise: number;
  lines: DocLine[];
  scopeText: string | null;
  discountPaise: number;
  savedAt: string;
  by: string;
}

/** What goes into invoice.history when a new version replaces this one. `version` and `totalPaise` are read by approveNote (D76). */
export const snapshotOf = (s: VersionSnapshot): VersionSnapshot => ({ ...s });

// ---------- the view both renderers draw ----------

export type RowKind =
  | "title"
  | "meta"
  | "head"
  | "line"
  | "text"
  | "total"
  | "grand"
  | "comment";

export interface ViewRow {
  kind: RowKind;
  cells: string[];
}

export interface DocView {
  rows: ViewRow[];
}

export interface RenderContext {
  ws: GstParty;
  customer: GstParty | null;
  header: {
    businessName: string;
    number: string | null;
    customerName: string;
    payBy: string | null;
  };
  /** Comments are for the team: the customer never sees them. */
  audience: "customer" | "owner";
}

const lineInput = (l: DocLine): LineInput => ({
  qty: l.qty,
  ratePaise: l.ratePaise,
  gstRate: l.gstRate,
  optional: l.optional,
  selected: l.selected,
});

const paragraphs = (text: string) =>
  text
    .split(/\r?\n/u)
    .map((t) => t.trim())
    .filter(Boolean);

const MONTHS = [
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
const longDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
};

export function renderDoc(doc: Doc, ctx: RenderContext): DocView {
  const p = docToParts(doc);
  const rows: ViewRow[] = [];
  const { header } = ctx;
  rows.push({ kind: "title", cells: [header.businessName] });
  if (header.number) {
    rows.push({ kind: "meta", cells: [header.number] });
  }
  rows.push({ kind: "meta", cells: [header.customerName] });
  if (header.payBy) {
    rows.push({ kind: "meta", cells: [`Pay by ${longDate(header.payBy)}`] });
  }
  for (const para of paragraphs(p.scopeText ?? "")) {
    rows.push({ kind: "text", cells: [para] });
  }
  rows.push({ kind: "head", cells: ["Item", "Qty", "Rate", "Amount"] });
  for (const l of p.lines) {
    rows.push({
      kind: "line",
      cells: [
        l.hsn ? `${l.name} (HSN / SAC ${l.hsn})` : l.name,
        String(l.qty),
        inr(l.ratePaise),
        inr(lineAmount(lineInput(l))),
      ],
    });
  }
  const t = totals(
    ctx.ws,
    ctx.customer,
    p.lines.map(lineInput),
    p.discountPaise
  );
  // The rate shows in the label when every line has one rate (as the invoice screen's totals box).
  const rates = [...new Set(p.lines.map((l) => l.gstRate ?? 0))];
  const full = rates.length === 1 ? ` ${rates[0] ?? 0}%` : "";
  const half = rates.length === 1 ? ` ${(rates[0] ?? 0) / 2}%` : "";
  rows.push({ kind: "total", cells: ["Taxable", inr(t.subtotalPaise)] });
  if (t.discountPaise) {
    rows.push({
      kind: "total",
      cells: ["Discount", `−${inr(t.discountPaise)}`],
    });
  }
  if (t.igstPaise) {
    rows.push({ kind: "total", cells: [`IGST${full}`, inr(t.igstPaise)] });
  }
  if (t.cgstPaise) {
    rows.push({ kind: "total", cells: [`CGST${half}`, inr(t.cgstPaise)] });
  }
  if (t.sgstPaise) {
    rows.push({ kind: "total", cells: [`SGST${half}`, inr(t.sgstPaise)] });
  }
  rows.push({ kind: "grand", cells: ["Total", inr(t.totalPaise)] });
  if (ctx.audience === "owner") {
    for (const c of p.comments) {
      rows.push({ kind: "comment", cells: [`${c.author}: ${c.text}`] });
    }
  }
  return { rows };
}
