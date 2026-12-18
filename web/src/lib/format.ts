import { addDays, formatMoroccoPhone, type DueStatus } from "./sheet-logic";

const number = new Intl.NumberFormat("fr-MA", { maximumFractionDigits: 2 });

export function money(n: number): string {
  return `${number.format(n)} درهم`;
}

export const STATUS_LABEL: Record<DueStatus, string> = {
  overdue: "متأخر",
  today: "اليوم",
  tomorrow: "غداً",
  upcoming: "قادم",
  nodate: "بلا تاريخ",
  paid: "خالص",
};

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export function dueText(dueDate: string, status: DueStatus, today: string): string {
  if (!dueDate) return "ما كاينش تاريخ";
  if (status === "overdue") {
    const days = daysBetween(dueDate, today);
    return `فات بـ ${days} ${days === 1 ? "يوم" : days === 2 ? "يومين" : "أيام"}`;
  }
  if (status === "today") return "اليوم";
  if (dueDate === addDays(today, 1)) return "غداً";
  return `بعد ${daysBetween(today, dueDate)} أيام`;
}

/** Digits only, Moroccan numbers turned into 212… so "0661" finds "212661…". */
export function searchDigits(q: string): string {
  const d = q.replace(/\D/g, "");
  return d.startsWith("0") ? "212" + d.slice(1) : d;
}

/**
 * A name as the search compares it: lower case, one form of each Arabic letter people
 * type in different ways (أ إ آ ٱ → ا, ة → ه, ى → ي, ؤ → و, ئ → ي), no tashkeel or
 * tatweel, single spaces. So فاطمة finds فاطمه, احمد finds أحمد, «فاطمة  الزهراء» finds «فاطمة الزهراء».
 */
export function normalizeSearchText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The search box's test, made once per search: `(normalizedName, phones) → match?`.
 * The name must already be normalized (`normalizeSearchText`, done once per customer
 * by lib/client-search.ts), so typing a letter doesn't redo it for every customer.
 */
export function clientMatcher(query: string): (normalizedName: string, phone: string | string[]) => boolean {
  const q = normalizeSearchText(query);
  if (!q) return () => true;
  const digits = searchDigits(q);
  return (name, phone) =>
    name.includes(q) ||
    // A customer can have several numbers: any of them matches.
    (digits.length >= 3 && (Array.isArray(phone) ? phone : [phone]).some((p) => formatMoroccoPhone(p).includes(digits)));
}

/** Does a customer match the search box? Name (any part, Arabic spellings tolerated) or phone in any format ("0661…", "+212 661…"). */
export function matchesClient(name: string, phone: string | string[], query: string): boolean {
  return clientMatcher(query)(normalizeSearchText(name), phone);
}
