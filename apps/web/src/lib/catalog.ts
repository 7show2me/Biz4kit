import QRCode from "qrcode";

// Helpers for the catalog screens (WBS 2.1).

/** A server path such as /files/catalog/<ws>/<photo> as a full address (photos come from the API server). */
export const assetUrl = (path: string, server: string) =>
  `${server.replace(/\/$/u, "")}${path}`;

/** The public page of a business: <origin>/c/<slug>. */
export const catalogUrl = (origin: string, slug: string) =>
  `${origin.replace(/\/$/u, "")}/c/${slug}`;

export interface Groupable {
  category: string | null;
}

/** Items in page order, grouped by category in the order categories first appear. Items without a category come last. */
export function groupByCategory<T extends Groupable>(
  items: T[]
): { category: string | null; items: T[] }[] {
  const order: (string | null)[] = [];
  for (const it of items) {
    if (it.category && !order.includes(it.category)) {
      order.push(it.category);
    }
  }
  if (items.some((i) => !i.category)) {
    order.push(null);
  }
  return order.map((category) => ({
    category,
    items: items.filter((i) => (i.category || null) === category),
  }));
}

/** "Min. order 12 pcs" when a MOQ above 1 is set (prototype portal.js), else "". */
export const moqLabel = (moq: number | null, unit: string | null) =>
  moq && moq > 1 ? `Min. order ${moq}${unit ? ` ${unit}` : ""}` : "";

/** The QR code of the page as SVG text. */
export const qrSvg = (url: string) =>
  QRCode.toString(url, { margin: 1, type: "svg" });

/** Item ids with `id` moved one place up (-1) or down (+1); the same list at the ends. */
export function nudge(ids: string[], id: string, by: -1 | 1) {
  const at = ids.indexOf(id);
  const to = at + by;
  if (at === -1 || to < 0 || to >= ids.length) {
    return ids;
  }
  const out = [...ids];
  out.splice(at, 1);
  out.splice(to, 0, id);
  return out;
}

/** Same limits as the API: raster images, 5 MB. Returns what is wrong, or null. */
export function checkPhotoFile(file: { size: number; type: string }) {
  if (
    !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)
  ) {
    return "Choose a PNG, JPEG, WebP or GIF image.";
  }
  if (file.size > 5 * 1024 * 1024) {
    return "The file is larger than 5 MB.";
  }
  return null;
}
