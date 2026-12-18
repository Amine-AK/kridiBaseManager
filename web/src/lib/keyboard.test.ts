import { describe, expect, it } from "vitest";
import { shouldDropFocus, typesText, type El } from "./keyboard";

/** A tiny element tree: `inside` = the tags / attributes of the element and its parents, for `closest`. */
function el(tagName: string, opts: { type?: string; inside?: string[]; editable?: boolean } = {}): El {
  const chain = [tagName.toLowerCase(), ...(opts.inside ?? [])];
  return {
    tagName,
    type: opts.type,
    isContentEditable: opts.editable,
    closest: (sel: string) =>
      sel.split(",").map((x) => x.trim()).some((x) => chain.some((c) => c === x || (x.startsWith("[") && c === x))) || null,
    contains: () => false,
  };
}

describe("the phone keyboard closes after a tap on anything but a text box", () => {
  it("knows which fields bring up the keyboard", () => {
    const kinds = [el("INPUT"), el("INPUT", { type: "number" }), el("INPUT", { type: "date" }), el("INPUT", { type: "checkbox" }), el("TEXTAREA"), el("BUTTON"), el("DIV", { editable: true })];
    expect(kinds.map(typesText)).toEqual([true, true, false, false, true, false, true]);
  });
  it("a button, a chip or a list row: the search box lets go", () => {
    const search = el("INPUT", { type: "search" });
    expect(shouldDropFocus(search, el("BUTTON"))).toBe(true);
    expect(shouldDropFocus(search, el("SPAN", { inside: ["button"] }))).toBe(true);
    expect(shouldDropFocus(search, el("LI"))).toBe(true);
  });
  it("not on another field, a label, the box itself, or a part that helps typing", () => {
    const search = el("INPUT", { type: "search" });
    expect(shouldDropFocus(search, el("INPUT"))).toBe(false);
    expect(shouldDropFocus(search, el("SELECT"))).toBe(false);
    expect(shouldDropFocus(search, el("LABEL"))).toBe(false);
    expect(shouldDropFocus(search, search)).toBe(false);
    expect(shouldDropFocus(search, el("BUTTON", { inside: ["[data-keep-keyboard]"] }))).toBe(false);
  });
  it("nothing to do when no text box has the focus", () => {
    expect(shouldDropFocus(el("BODY"), el("BUTTON"))).toBe(false);
    expect(shouldDropFocus(el("INPUT", { type: "date" }), el("BUTTON"))).toBe(false);
    expect(shouldDropFocus(null, el("BUTTON"))).toBe(false);
  });
});
