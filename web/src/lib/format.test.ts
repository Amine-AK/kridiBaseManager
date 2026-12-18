import { describe, expect, it } from "vitest";
import { matchesClient, normalizeSearchText, searchDigits } from "./format";
import { formatMoroccoPhone } from "./sheet-logic";

/** matchesClient as it was before the Arabic-tolerant names: phone answers must not change. */
function oldMatches(name: string, phone: string | string[], query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (name.toLowerCase().includes(q)) return true;
  const digits = searchDigits(q);
  return digits.length >= 3 && (Array.isArray(phone) ? phone : [phone]).some((p) => formatMoroccoPhone(p).includes(digits));
}

describe("name search tolerates Arabic spellings", () => {
  it.each([
    ["فاطمة", "فاطمه"],
    ["أحمد", "احمد"],
    ["إبراهيم", "ابراهيم"],
    ["آمنة", "امنه"],
    ["مصطفى", "مصطفي"],
    ["مسؤول", "مسوول"],
    ["هانئ", "هاني"],
    ["فاطمة  الزهراء", "فاطمة الزهراء"],
    ["مُحَمَّد", "محمد"],
    ["محـــمد", "محمد"],
  ])("%s ↔ %s", (a, b) => {
    expect(matchesClient(a, "", b)).toBe(true);
    expect(matchesClient(b, "", a)).toBe(true);
    expect(normalizeSearchText(a)).toBe(normalizeSearchText(b));
  });
  it("finds a part of the name, whatever the spelling", () => {
    expect(matchesClient("فاطمة الزهراء خت عوينة", "", "الزهرا")).toBe(true);
    expect(matchesClient("فاطمة الزهراء خت عوينة", "", "عوينه")).toBe(true);
    expect(matchesClient("فاطمة الزهراء", "", "خديجة")).toBe(false);
  });
  it("English names still match whatever the case", () => {
    expect(matchesClient("Ahmed Bennani", "", "bennANI")).toBe(true);
    expect(matchesClient("ahmed", "", "AHM")).toBe(true);
    expect(matchesClient("Ahmed", "", "omar")).toBe(false);
  });
  it("an empty search or only spaces matches everyone", () => {
    expect(matchesClient("x", "", "")).toBe(true);
    expect(matchesClient("x", "", "   ")).toBe(true);
  });
  it("phone search is unchanged", () => {
    expect(matchesClient("Ahmed", ["0661234567", "0662998877"], "998877")).toBe(true);
    expect(matchesClient("Ahmed", ["0661234567"], "998877")).toBe(false);
    expect(matchesClient("Ahmed", "0661234567", "234567")).toBe(true);
    expect(matchesClient("x", "0661234567", "0661")).toBe(true);
    expect(matchesClient("x", "0661234567", "+212 661 23")).toBe(true);
    expect(matchesClient("x", "0661234567", "661")).toBe(true);
    expect(matchesClient("x", "0661234567", "06 61 23 45")).toBe(true);
    expect(matchesClient("x", "0661234567", "0700")).toBe(false);
    const phones = [["0661234567"], ["0661234567", "0522112233"], ["+212 661 23 45 67"], ["00212661234567"], ["661234567"], [""]];
    const queries = ["06", "0661", "661", "212661", "+212 661", "06 61 23 45", "0522", "112233", "12", "0700", "abc", "  0661  "];
    for (const p of phones) for (const q of queries) expect([p, q, matchesClient("x", p, q)]).toEqual([p, q, oldMatches("x", p, q)]);
  });
});
