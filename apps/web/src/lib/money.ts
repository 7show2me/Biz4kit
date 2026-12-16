// Money is stored and sent in paise (integers). The screens show and take rupees.

const MINUS = "\u2212";

// "₹1,23,456" or "₹1,23,456.50": Indian grouping as in the prototype (core/util.js inr),
// with paise only when there are any.
export function formatPaise(paise: number): string {
  const sign = paise < 0 ? MINUS : "";
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  const whole = rupees.toLocaleString("en-IN");
  return rest
    ? `${sign}₹${whole}.${String(rest).padStart(2, "0")}`
    : `${sign}₹${whole}`;
}

// "1,250.5" -> 125050. Returns null for anything that is not a rupee amount
// (at most 2 decimals, not negative).
export function rupeesToPaise(text: string): number | null {
  const clean = text.replaceAll(/[₹,\s]/gu, "");
  if (!/^\d+(?:\.\d{1,2})?$/u.test(clean)) {
    return null;
  }
  const [whole = "0", fraction = ""] = clean.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

// 125050 -> "1250.50", 120000 -> "1200": the value an input field shows.
export function paiseToRupees(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest ? `${rupees}.${String(rest).padStart(2, "0")}` : String(rupees);
}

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

// "Wed 28 Oct", as the prototype's fmtDate.
export function fmtDate(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return `${DAY[date.getDay()]} ${date.getDate()} ${MON[date.getMonth()]}`;
}

// Payment methods (design/app/js/biz/payments.js METHODS).
export const METHODS: Record<string, string> = {
  bank: "Bank transfer",
  card: "Card",
  cash: "Cash",
  upi: "UPI",
};
