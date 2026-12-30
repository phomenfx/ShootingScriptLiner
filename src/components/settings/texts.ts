/** Longer texts and lists the Settings dialog shows. */
import type { Outline } from "../../model/types";

export const DATE_CODES =
  "m 1–12 · mm 01–12 · mmm Jan · mmmm January\nd 1–31 · dd 01–31 · ddd Sun · dddd Sunday\nyy 00–99 · yyyy 1900–9999";

/** Mouse and drawing moves that have no key of their own. */
export const GESTURES: [string, string][] = [
  ["Draw a line with a new shot", "Ctrl+drag (Line tool)"],
  ["Run a line on to the next page", "Drag onto it, or hold past the bottom of the page until it turns"],
  ["Snap a line, edge or rotation", "Shift (when Snap is off)"],
  ["Copy a line while dragging it", "Alt+drag"],
  ["Split a line at a point", "Double-click the line"],
  ["Square shape / keep proportions", "Shift while drawing or resizing"],
  ["Freehand: straight piece", "Hold Shift"],
  ["Pen: corner / curve", "Click / click and drag"],
  ["Pen: switch a point between corner and curve while drawing", "C (the point under the pointer, or the last one)"],
  ["Pen: turn sharply into the next curve", "Alt while dragging"],
  ["Pen: close / finish open / undo point / cancel", "Click first point / Enter or double-click / Backspace / Esc"],
  ["Path: sharp or curved point", "Double-click the point"],
  ["Path: add a point / remove one", "Double-click the path (click it with the Pen) / pick it, then Delete"],
  ["Path: pull out new handles / split a pair", "Alt+drag the point / Alt+drag a handle"],
  ["Drag without lining up with guides", "Hold Ctrl"],
  ["Add a guide line / remove it", "Drag out of a ruler / drag it off the page"],
  ["Actions for anything", "Right-click"],
  ["Table: edit a cell / paste a block", "Type or Enter / Ctrl+V"],
];

/** A white halo reads well on a script page. */
export const DEFAULT_OUTLINE: Outline = { color: "#FFFFFF", widthPt: 1.5 };

/** Keys that can't be changed. */
export const FIXED_SHORTCUTS: [string, string][] = [
  ["Delete", "Del"],
  ["Deselect", "Esc"],
  ["Move selected marks a little / further", "Arrow keys / Shift+arrow keys"],
  ["Find: next / previous match", "Enter / Shift+Enter in the find bar"],
  ["Snap angle while drawing", "Hold Shift"],
];
