// Phones: the on-screen keyboard must only show while a text box is in use.
// Some browsers (iPhone Safari, some Android keyboards) leave the focus in the
// search box after a tap on a button (فلتر, a chip…), so the keyboard stays up
// or comes back and covers the screen. After any tap on something that is not
// a text box, the text box that has the focus lets go of it.

/** What is used of a DOM element (so the rules are tested without a browser). */
export interface El {
  tagName: string;
  type?: string;
  isContentEditable?: boolean;
  closest(selector: string): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  contains(other: any): boolean;
}

/** Fields that bring up the keyboard: text-like inputs, textareas, editable text. */
export function typesText(el: El | null): boolean {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  const type = (el.type ?? "text").toLowerCase();
  return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image", "hidden", "date", "time", "datetime-local", "month", "week"].includes(type);
}

/**
 * Should a tap on `target` take the focus away from `active`? Not when the tap is
 * on a field (or its label: tapping a label focuses its field), nor inside a part
 * marked `data-keep-keyboard` (e.g. a box whose buttons help typing).
 */
export function shouldDropFocus(active: El | null, target: El | null): boolean {
  if (!typesText(active) || !target) return false;
  if (target === active || active!.contains(target)) return false;
  if (target.closest("input, textarea, select, label, [contenteditable=''], [contenteditable='true'], [data-keep-keyboard]")) return false;
  return true;
}
