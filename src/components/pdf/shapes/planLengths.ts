/* Which lengths are written on a floor plan drawn to scale. */
import { endsOf } from "../../../lib/planItems";
import { wallOf, wallSizes } from "../../../lib/planWalls";
import type { Mark, ShapeMark } from "../../../model/types";
import type { SizeLabel } from "../PlanSizes";
import { apart } from "./useShapePage";

export function planLengths({
  marks,
  walls,
  drawn,
  opening,
  picked,
  before,
  all,
  onPick,
}: {
  marks: Mark[];
  walls: ShapeMark[];
  /** Walls being drawn. */
  drawn: ShapeMark[];
  /** A door or window being put in, dragged or picked. */
  opening: ShapeMark | null;
  /** The one selected item. The length of a wall can be typed. */
  picked: ShapeMark | null;
  /** The marks when a drag of walls began: the ones it changed are written. */
  before: Mark[] | null;
  /** Every wall, not only the ones being worked on. */
  all: boolean;
  onPick: (wallId: string) => void;
}): SizeLabel[] {
  const labels: SizeLabel[] = [];
  const sizes = wallSizes(marks);
  const was = before && new Map(before.map((mark) => [mark.id, mark]));
  for (const wall of walls) {
    const strong = was ? was.get(wall.id) !== wall : picked === wall;
    if (!strong && !all) continue;
    const { from, to, side } = sizes.get(wall.id)!;
    labels.push({ id: wall.id, from, to, aside: (-side * wall.heightPt) / 2, strong, ...(picked === wall && !wall.locked ? { onPick: () => onPick(wall.id) } : {}) });
  }
  const withDrawn = drawn.length > 0 ? wallSizes([...walls, ...drawn]) : null;
  for (const wall of drawn) {
    const { from, to, side } = withDrawn!.get(wall.id)!;
    labels.push({ id: wall.id, from, to, aside: (-side * wall.heightPt) / 2, strong: true });
  }
  // A door or window: how wide it is, and how far from each end of its wall.
  if (opening?.shape === "door" || opening?.shape === "window") {
    const wall = wallOf(marks, opening);
    const [p, q] = endsOf(opening);
    const aside = opening.heightPt / 2;
    labels.push({ id: "opening", from: p, to: q, aside, strong: true });
    if (wall) {
      const { from, to } = sizes.get(wall.id)!;
      const flipped = apart(p, from) >= apart(q, from);
      const [near, far] = flipped ? [q, p] : [p, q];
      labels.push({ id: "before", from: flipped ? near : from, to: flipped ? from : near, aside, strong: true }, { id: "after", from: flipped ? to : far, to: flipped ? far : to, aside, strong: true });
    }
  }
  return labels;
}
