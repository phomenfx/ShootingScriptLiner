/*
 * Shapes, images and floor plan items on one page: what the pointer does to
 * them, and the layers that show it. This part moves, sizes and turns what is
 * there; the tools that draw something new are in the files beside it. The page
 * layer calls into this before and after its own line and note handling, so
 * lines and notes stay on top.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import * as commands from "../../../commands";
import { newId } from "../../../lib/ids";
import { inkShape, isMoveBox } from "../../../lib/ink";
import { markBounds } from "../../../lib/markBounds";
import { alongWall, canMoveOn, dragPlanHandle, endsOf, ontoWall, planHandles, positionsOf, radiusOf, stopAt, tiedItems, turnSpot, withStop, withTies, type PlanHandle } from "../../../lib/planItems";
import { carryingFrom, cornerNear, isJoined, isWall, lineUpCorner, lineUpLength, meetingAt, pushWall, replaceWalls } from "../../../lib/planWalls";
import { hitsShape, MIN_SHAPE_PT, resizeShape, rotationToward, shapeCenter, shapeHandles, type ShapeHandle } from "../../../lib/shapeGeometry";
import { shiftBox } from "../../../model/arrange";
import * as edits from "../../../model/edits";
import { suggestionsFor } from "../../../model/suggestions";
import type { ImageMark, Mark, PlanInfo, Project, ShapeMark } from "../../../model/types";
import { applyDrawing, drawing } from "../../../stores/drawing";
import { breakUndoGroup } from "../../../stores/projectStore";
import { useSessionStore } from "../../../stores/sessionStore";
import type { ContextMenuItem } from "../../ContextMenu";
import { NameInput, SizeInput, SizeLabels } from "../PlanSizes";
import { ShapeGraphic } from "../ShapeGraphic";
import { pointBox, type AlignGuides } from "../useAlignGuides";
import { boxFrom, newShape, type Pt, type ShapeBox } from "./newShape";
import { planLengths } from "./planLengths";
import { cornerHandles, hasPush, ownHandles, SelectionHandles } from "./ShapeHandles";
import { shapeHits } from "./shapeHits";
import { GhostLayer, HighlightLayer, PictureLayer, ShapeLevel } from "./ShapeLayers";
import { usePathDrawing } from "./usePathDrawing";
import { pickPoint, removeStop, usePathPoints } from "./usePathPoints";
import { usePlanDrawing } from "./usePlanDrawing";
import { apart, capture, DRAG_PX, isHighlight, replace, useShapePage } from "./useShapePage";

type ResizeHandle = Extract<ShapeHandle, { kind: "resize" }>;

/** `before` is the marks when a drag of walls, doors or windows began. */
type ShapeDrag =
  | { type: "draw"; start: Pt }
  | { type: "move"; origin: ShapeMark; start: Pt; before?: Mark[] }
  | { type: "resize"; origin: ShapeMark; handle: ResizeHandle }
  | { type: "rotate"; origin: ShapeMark; before?: Mark[] }
  | { type: "plan-handle"; origin: ShapeMark; handle: PlanHandle; before?: Mark[] }
  /** A further position of a floor plan item. */
  | { type: "stop"; origin: ShapeMark; index: number; start: Pt; before?: Mark[] }
  | { type: "stop-turn"; origin: ShapeMark; index: number }
  /** The name or caption of a floor plan item. */
  | { type: "caption"; origin: ShapeMark; start: Pt }
  | { type: "image-move"; origin: ImageMark; start: Pt }
  | { type: "image-resize"; origin: ImageMark; handle: ResizeHandle };

const DEFAULT_BOX = { widthPt: 96, heightPt: 60 };

/** Drawn in a wall, or a wall itself: its lengths are written while it is dragged. */
const isBuilt = (shape: ShapeMark) => ["wall", "door", "window"].includes(shape.shape);

