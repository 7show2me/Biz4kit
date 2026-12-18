// Catalog rules (WBS 2.1), ported from the locked prototype design/app/js/biz/catalog.js (D94):
// CSV reading and header mapping, import checks, MOQ and drag order. Pure: no database.

/** Up to four photos per item (prototype MAX_ITEM_PHOTOS). */
export const MAX_ITEM_PHOTOS = 4;

/** The smallest quantity a customer may ask for (1 when no MOQ is set, D87). */
export const minQty = (moq: number | null | undefined) =>
  moq && moq > 1 ? moq : 1;

/** `ids` with `id` moved to position `to` (0-based): the order after a drag. */
export function moveIds(ids: string[], id: string, to: number) {
  const rest = ids.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, id);
  return rest;
}

export interface CsvRow {
  /** 1-based line of the file where the row starts. */
  line: number;
  cells: string[];
}

/** Rows of a CSV text. Quotes may hold commas, doubled quotes and line breaks. Blank lines are skipped. */
export function parseCsv(text: string): CsvRow[] {
  const src = String(text).replace(/^\uFEFF/u, "");
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cur = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRow = () => {
    cells.push(cur.trim());
    if (cells.some((c) => c !== "")) {
      rows.push({ line: startLine, cells });
    }
    cells = [];
    cur = "";
  };
  for (let i = 0; i < src.length; i += 1) {
    const ch = src.charAt(i);
    if (quoted) {
      if (ch === '"' && src.charAt(i + 1) === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        if (ch === "\n") {
          line += 1;
        }
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      cells.push(cur.trim());
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src.charAt(i + 1) === "\n") {
        i += 1;
      }
      endRow();
      line += 1;
      startLine = line;
    } else {
      cur += ch;
    }
  }
  endRow();
  return rows;
}

export const IMPORT_FIELDS = [
  "name",
  "price",
  "category",
  "unit",
  "description",
  "hsn",
  "gstRate",
  "moq",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type Mapping = Partial<Record<ImportField, number>>;

// Header names (lower case, letters and digits only) that billing and shop tools put on an
// item export (Vyapar, Zoho, Refrens, Dukaan style). These are suggestions only: the owner
// sees and can change every column before anything is imported. "Discounted price" is left
// out on purpose: which of two prices is the selling price is the owner's choice.
const ALIASES: Record<ImportField, string[]> = {
  name: ["name", "itemname", "item", "productname", "product", "title"],
  price: [
    "price",
    "saleprice",
    "sellingprice",
    "rate",
    "itemrate",
    "unitprice",
  ],
  category: ["category", "itemcategory", "productcategory", "group"],
  unit: ["unit", "usageunit", "uom", "primaryunit", "baseunit"],
  description: ["description", "itemdescription", "productdescription"],
  hsn: ["hsn", "hsnsac", "hsncode", "sac", "saccode"],
  gstRate: ["gst", "gstrate", "taxrate", "taxpercentage", "tax", "gstpercent"],
  moq: ["moq", "minimumorder", "minorder", "minimumorderquantity", "minqty"],
};
const norm = (h: string) => h.toLowerCase().replaceAll(/[^a-z0-9]/gu, "");

/** A suggested column for each field from the header row; each column is used once. */
export function suggestMapping(headers: string[]): Mapping {
  const out: Mapping = {};
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const at = headers.findIndex(
      (h, i) => !used.has(i) && ALIASES[field].includes(norm(h))
    );
    if (at !== -1) {
      out[field] = at;
      used.add(at);
    }
  }
  return out;
}

/** "₹1,250.50" → 125050. Null when it is not a rupee amount with at most 2 decimals. */
export function rupeesToPaise(value: string) {
  const m = /^₹?\s*(?<whole>\d[\d,]*)(?:\.(?<frac>\d{1,2}))?$/u.exec(
    value.trim()
  );
  if (!m?.groups) {
    return null;
  }
  const whole = Number((m.groups.whole ?? "").replaceAll(",", ""));
  const frac = Number((m.groups.frac ?? "").padEnd(2, "0") || 0);
  const paise = whole * 100 + frac;
  return Number.isSafeInteger(paise) ? paise : null;
}

