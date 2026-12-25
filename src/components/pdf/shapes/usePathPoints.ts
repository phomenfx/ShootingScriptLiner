/* Changing what is selected point by point: the points of a path, and the further positions of a floor plan item. */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import * as commands from "../../../commands";
import { isTyping } from "../../../hooks/useGlobalShortcuts";
import { addPointOn, handlesAt, moveHandle, nearestOnPath, pointKind, pullHandles, removePoint, setPointKind, type HandleSide, type PathLine } from "../../../lib/pathPoints";
import { withoutStop, withStop } from "../../../lib/planItems";
import { POINT_KINDS } from "../../../lib/pointKinds";
import { MAX_CORNER_HANDLES, moveCorner, pagePath, withPagePath } from "../../../lib/shapeGeometry";
import type { ShapeMark } from "../../../model/types";
import { drawing } from "../../../stores/drawing";
import { breakUndoGroup } from "../../../stores/projectStore";
import { useSessionStore } from "../../../stores/sessionStore";
import type { ContextMenuItem } from "../../ContextMenu";
import type { Pt } from "./newShape";
import { apart, capture, DRAG_PX, HANDLE_PX, replace, type ShapePage } from "./useShapePage";

type PointDrag = { origin: ShapeMark; index: number } & ({ type: "corner" } | { type: "pull" } | { type: "handle"; side: HandleSide });

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** While a point is picked, the arrow keys, Delete and Escape are for that point. Null: none is. */
function usePointKeys(picked: { id: string; at: Pt; moveTo: (to: Pt) => void; letGo: () => void; remove?: () => void } | null): void {
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || (e.target as Element | null)?.closest?.("[role=dialog], [role=menu], [role=grid]")) return;
      const by = ARROWS[e.key];
      if (by) {
        if (e.ctrlKey || e.metaKey || e.altKey || !commands.selectionInView()) return;
        const step = e.shiftKey ? 10 : 1;
        commands.nudgeStep(picked.id);
        picked.moveTo({ x: picked.at.x + by[0] * step, y: picked.at.y + by[1] * step });
      } else if (e.key === "Escape") picked.letGo();
      else if ((e.key === "Delete" || e.key === "Backspace") && picked.remove) picked.remove();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
}

/** Picks a point of a path or a further position of an item, or lets go of it. */
export const pickPoint = (shape: ShapeMark, index: number | null) => useSessionStore.getState().setPathPoint(index === null ? null : { markId: shape.id, index });

/** Pen paths show a handle on each point, unless they have too many (long strokes from older versions). */
const pointsShown = (shape: ShapeMark) => shape.shape === "path" && !!shape.path && shape.path.points.length <= MAX_CORNER_HANDLES;

/** One undo step on the path of a shape. */
const editPath = (shape: ShapeMark, edit: (line: PathLine) => PathLine) => {
  breakUndoGroup();
  replace(withPagePath(shape, edit(pagePath(shape))));
  breakUndoGroup();
};
const deletePoint = (shape: ShapeMark, index: number) => {
  editPath(shape, (line) => removePoint(line, index));
  pickPoint(shape, null);
};
export const removeStop = (shape: ShapeMark, index: number) => {
  breakUndoGroup();
  replace(withoutStop(shape, index));
  breakUndoGroup();
  pickPoint(shape, null);
};

export type PathPoints = ReturnType<typeof usePathPoints>;