/** Remembers where a wall was clicked: a new corner goes there. */
function noteSpot(wall: ShapeMark, p: Pt): void {
  const [a, b] = endsOf(wall);
  const share = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (wall.widthPt * wall.widthPt);
  useSessionStore.getState().setWallSpot({ id: wall.id, share: Math.max(0, Math.min(1, share)) });
}

export function useShapeGestures({
  project,
  onScript,
  pageNum,
  width,
  selectedId,
  selectedIds = [],
  snapDegrees,
  guides,
}: {
  /** The project as this page sees it. */
  project: Project;
  onScript: boolean;
  pageNum: number;
  width: number;
  selectedId: string | undefined;
  /** Every selected mark. */
  selectedIds?: string[];
  snapDegrees: number | null | undefined;
  guides: AlignGuides;
}) {
  const page = useShapePage({ project, pageNum, width, selectedId, snapDegrees });
  const { widthPt, heightPt, k, clickPt, reachPt, wallReach, turnGap, shapes, walls, imageBox, selected, selectedImage, activeTool, found, scale, onFrame, isTied, toPt, snapFrom } = page;
  const hits = shapeHits(page);
  const shapeKind = useSessionStore((s) => s.shapeKind);
  const linkedShotId = useSessionStore((s) => (onScript && s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const ink = useSessionStore((s) => s.ink);
  const showSizes = useSessionStore((s) => s.showSizes);

  const dragRef = useRef<ShapeDrag | null>(null);
  /** The same marks as the `before` of the drag, while there is one. */
  const [dragFrom, setDragFrom] = useState<Mark[] | null>(null);
  /** Where the box being drawn ends, after lining up. */
  const drawEnd = useRef<Pt | null>(null);
  /** The box being drawn. */
  const [preview, setPreview] = useState<ShapeMark | null>(null);
  /** Ids for the side walls of a part being pushed out, the same all through a drag. */
  const sideIds = useRef<string[]>([]);
  /** The item being named in place, and the wall whose length is being typed. */
  const [naming, setNaming] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  /** Where along the edge of a light's circle its handle is, in radians. It comes along with the pointer. */
  const [edgeAngle, setEdgeAngle] = useState(Math.PI / 2);

  /** The selected wall, when it can be pushed and cut. */
  const wall = selected?.shape === "wall" && !selected.locked ? selected : null;

  /* ---------- lining up ---------- */

  /** A point pulled into line with other marks, and the guides for it. */
  const lineUp = (p: Pt, moving: string[], e: ReactPointerEvent, along: { x: boolean; y: boolean } = { x: true, y: true }): Pt => {
    const by = guides.snap(pointBox(p), moving, e);
    const to = { x: along.x ? p.x + by.dx : p.x, y: along.y ? p.y + by.dy : p.y };
    guides.show(pointBox(to));
    return to;
  };
  /** Where a dragged shape or image lands: where the pointer took it, pulled into line. */
  const dropAt = <M extends ShapeMark | ImageMark>(origin: M, start: Pt, p: Pt, e: ReactPointerEvent): M => {
    const to = { ...origin, x: origin.x + p.x - start.x, y: origin.y + p.y - start.y };
    const box = markBounds(project, to);
    const by = guides.snap(box, [origin.id], e);
    guides.show(shiftBox(box, by));
    return { ...to, x: to.x + by.dx, y: to.y + by.dy };
  };

  /* ---------- the tools that draw ---------- */

  const drawnShape = (box: ShapeBox, kind: string, freehand = false): ShapeMark => {
    const shape = newShape(project, pageNum, box, kind, linkedShotId);
    return onFrame ? inkShape(shape, ink, freehand) : shape;
  };
  // When the Pen last finished a path or added a point, so the rest of a double-click changes nothing more.
  const settledAt = useRef(0);
  const color = (linkedShotId && edits.findShot(project, linkedShotId)?.shot.color) || project.settings.general.newShotColor;
  const pen = usePathDrawing(page, { drawnShape, color, settledAt });
  const points = usePathPoints(page, { penDown: pen.drawing, settledAt, lineUp });
  const plan = usePlanDrawing(page, hits);

  // The hint under the script follows what is being drawn point by point.
  const placed = pen.placed || plan.placed;
  useEffect(() => {
    if (!placed) return;
    useSessionStore.getState().setPathDrawing(placed);
    return () => useSessionStore.getState().setPathDrawing(0);
  }, [placed]);

  const drawKind = activeTool === "push" || activeTool === "pull" ? activeTool : shapeKind;
  /** The box of a camera move has the shape of the frame. */
  const moveBox = isMoveBox({ shape: drawKind });
  const drawnBox = (a: Pt, b: Pt, even: boolean) => boxFrom(a, b, even || moveBox, moveBox ? widthPt / heightPt : 1);

  /** Shape tool: starts drawing a box. */
  const startDraw = (n: Pt, e: ReactPointerEvent) => {
    dragRef.current = { type: "draw", start: toPt(n) };
    drawEnd.current = null;
    setPreview(null);
    capture(e);
  };
  const finishDraw = (a: Pt, b: Pt, even: boolean) => {
    let box = drawnBox(a, b, even);
    if (box.widthPt < MIN_SHAPE_PT && box.heightPt < MIN_SHAPE_PT) {
      // A click makes a shape of the usual size centered on the pointer.
      const usual = moveBox ? { widthPt: widthPt / 2, heightPt: heightPt / 2 } : DEFAULT_BOX;
      box = { x: a.x - usual.widthPt / 2, y: a.y - usual.heightPt / 2, ...usual };
    }
    box.widthPt = Math.max(MIN_SHAPE_PT, box.widthPt);
    box.heightPt = Math.max(MIN_SHAPE_PT, box.heightPt);
    const shape = drawnShape(box, drawKind);
    breakUndoGroup();
    applyDrawing(edits.addMarks([shape]));
    breakUndoGroup();
    useSessionStore.getState().select("mark", shape.id);
  };

  /** Pen tool: works on the selected path between paths, and otherwise draws one. */
  const pathDown = (n: Pt, e: ReactPointerEvent) => {
    if (pen.isOpen() || !points.press(n, e)) pen.press(n, e);
  };

  /* ---------- grabbing what is there ---------- */

  const grab = (drag: ShapeDrag, e: ReactPointerEvent): true => {
    breakUndoGroup();
    dragRef.current = drag;
    if ("before" in drag && drag.before) setDragFrom(drag.before);
    capture(e);
    return true;
  };
  const startWallDrag = (origin: ShapeMark, start: Pt, e: ReactPointerEvent) => {
    sideIds.current = [newId(), newId()];
    return grab({ type: "move", origin, start, before: project.marks }, e);
  };

  const angleFrom = (shape: ShapeMark, p: Pt) => Math.atan2(p.y - shapeCenter(shape).y, p.x - shapeCenter(shape).x);
  /** A light's circle can be held anywhere along its edge. */
  const isOnEdge = (shape: ShapeMark, p: Pt) => Math.abs(apart(p, shapeCenter(shape)) - (radiusOf(shape) ?? Infinity)) <= reachPt;

  const grabPlanHandle = (shape: ShapeMark, p: Pt, e: ReactPointerEvent): boolean => {
    if (isTied(shape)) return false;
    const before = isBuilt(shape) ? project.marks : undefined;
    const near = planHandles(shape, turnGap)
      .filter((h) => h.handle.kind !== "radius")
      .map((h) => ({ ...h, far: apart(h.at, p) }))
      .filter((h) => h.far <= reachPt)
      .sort((a, b) => a.far - b.far)[0];
    if (near) return grab(near.handle.kind === "turn" ? { type: "rotate", origin: shape, before } : { type: "plan-handle", origin: shape, handle: near.handle, before }, e);
    if (isOnEdge(shape, p)) return grab({ type: "plan-handle", origin: shape, handle: { kind: "radius" } }, e);
    return shape === wall && hasPush(wall, k) && apart(shapeCenter(wall), p) <= reachPt && startWallDrag(wall, p, e);
  };

  /** Select tool, before lines and notes: grabs a handle of the selected shape. */
  const grabHandle = (n: Pt, e: ReactPointerEvent): boolean => {
    const p = toPt(n);
    // Locked in place: no resizing, rotating or moving corners.
    if (selected?.locked) return false;
    if (!selected) {
      const hit = selectedImage && !selectedImage.locked && cornerHandles(imageBox(selectedImage)).find((h) => apart(h.at, p) <= reachPt);
      return !!hit && grab({ type: "image-resize", origin: selectedImage, handle: hit.handle }, e);
    }
    // A path's own points and curve handles come before its box handles.
    if (points.grab(n, e)) return true;
    if (points.stopIndex !== null) {
      const spot = turnSpot(positionsOf(selected)[points.stopIndex + 1]!, turnGap);
      return !!spot && apart(spot, p) <= reachPt && grab({ type: "stop-turn", origin: selected, index: points.stopIndex }, e);
    }
    if (ownHandles(selected)) return grabPlanHandle(selected, p, e);
    const hit = shapeHandles(selected, turnGap).find((h) => apart(h.at, p) <= reachPt);
    return !!hit && grab(hit.handle.kind === "rotate" ? { type: "rotate", origin: selected } : { type: "resize", origin: selected, handle: hit.handle }, e);
  };

  /** Select tool, after lines and notes: picks the top shape under the pointer and starts moving it. */
  const grabShape = (n: Pt, e: ReactPointerEvent): boolean => {
    const p = toPt(n);
    const named = hits.captionAt(p);
    const hit = named ?? hits.topAt(p);
    if (!hit) return false;
    useSessionStore.getState().select("mark", hit.id);
    if (named) return named.locked || grab({ type: "caption", origin: named, start: p }, e);
    if (hit.kind === "image") return hit.locked || grab({ type: "image-move", origin: hit, start: p }, e);
    if (hit.shape === "wall") noteSpot(hit, p);
    // Each position of an item moves by itself.
    const stop = hitsShape(hit, p, 0) ? -1 : stopAt(hit, p, 0);
    if (stop >= 0) pickPoint(hit, stop);
    // An arrow between two items goes where they go.
    const ties = tiedItems(shapes, hit);
    if (hit.locked || isTied(hit) || (ties.from && ties.to)) return true;
    if (hit.shape === "wall") return startWallDrag(hit, p, e);
    const before = isBuilt(hit) ? project.marks : undefined;
    return grab(stop >= 0 ? { type: "stop", origin: hit, index: stop, start: p, before } : { type: "move", origin: hit, start: p, before }, e);
  };

  /* ---------- dragging ---------- */

  /** A corner of a wall: every wall that meets there comes along, or with Alt only this one. */
  const dragCorner = (origin: ShapeMark, handle: Extract<PlanHandle, { kind: "end" }>, before: Mark[], p: Pt, e: ReactPointerEvent) => {
    const all = before.filter(isWall);
    const ends = endsOf(origin);
    const at = ends[handle.index];
    const met = e.altKey ? [] : meetingAt(all, origin, at).filter((m) => m.corner && !m.wall.locked).map((m) => m.wall.id);
    const still = all.filter((one) => one.id !== origin.id && !met.includes(one.id));
    const other = ends[1 - handle.index]!;
    let to = ontoWall(still, "wall", p, wallReach);
    if (to) plan.clearLevels();
    else {
      // What the walls at this corner have at their far ends is worth lining up with too.
      const level = all.flatMap(endsOf).filter((q) => apart(q, at) > wallReach);
      to = plan.lineUpWith(met.length && !e.shiftKey ? lineUpCorner(level, p, plan.levelReach(e)) : lineUpLength(still, other, snapFrom(other, p, e.shiftKey), plan.levelReach(e)));
    }
    applyDrawing(carryingFrom(before, edits.replaceMark(dragPlanHandle(origin, handle, to, turnGap)), { walls: !e.altKey }));
  };
  /** An end of a movement arrow: let go on an item it is tied there, and pulled away it is free. */
  const dragArrowEnd = (origin: ShapeMark, handle: Extract<PlanHandle, { kind: "end" }>, p: Pt, shift: boolean) => {
    const [end, far] = handle.index === 0 ? (["from", "to"] as const) : (["to", "from"] as const);
    const ties: NonNullable<PlanInfo["ties"]> = { ...origin.plan?.ties };
    delete ties[end];
    const item = plan.tieAt(p, ties[far]);
    plan.showRings(item ? [item] : []);
    const to = item ? p : snapFrom(endsOf(origin)[1 - handle.index], p, shift);
    replace(withTies(dragPlanHandle(origin, handle, to, turnGap), { ...ties, ...(item ? { [end]: item.id } : {}) }));
  };
  const dragPlan = ({ origin, handle, before }: Extract<ShapeDrag, { type: "plan-handle" }>, p: Pt, e: ReactPointerEvent) => {
    if (handle.kind === "end" && origin.shape === "wall" && before) return dragCorner(origin, handle, before, p, e);
    if (handle.kind === "end" && origin.shape === "move") return dragArrowEnd(origin, handle, p, e.shiftKey);
    if (handle.kind === "radius") setEdgeAngle(angleFrom(origin, p));
    const to = handle.kind === "end" ? (ontoWall(shapes, origin.shape, p, wallReach, origin.id) ?? snapFrom(endsOf(origin)[1 - handle.index], p, e.shiftKey)) : p;
    replace(dragPlanHandle(origin, handle, to, turnGap));
  };
  const dragWhole = ({ origin, start, before }: Extract<ShapeDrag, { type: "move" }>, p: Pt, e: ReactPointerEvent) => {
    const by = { x: p.x - start.x, y: p.y - start.y };
    if (origin.shape === "wall" && before) {
      const push = !e.altKey && isJoined(before, origin) ? pushWall(before, origin, by, { reach: plan.levelReach(e), how: "drag", ids: sideIds.current }) : null;
      applyDrawing(carryingFrom(before, replaceWalls(push?.walls ?? [dropAt(origin, start, p, e)]), { walls: !e.altKey, still: push?.still }));
      return;
    }
    if (origin.shape === "door" || origin.shape === "window") {
      // Along its wall, or into another. Away from them all it is free.
      const c = shapeCenter(origin);
      const inWall = alongWall(shapes, origin, { x: c.x + by.x, y: c.y + by.y }, wallReach);
      if (inWall !== origin) {
        guides.clear();
        return replace(inWall);
      }
    }
    replace(dropAt(origin, start, p, e));
  };
  const turnedTo = (shape: ShapeMark, p: Pt, shift: boolean) => rotationToward(shape, p, shift ? 15 : (snapDegrees ?? undefined));

  const dragTo = (drag: ShapeDrag, p: Pt, e: ReactPointerEvent) => {
    switch (drag.type) {
      case "draw":
        drawEnd.current = e.shiftKey || moveBox ? p : lineUp(p, [], e);
        return setPreview(drawnShape(drawnBox(drag.start, drawEnd.current, e.shiftKey), drawKind));
      case "move":
        return dragWhole(drag, p, e);
      case "resize": {
        // Only a straight, freely sized box has edges that follow the pointer exactly.
        const { origin, handle } = drag;
        const even = e.shiftKey || isMoveBox(origin);
        const free = !even && origin.rotation % 360 === 0;
        return replace(resizeShape(origin, handle, free ? lineUp(p, [origin.id], e, { x: handle.sx !== 0, y: handle.sy !== 0 }) : p, even));
      }
      case "rotate":
        return replace({ ...drag.origin, rotation: turnedTo(drag.origin, p, e.shiftKey) });
      case "plan-handle":
        return dragPlan(drag, p, e);
      case "stop": {
        const stop = drag.origin.plan!.stops![drag.index]!;
        return replace(withStop(drag.origin, drag.index, { x: stop.x + p.x - drag.start.x, y: stop.y + p.y - drag.start.y }));
      }
      case "stop-turn":
        return replace(withStop(drag.origin, drag.index, { rotation: turnedTo(positionsOf(drag.origin)[drag.index + 1]!, p, e.shiftKey) }));
      case "caption": {
        // A click that wobbles a little leaves it where it is.
        if (shapes.includes(drag.origin) && apart(p, drag.start) < DRAG_PX / k) return;
        const { caption } = drag.origin.plan!;
        const offset = { x: Math.round((caption?.offset?.x ?? 0) + p.x - drag.start.x), y: Math.round((caption?.offset?.y ?? 0) + p.y - drag.start.y) };
        return replace({ ...drag.origin, plan: { ...drag.origin.plan, caption: { ...caption, offset } } });
      }
      case "image-move":
        return replace(dropAt(drag.origin, drag.start, p, e));
      case "image-resize": {
        const box = resizeShape(imageBox(drag.origin), drag.handle, p, true);
        return replace({ ...drag.origin, x: box.x, y: box.y, widthPt: box.widthPt });
      }
    }
  };

  /** Returns true when a shape gesture used the event. */
  const move = (n: Pt, e: ReactPointerEvent): boolean => {
    if (pen.move(n, e) || points.move(n, e)) return true;
    const p = toPt(n);
    if (dragRef.current) {
      dragTo(dragRef.current, p, e);
      return true;
    }
    if (plan.move(n, e)) return true;
    if (selected && points.stopIndex === null && isOnEdge(selected, p)) setEdgeAngle(angleFrom(selected, p));
    return false;
  };

  const letGo = () => {
    dragRef.current = null;
    setPreview(null);
    setDragFrom(null);
    plan.showRings([]);
    plan.clearLevels();
  };
  const up = (n: Pt, e: ReactPointerEvent): boolean => {
    if (pen.up() || points.up() || plan.up(n, e)) return true;
    const drag = dragRef.current;
    if (!drag) return false;
    letGo();
    if (drag.type === "draw") finishDraw(drag.start, drawEnd.current ?? toPt(n), e.shiftKey);
    else {
      if ("before" in drag && drag.before && drag.origin.shape === "wall" && drawing().marks !== drag.before) commands.settleWalls(drag.before, drag.origin.id);
      breakUndoGroup();
    }
    return true;
  };
  /** Drops a gesture in progress without finishing it (a pinch took over). The caller puts the project back. */
  const cancel = () => {
    pen.cancel();
    points.cancel();
    plan.cancel();
    letGo();
  };

  /* ---------- double-click and right-click ---------- */

  /** Select tool, or the Pen between paths: a corner in a wall, the name of an item, or a point of a path. */
  const doubleClick = (n: Pt): boolean => {
    const p = toPt(n);
    if (activeTool === "select") {
      if (wall && hitsShape(wall, p, clickPt) && !endsOf(wall).some((q) => apart(q, p) <= reachPt)) {
        commands.addCorner(wall.id, p);
        return true;
      }
      const item = hits.captionAt(p) ?? hits.topAt(p);
      if (item?.kind === "shape" && item.plan && canMoveOn(item.shape) && !item.locked) {
        setNaming(item.id);
        return true;
      }
    }
    return points.doubleClick(n);
  };

  /** Right-click entries for the corner, position or point under the pointer. */
  const pathMenu = (id: string, n: Pt): ContextMenuItem[] => {
    const shape = shapes.find((s) => s.id === id);
    if (!shape || shape.locked) return [];
    const p = toPt(n);
    if (shape.shape === "wall") {
      const near = Math.max(wallReach, shape.heightPt);
      return [
        cornerNear(project.marks, shape, p, near)
          ? { label: "Remove this corner", onSelect: () => commands.takeOutCorner(id, p, near) }
          : { label: "Add a corner here", onSelect: () => commands.addCorner(id, p) },
        "separator",
      ];
    }
    const stop = hitsShape(shape, p, 0) ? -1 : stopAt(shape, p, 0);
    if (stop < 0) return points.menu(shape, p);
    pickPoint(shape, stop);
    return [{ label: `Remove position ${stop + 2}`, onSelect: () => removeStop(shape, stop) }, "separator"];
  };

  /* ---------- what is written on a plan ---------- */

  const picked = selected && !dragFrom && plan.drawnWalls.length === 0 && activeTool === "select" ? selected : null;
  const isOpening = plan.preview?.shape === "door" || plan.preview?.shape === "window";
  const labels = scale
    ? planLengths({ marks: project.marks, walls, drawn: plan.drawnWalls, opening: isOpening ? plan.preview : (picked ?? (dragFrom ? selected : null)), picked, before: dragFrom, all: showSizes, onPick: setTyping })
    : [];
  const typed = typing ? labels.find((label) => label.id === typing && label.onPick) : undefined;
  const sizeInput: ReactNode = scale && typed ? <SizeInput key={typed.id} label={typed} scale={scale} k={k} onSet={(pt) => commands.setWallLength(typed.id, pt)} onClose={() => setTyping(null)} /> : null;

  const named = naming ? shapes.find((shape) => shape.id === naming) : undefined;
  const nameAt = named && shapeCenter(positionsOf(named)[named === selected && points.stopIndex !== null ? points.stopIndex + 1 : 0]!);
  const namesFor = (shape: ShapeMark): string[] => {
    if (shape.shape === "actor") return [...new Set([...commands.castForPlan(project), ...suggestionsFor(project, "cast", {})])];
    return shape.shape === "camera" ? (found?.setup.defaults.cameras ?? []).flatMap((row) => row.name || []) : [];
  };
  const nameInput: ReactNode = named && nameAt ? (
    <NameInput
      key={named.id}
      at={{ x: nameAt.x * k, y: nameAt.y * k }}
      name={named.plan?.label ?? ""}
      choices={namesFor(named)}
      onSet={(name) => commands.nameItem(named.id, name)}
      onClose={() => setNaming(null)}
    />
  ) : null;

  const edgeAt = (shape: ShapeMark) => ({ x: shapeCenter(shape).x + Math.cos(edgeAngle) * radiusOf(shape)!, y: shapeCenter(shape).y + Math.sin(edgeAngle) * radiusOf(shape)! });

  return {
    startDraw,
    startPlan: plan.start,
    startFreehand: pen.startFreehand,
    pathDown,
    finishPath: pen.finish,
    drawingPath: pen.isOpen,
    grabHandle,
    grabShape,
    move,
    up,
    cancel,
    leave: plan.leave,
    doubleClick,
    pathMenu,

    /** The top shape under a normalized page point, if any. */
    shapeAt: (n: Pt, level?: number): { id: string } | null => hits.captionAt(toPt(n), level) ?? hits.topAt(toPt(n), level) ?? null,
    erasableAt: (n: Pt) => hits.erasableAt(toPt(n)),
    shapesInBox: hits.inBox,

    /* Layers, from the back to the front. */
    pictureLayer: <PictureLayer page={page} />,
    highlightLayer: <HighlightLayer page={page} preview={preview} />,
    ghostLayer: <GhostLayer page={page} />,
    shapesAt: (level: number) => <ShapeLevel page={page} level={level} />,
    /** What is being drawn right now, over everything. */
    drawingLayer: (
      <g className="shape-layer">
        {preview && !isHighlight(preview) && (
          <g opacity={0.7}>
            <ShapeGraphic project={project} shape={preview} k={k} />
          </g>
        )}
        {plan.layer}
        {pen.layer}
      </g>
    ),
    handlesLayer: <SelectionHandles page={page} selectedIds={selectedIds} hits={hits} points={points} edgeAt={edgeAt} still={!dragFrom} />,
    sizesLayer: scale && labels.length > 0 ? <SizeLabels labels={labels.filter((label) => label.id !== typing)} scale={scale} k={k} /> : null,
    sizeInput: nameInput ?? sizeInput,
    naming: !!named,
  };
}
