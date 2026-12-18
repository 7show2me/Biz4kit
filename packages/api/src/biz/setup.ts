// Workspace and brand setup rules (WBS 1.4), ported from the locked prototype
// design/app/js/screens/onboarding.js and biz/settings.js (D94). Pure, no database.

export const VERTICALS = [
  "Salon or spa",
  "Wholesaler",
  "Restaurant or café",
  "IT services",
  "Manufacturer",
  "Design agency",
] as const;
export type Vertical = (typeof VERTICALS)[number];

export const PREVIOUS_APPS = [
  "Vyapar",
  "Zoho",
  "Refrens",
  "Dukaan",
  "Excel",
  "None",
] as const;

/** Serial numbers and warranty start on for these kits only (D85). */
const SERIALS_ON = new Set(["Wholesaler", "Manufacturer"]);

export const modulesFor = (vertical: string | null | undefined) => ({
  board: false,
  customers: false,
  jobs: false,
  serials: vertical ? SERIALS_ON.has(vertical) : false,
});

// ---------- slug (D47) ----------

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replaceAll(/[^\w\s-]/gu, "")
    .replaceAll(/[\s_]+/gu, "-")
    .replaceAll(/-+/gu, "-")
    .replaceAll(/^-|-$/gu, "")
    .slice(0, 63)
    .replaceAll(/-$/gu, "");

/** DNS label rule only: small letters, digits, hyphens, 1 to 63, no hyphen at either end. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
export const checkSlug = (slug: string) => SLUG.test(slug);
export const SLUG_MESSAGE =
  "Your link uses small letters, numbers and hyphens, and cannot start or end with a hyphen.";

// ---------- brand colours ----------

const HEX = /^#[0-9a-f]{6}$/iu;
export const isHex = (v: string) => HEX.test(v);

const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 3.928 / 100 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast of white labels on the colour (WCAG). 0 when it is not a hex colour. */
export const contrastWhite = (hex: string) =>
  isHex(hex) ? 1.05 / (luminance(hex) + 0.05) : 0;

/** The gate: both colours are hex and white labels on the main colour reach 4.5:1. Returns the message, or null. */
export function checkBrand(b: { primary: string; accent: string }) {
  if (!isHex(b.primary) || !isHex(b.accent)) {
    return "Colours are hex values like #9f1239.";
  }
  const ratio = contrastWhite(b.primary);
  if (ratio < 4.5) {
    return `Labels on ${b.primary} reach ${ratio.toFixed(1)}:1; they need 4.5:1. Pick a darker main colour.`;
  }
  return null;
}

// ---------- logo file ----------

const startsWith = (bytes: Uint8Array, sig: readonly number[], at = 0) =>
  bytes.length >= at + sig.length && sig.every((b, i) => bytes[at + i] === b);

/**
 * The image type read from the file's first bytes (PNG, JPEG or WebP), or null.
 * The browser's declared type is not trusted: an SVG or HTML file renamed .png is refused.
 */
export function logoTypeOf(bytes: Uint8Array) {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  return null;
}

// ---------- business details ----------

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/u;
export const checkGstin = (gstin: string) => GSTIN.test(gstin);

/** PI and INV prefixes: 1 to 6 letters, upper-cased, and different (separate series, D60). */
export function checkPrefixes(pi: string, inv: string) {
  const a = pi.trim().toUpperCase();
  const b = inv.trim().toUpperCase();
  if (!/^[A-Z]{1,6}$/u.test(a) || !/^[A-Z]{1,6}$/u.test(b) || a === b) {
    return null;
  }
  return { PI: a, INV: b };
}

// ---------- opening hours (D97, D99) ----------

export const WEEKDAYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;

/**
 * Up to two [from, to] ranges per weekday, "HH:MM", from before to, no overlap.
 * A day with no range is closed and is dropped. Returns the clean value, or null.
 */
export function checkHours(
  hours: Record<string, readonly (readonly [string, string])[]>
) {
  const out: Record<string, [string, string][]> = {};
  for (const [day, ranges] of Object.entries(hours)) {
    if (!(WEEKDAYS as readonly string[]).includes(day) || ranges.length > 2) {
      return null;
    }
    const sorted: [string, string][] = [];
    for (const [from, to] of ranges) {
      if (!TIME.test(from) || !TIME.test(to) || from >= to) {
        return null;
      }
      sorted.push([from, to]);
    }
    sorted.sort((x, y) => x[0].localeCompare(y[0]));
    const [first, second] = sorted;
    if (first && second && second[0] < first[1]) {
      return null;
    }
    if (sorted.length > 0) {
      out[day] = sorted;
    }
  }
  return out;
}