export function usePathPoints(
  { selected, k, clickPt, reachPt, activeTool, toPt, snapFrom }: ShapePage,
  /** `lineUp` pulls a point into line with other marks. */
  { penDown, settledAt, lineUp }: { penDown: boolean; settledAt: RefObject<number>; lineUp: (p: Pt, moving: string[], e: ReactPointerEvent) => Pt }
) {
  const dragRef = useRef<PointDrag | null>(null);
  const pathPoint = useSessionStore((s) => s.pathPoint);
  const pickedOf = (shape: ShapeMark | null, count = 0) => (shape && !shape.locked && pathPoint?.markId === shape.id && pathPoint.index < count ? pathPoint.index : null);
  /** The selected path, when its points can be moved. */
  const editable = selected && !selected.locked && pointsShown(selected) ? selected : null;
  /** The picked point of the selected path, whose handles show. */
  const activeIndex = pickedOf(editable, editable?.path!.points.length);
  /** Which of the selected item's further positions is picked. */
  const stopIndex = pickedOf(selected, selected?.plan?.stops?.length);

  usePointKeys(
    selected && stopIndex !== null && activeTool === "select"
      ? {
          id: `${selected.id}/${stopIndex}`,
          at: selected.plan!.stops![stopIndex]!,
          moveTo: (to) => replace(withStop(selected, stopIndex, to)),
          letGo: () => pickPoint(selected, null),
          remove: () => removeStop(selected, stopIndex),
        }
      : null
  );
  usePointKeys(
    editable && activeIndex !== null && !penDown
      ? {
          id: `${editable.id}/${activeIndex}`,
          at: pagePath(editable).points[activeIndex]!,
          moveTo: (to) => replace(moveCorner(editable, activeIndex, to)),
          letGo: () => pickPoint(editable, null),
          // With two points left, Delete takes the whole path.
          remove: editable.path!.points.length > 2 ? () => deletePoint(editable, activeIndex) : undefined,
        }
      : null
  );

  const pointAt = (shape: ShapeMark, p: Pt): number => {
    const far = pagePath(shape).points.map((c) => apart(c, p));
    const near = Math.min(...far);
    return near <= reachPt ? far.indexOf(near) : -1;
  };
  const spotOn = (shape: ShapeMark, p: Pt) => {
    const spot = nearestOnPath(pagePath(shape), p);
    return spot && spot.distance <= Math.max(clickPt, HANDLE_PX / k) ? spot : null;
  };
  const addPointAt = (shape: ShapeMark, p: Pt): boolean => {
    const spot = spotOn(shape, p);
    if (!spot) return false;
    editPath(shape, (line) => addPointOn(line, spot.span, spot.t));
    pickPoint(shape, spot.span + 1);
    return true;
  };

  /** Grabs a point of the selected path, or a curve handle of the picked point. */
  const grab = (n: Pt, e: ReactPointerEvent): boolean => {
    if (!editable) return false;
    const p = toPt(n);
    const index = pointAt(editable, p);
    if (index >= 0) {
      pickPoint(editable, index);
      // Alt-drag pulls fresh handles out of the point.
      dragRef.current = { type: e.altKey ? "pull" : "corner", origin: editable, index };
    } else {
      if (activeIndex === null) return false;
      const handles = handlesAt(pagePath(editable), activeIndex);
      const side = (["out", "in"] as const).find((s) => handles[s] && apart(handles[s]!, p) <= reachPt);
      if (!side) return false;
      dragRef.current = { type: "handle", origin: editable, index: activeIndex, side };
    }
    breakUndoGroup();
    capture(e);
    return true;
  };

  /** The Pen between paths: moves points and handles of the selected one, and adds a point where the path is pressed. */
  const press = (n: Pt, e: ReactPointerEvent): boolean => {
    if (grab(n, e)) return true;
    if (!editable || !addPointAt(editable, toPt(n))) return false;
    const added = drawing().marks.find((m) => m.id === editable.id);
    const index = useSessionStore.getState().pathPoint?.index;
    if (added?.kind === "shape" && index !== undefined) dragRef.current = { type: "corner", origin: added, index };
    settledAt.current = Date.now();
    capture(e);
    return true;
  };

  /** Double-clicking a point switches it between sharp and curved, and the path gets a point there. */
  const doubleClick = (n: Pt): boolean => {
    if ((activeTool !== "select" && activeTool !== "polygon") || !editable || Date.now() - settledAt.current < 500) return false;
    const p = toPt(n);
    const index = pointAt(editable, p);
    if (index < 0) return addPointAt(editable, p);
    editPath(editable, (line) => setPointKind(line, index, pointKind(line.points[index]!, line.smooth) === "corner" ? "auto" : "corner"));
    pickPoint(editable, index);
    return true;
  };

  /** Right-click entries for the point or the bit of path under the pointer. */
  const menu = (shape: ShapeMark, p: Pt): ContextMenuItem[] => {
    if (!pointsShown(shape)) return [];
    const index = pointAt(shape, p);
    if (index < 0) return spotOn(shape, p) ? [{ label: "Add point here", onSelect: () => void addPointAt(shape, p) }, "separator"] : [];
    pickPoint(shape, index);
    const now = pointKind(shape.path!.points[index]!, shape.path!.smooth);
    return [
      ...POINT_KINDS.filter((o) => o.value !== now).map((o) => ({
        label: `Make point ${o.label.toLowerCase()}`,
        onSelect: () => editPath(shape, (line) => setPointKind(line, index, o.value)),
      })),
      { label: "Delete point", disabled: shape.path!.points.length <= 2, onSelect: () => deletePoint(shape, index) },
      "separator",
    ];
  };

  /** Returns true when a point is being dragged. */
  const move = (n: Pt, e: ReactPointerEvent): boolean => {
    const drag = dragRef.current;
    if (!drag) return false;
    const { origin, index } = drag;
    const p = toPt(n);
    if (drag.type === "corner") return replace(moveCorner(origin, index, lineUp(p, [origin.id], e))), true;
    const line = pagePath(origin);
    const at = line.points[index]!;
    if (drag.type === "pull" && apart(p, at) < DRAG_PX / k) return true;
    const to = e.shiftKey ? snapFrom(at, p, true) : p;
    replace(withPagePath(origin, drag.type === "pull" ? pullHandles(line, index, to) : moveHandle(line, index, drag.side, to, e.altKey)));
    return true;
  };
  const up = (): boolean => {
    if (!dragRef.current) return false;
    dragRef.current = null;
    breakUndoGroup();
    return true;
  };
  const cancel = () => void (dragRef.current = null);

  return { editable, activeIndex, stopIndex, grab, press, doubleClick, menu, move, up, cancel };
}
