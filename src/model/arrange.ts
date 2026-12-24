/** Lining marks up with each other and spacing them evenly. Boxes are in page points. */

export type Box = { left: number; top: number; right: number; bottom: number };
export type AlignTo = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type Shift = { dx: number; dy: number };
export type Placed = { id: string; box: Box; locked?: boolean };

export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

export const shiftBox = (b: Box, { dx, dy }: Shift): Box => ({ left: b.left + dx, top: b.top + dy, right: b.right + dx, bottom: b.bottom + dy });

const spot = (b: Box, to: AlignTo): number =>
  to === "center" ? (b.left + b.right) / 2 : to === "middle" ? (b.top + b.bottom) / 2 : b[to];

/** How far each mark moves to line up. Locked marks stay, and the others line up with them. */
export function alignShifts(items: Placed[], to: AlignTo): Map<string, Shift> {
  const shifts = new Map<string, Shift>();
  const locked = items.filter((item) => item.locked);
  const target = unionBox((locked.length ? locked : items).map((item) => item.box));
  if (!target || items.length < 2) return shifts;
  const across = to === "left" || to === "center" || to === "right";
  for (const { id, box, locked } of items) {
    if (locked) continue;
    const d = spot(target, to) - spot(box, to);
    if (Math.abs(d) > 1e-6) shifts.set(id, across ? { dx: d, dy: 0 } : { dx: 0, dy: d });
  }
  return shifts;
}

/** Equal gaps between neighbours; the first and last stay where they are. Needs three or more. */
export function distributeShifts(items: Placed[], axis: "x" | "y"): Map<string, Shift> {
  const shifts = new Map<string, Shift>();
  const [from, to] = axis === "x" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const row = items.filter((item) => !item.locked).sort((a, b) => a.box[from] + a.box[to] - b.box[from] - b.box[to]);
  if (row.length < 3) return shifts;
  const size = (b: Box) => b[to] - b[from];
  const first = row[0]!.box;
  const last = row[row.length - 1]!.box;
  const inner = row.slice(1, -1);
  const gap = (last[from] - first[to] - inner.reduce((sum, item) => sum + size(item.box), 0)) / (row.length - 1);
  let at = first[to] + gap;
  for (const { id, box } of inner) {
    const d = at - box[from];
    if (Math.abs(d) > 1e-6) shifts.set(id, axis === "x" ? { dx: d, dy: 0 } : { dx: 0, dy: d });
    at += size(box) + gap;
  }
  return shifts;
}

/* ---------- alignment guides ---------- */

/** Something to line up with: a position, and how far along the other axis it reaches. */
export type SnapLine = { at: number; from: number; to: number };
export type SnapLines = { x: SnapLine[]; y: SnapLine[] };
/** A guide drawn on the page: axis x is a vertical line at `at`. */
export type ShownGuide = SnapLine & { axis: "x" | "y" };

/** The edges and center lines of a box. */
export function linesOf(b: Box): SnapLines {
  const x = [...new Set([b.left, (b.left + b.right) / 2, b.right])];
  const y = [...new Set([b.top, (b.top + b.bottom) / 2, b.bottom])];
  return {
    x: x.map((at) => ({ at, from: b.top, to: b.bottom })),
    y: y.map((at) => ({ at, from: b.left, to: b.right })),
  };
}

/** The smallest move, within reach, that lines the box up with something on each axis. */
export function snapShift(box: Box, targets: SnapLines, reach: number): Shift {
  const mine = linesOf(box);
  const best = (axis: "x" | "y") => {
    let d = Infinity;
    for (const m of mine[axis]) for (const t of targets[axis]) if (Math.abs(t.at - m.at) < Math.abs(d)) d = t.at - m.at;
    return Math.abs(d) <= reach ? d : 0;
  };
  return { dx: best("x"), dy: best("y") };
}

/** The guides to draw for a box where it now sits, one for each line it meets. */
export function guidesFor(box: Box, targets: SnapLines): ShownGuide[] {
  const mine = linesOf(box);
  const shown: ShownGuide[] = [];
  for (const axis of ["x", "y"] as const)
    for (const m of mine[axis]) {
      const met = targets[axis].filter((t) => Math.abs(t.at - m.at) < 0.05);
      if (met.length) shown.push({ axis, at: m.at, from: Math.min(m.from, ...met.map((t) => t.from)), to: Math.max(m.to, ...met.map((t) => t.to)) });
    }
  return shown;
}
