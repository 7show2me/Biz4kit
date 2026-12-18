// A small, dependency-free PDF writer for a DocView: text only, Helvetica, A4, uncompressed.
// Bypass: no Inter and no rupee glyph yet (the standard fonts have none), so the rupee sign is
// written as "Rs." in the PDF. Embedding Inter (D34) is a follow-up.
import type { DocView, RowKind, ViewRow } from "./doc";

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 40;
const RIGHT = PAGE_W - MARGIN;
// Right edges of the number columns, and the left edge of the name column.
const COL = { name: MARGIN, qty: 370, rate: 450, amount: RIGHT };
const NAME_W = COL.qty - COL.name - 50;
const TOTAL_LABEL_X = 340;

/** What a cell becomes in the PDF: the standard fonts cannot draw the rupee sign or the minus sign. */
export const pdfGlyphs = (s: string) =>
  s
    .replaceAll("₹", "Rs.")
    .replaceAll("−", "-")
    .replaceAll(/[^ -~ -ÿ]/gu, "?");

const SIZE: Record<RowKind, number> = {
  title: 16,
  meta: 10,
  head: 9,
  line: 10,
  text: 10,
  total: 10,
  grand: 11,
  comment: 9,
};
const BOLD: Record<RowKind, boolean> = {
  title: true,
  meta: false,
  head: true,
  line: false,
  text: false,
  total: false,
  grand: true,
  comment: false,
};

// Helvetica advance widths, close enough to wrap and right-align.
const charW = (c: string) => {
  if (/\d/u.test(c)) {
    return 0.556;
  }
  if (c === " " || c === "," || c === "." || c === "-" || c === "(") {
    return 0.278;
  }
  return /[A-Z]/u.test(c) ? 0.667 : 0.5;
};
const widthOf = (s: string, size: number) =>
  [...s].reduce((t, c) => t + charW(c), 0) * size;

function wrap(s: string, size: number, maxW: number) {
  const out: string[] = [];
  let cur = "";
  for (const word of s.split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && widthOf(next, size) > maxW) {
      out.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  out.push(cur);
  return out;
}

const esc = (s: string) =>
  s.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");

interface Piece {
  x: number;
  text: string;
  right: boolean;
}

interface Col {
  x: number;
  right: boolean;
  w: number;
}

const colsOf = (kind: RowKind): Col[] => {
  if (kind === "line" || kind === "head") {
    return [
      { x: COL.name, right: false, w: NAME_W },
      { x: COL.qty, right: true, w: 60 },
      { x: COL.rate, right: true, w: 80 },
      { x: COL.amount, right: true, w: 100 },
    ];
  }
  if (kind === "total" || kind === "grand") {
    return [
      { x: TOTAL_LABEL_X, right: false, w: 120 },
      { x: COL.amount, right: true, w: 100 },
    ];
  }
  return [{ x: MARGIN, right: false, w: RIGHT - MARGIN }];
};

/** Where each cell of a row goes: pieces[cell] is the wrapped lines of that cell. */
function layout(row: ViewRow) {
  const size = SIZE[row.kind];
  const cols = colsOf(row.kind);
  const pieces = row.cells.map((raw, i): Piece[] => {
    const col = cols[i] ?? cols[0];
    if (!col) {
      return [];
    }
    return wrap(pdfGlyphs(raw), size, col.w).map((text) => ({
      x: col.x,
      text,
      right: col.right,
    }));
  });
  const height = Math.max(...pieces.map((p) => p.length), 1);
  return { size, pieces, height };
}

export function viewToPdf(view: DocView): Uint8Array {
  const pages: string[] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;
  const flush = () => {
    pages.push(ops.join("\n"));
    ops = [];
    y = PAGE_H - MARGIN;
  };
  for (const row of view.rows) {
    const { size, pieces, height } = layout(row);
    const lead = size * 1.4;
    if (y - height * lead < MARGIN && ops.length > 0) {
      flush();
    }
    ops.push("% row");
    for (const cell of pieces) {
      ops.push("% cell");
      for (const [n, p] of cell.entries()) {
        const x = p.right ? p.x - widthOf(p.text, size) : p.x;
        const font = BOLD[row.kind] ? "F2" : "F1";
        ops.push(
          `BT /${font} ${size} Tf ${x.toFixed(1)} ${(y - lead * (n + 1) + 3).toFixed(1)} Td (${esc(p.text)}) Tj ET`
        );
      }
    }
    y -= height * lead + (row.kind === "title" ? 6 : 2);
  }
  flush();

  // Objects: 1 catalog, 2 pages, 3 and 4 fonts, then a page and a content stream per page.
  const objs: string[] = [];
  const pageIds = pages.map((_, i) => 5 + i * 2);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objs[3] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  for (const [i, content] of pages.entries()) {
    const pid = 5 + i * 2;
    objs[pid] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pid + 1} 0 R >>`;
    objs[pid + 1] =
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  }
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n < objs.length; n += 1) {
    offsets[n] = Buffer.byteLength(out, "latin1");
    out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objs.length; n += 1) {
    out += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

const unesc = (s: string) => s.replaceAll(/\\(?<c>[\\()])/gu, "$<c>");

/** Read the text back from a PDF made by viewToPdf: rows of cells (wrapped pieces of a cell joined by a space). */
export function pdfTextRows(bytes: Uint8Array): string[][] {
  const src = Buffer.from(bytes).toString("latin1");
  const rows: string[][] = [];
  for (const line of src.split("\n")) {
    if (line === "% row") {
      rows.push([]);
    } else if (line === "% cell") {
      rows.at(-1)?.push("");
    } else {
      const m = /\((?<t>(?:\\.|[^\\)])*)\) Tj ET$/u.exec(line);
      const row = rows.at(-1);
      if (m?.groups?.t !== undefined && row) {
        const i = row.length - 1;
        const prev = row[i] ?? "";
        const piece = unesc(m.groups.t);
        row[i] = prev ? `${prev} ${piece}` : piece;
      }
    }
  }
  return rows;
}
