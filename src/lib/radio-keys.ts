import type { KeyboardEvent } from "react";

/**
 * Arrow keys for a row of choice chips built as role="radio" buttons (the ARIA radio group pattern): put
 * `onKeyDown={radioKeys}` on the role="radiogroup" element and `tabIndex={rovingTab(checked, index, anyChecked)}` on
 * each chip. Arrows move to the next chip and pick it, Home and End jump to the ends; Tab leaves the group.
 */
export function radioKeys(event: KeyboardEvent<HTMLElement>) {
  const keys: Record<string, number | "first" | "last"> = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1,
    Home: "first",
    End: "last",
  };
  const move = keys[event.key];
  if (move === undefined) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled]):not([aria-disabled="true"])')];
  if (!radios.length) return;
  event.preventDefault();
  const at = radios.indexOf(document.activeElement as HTMLElement);
  const next =
    move === "first" ? 0 : move === "last" ? radios.length - 1 : (Math.max(at, 0) + move + radios.length) % radios.length;
  radios[next].focus();
  radios[next].click();
}

/** The one chip Tab lands on: the checked one, or the first when none is. */
export function rovingTab(checked: boolean, index: number, anyChecked: boolean): 0 | -1 {
  return checked || (!anyChecked && index === 0) ? 0 : -1;
}
