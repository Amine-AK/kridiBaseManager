"use client";

import { useEffect } from "react";
import { shouldDropFocus } from "@/lib/keyboard";

/**
 * After a tap on anything but a text box, the text box that has the focus lets
 * go of it, so the phone's keyboard closes (see lib/keyboard.ts). On `click`,
 * after the tap did its job: closing the keyboard on touch-down moves the page
 * and the tap would land somewhere else.
 */
export function KeyboardGuard() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const active = document.activeElement;
      const target = e.target instanceof Element ? e.target : null;
      if (active instanceof HTMLElement && shouldDropFocus(active, target)) active.blur();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
