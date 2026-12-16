// Display helpers from design/app/js/core/util.js, in paise.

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

/** ₹1,23,456 (paise shown only when not whole rupees). */
export function inr(paise: number) {
  const sign = paise < 0 ? "−" : "";
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100).toLocaleString("en-IN");
  const rest = abs % 100;
  return `${sign}₹${rupees}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

/** "16 Dec 2026" from an ISO date. */
export function fmtLong(isoDate: string | null) {
  if (!isoDate) {
    return "";
  }
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  return `${d} ${MON[(m ?? 1) - 1]} ${y}`;
}

/** Fill {placeholders}; unknown ones stay as written (prototype messages.fill). */
export const fill = (
  body: string | null | undefined,
  vars: Record<string, string | number | null | undefined>
) =>
  String(body ?? "").replaceAll(/\{(?<key>\w+)\}/gu, (m, key: string) => {
    const v = vars[key];
    return v === null || v === undefined ? m : String(v);
  });