export interface ImportItem {
  name: string;
  pricePaise: number;
  category: string | null;
  unit: string | null;
  description: string | null;
  hsn: string | null;
  gstRate: number | null;
  moq: number | null;
}
/** Same limits as the item editor (catalog.save): short fields, description and MOQ. */
export const MAX_TEXT = 500;
export const MAX_DESCRIPTION = 5000;
export const MAX_MOQ = 1_000_000;

export interface ImportError {
  line: number;
  msg: string;
}

const rowProblem = (
  f: {
    name: string;
    price: string;
    gst: string;
    moq: string;
    short: string[];
    description: string;
  },
  pricePaise: number | null,
  gstRate: number | null,
  names: Set<string>
) => {
  if (!f.name) {
    return "name is missing";
  }
  if (pricePaise === null) {
    return `price "${f.price}" is not a number in rupees`;
  }
  if (names.has(f.name.toLowerCase())) {
    return `${f.name} is already in your catalog`;
  }
  if (
    gstRate !== null &&
    !(Number.isFinite(gstRate) && gstRate >= 0 && gstRate <= 100)
  ) {
    return `GST rate "${f.gst}" is not a percentage`;
  }
  if (
    f.moq !== "" &&
    !(/^\d+$/u.test(f.moq) && Number(f.moq) >= 1 && Number(f.moq) <= MAX_MOQ)
  ) {
    return `minimum order is a whole number from 1 to ${MAX_MOQ}, or leave it empty`;
  }
  if (f.short.some((v) => v.length > MAX_TEXT)) {
    return `a name, category, unit or HSN is longer than ${MAX_TEXT} characters`;
  }
  if (f.description.length > MAX_DESCRIPTION) {
    return `description is longer than ${MAX_DESCRIPTION} characters`;
  }
  return "";
};

/** Checks each row; good rows become items, bad rows are reported by line number. */
export function planImport(
  rows: CsvRow[],
  mapping: Mapping,
  existingNames: Set<string>
): { items: ImportItem[]; errors: ImportError[] } {
  if (mapping.name === undefined) {
    throw new Error("Choose the name column.");
  }
  if (mapping.price === undefined) {
    throw new Error("Choose the price column.");
  }
  const names = new Set(existingNames);
  const items: ImportItem[] = [];
  const errors: ImportError[] = [];
  const cell = (cells: string[], f: ImportField) => {
    const at = mapping[f];
    return at === undefined ? "" : (cells[at] ?? "").trim();
  };
  for (const { line, cells } of rows) {
    const name = cell(cells, "name");
    const price = cell(cells, "price");
    const gstText = cell(cells, "gstRate");
    const gst = gstText.replace(/%$/u, "").trim();
    const moq = cell(cells, "moq");
    const pricePaise = rupeesToPaise(price);
    const gstRate = gst === "" ? null : Number(gst);
    const why = rowProblem(
      {
        name,
        price,
        gst: gstText,
        moq,
        short: [
          name,
          cell(cells, "category"),
          cell(cells, "unit"),
          cell(cells, "hsn"),
        ],
        description: cell(cells, "description"),
      },
      pricePaise,
      gstRate,
      names
    );
    if (why || pricePaise === null) {
      errors.push({ line, msg: why });
    } else {
      names.add(name.toLowerCase());
      items.push({
        name,
        pricePaise,
        category: cell(cells, "category") || null,
        unit: cell(cells, "unit") || null,
        description: cell(cells, "description") || null,
        hsn: cell(cells, "hsn") || null,
        gstRate,
        moq: moq === "" ? null : Number(moq),
      });
    }
  }
  return { items, errors };
}
