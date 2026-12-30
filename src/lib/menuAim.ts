/*
 * Keeps a side menu open while the mouse heads for it. The menu primitive waits
 * a third of a second and then goes by the row under the mouse, so a slow, slanted
 * crossing closed the menu. This goes by the direction instead, for as long as it takes.
 */
import type { PointerEvent } from "react";

type Point = { x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number };

/** How far the mouse goes before its direction counts. Closer than this it is only a wobble. */
const STEP = 8;
/** Resting on a row this long picks it after all. */
const REST_MS = 350;

/** Whether a move goes toward a box beside it: between its two near corners, seen from where the move began. */
export function headsFor(from: Point, to: Point, box: Box): boolean {
  const onRight = box.left >= from.x;
  const near = onRight ? box.left : box.right;
  const across = Math.abs(near - from.x);
  const gone = onRight ? to.x - from.x : from.x - to.x;
  if (gone <= 0 || across === 0) return false;
  const part = gone / across;
  return to.y >= from.y + (box.top - from.y) * part - 1 && to.y <= from.y + (box.bottom - from.y) * part + 1;
}

let from: Point = { x: 0, y: 0 };
let heading = false;
let rest = 0;

/** The side menu open beside a row, when another row than this one opened it. */
function openBeside(row: Element): Element | null {
  const opener = row.closest(".menu")?.querySelector("[aria-haspopup='menu'][data-state='open']");
  return opener && opener !== row ? document.getElementById(opener.getAttribute("aria-controls") ?? "") : null;
}

function pick(row: HTMLElement) {
  if (!row.isConnected) return;
  heading = false;
  (row.hasAttribute("data-disabled") ? row.closest<HTMLElement>(".menu") : row)?.focus();
}

/** For every row of a menu that can have side menus. A prevented event leaves the menu as it is. */
export const menuAim = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(rest);
    const at = { x: e.clientX, y: e.clientY };
    const side = openBeside(e.currentTarget);
    if (!side) {
      from = at;
      heading = true;
      return;
    }
    if (Math.hypot(at.x - from.x, at.y - from.y) >= STEP) {
      heading = headsFor(from, at, side.getBoundingClientRect());
      from = at;
    }
    if (!heading) return;
    e.preventDefault();
    rest = window.setTimeout(pick, REST_MS, e.currentTarget);
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    window.clearTimeout(rest);
    if (heading && openBeside(e.currentTarget)) e.preventDefault();
  },
};
