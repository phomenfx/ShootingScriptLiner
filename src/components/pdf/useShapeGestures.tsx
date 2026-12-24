/*
 * Box shapes on one script page: drawing them, and the select tool's move,
 * resize and rotate handles. The page layer calls into this before and after
 * its own line and note handling, so lines and notes stay on top.
 */
import { touchScale } from "../../lib/touch";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { newId } from "../../lib/ids";
import { renderLineCap } from "../../lib/lineCaps";
import {
  hitsShape,
  MAX_CORNER_HANDLES,
  moveCorner,
  pagePath,
  isShapeShown,
  MIN_SHAPE_PT,
  outlineStrands,
  resizeShape,
  rotationToward,
  shapeCenter,
  shapeColor,
  shapeFill,
  shapeHandles,
  shapeHalo,
  shapeHasStroke,
  shapeOutline,
  stampScalePercent,
  stampTip,
  withPagePath,
  type ShapeHandle,
} from "../../lib/shapeGeometry";
import {
  addPointOn,
  drawnPath,
  fitStroke,
  handlesAt,
  moveHandle,
  nearestOnPath,
  pointKind,
  pullHandles,
  removePoint,
  setPointKind,
  type HandleSide,
  type PathLine,
} from "../../lib/pathPoints";
import { POINT_KINDS } from "../../lib/pointKinds";
import { isTyping } from "../../hooks/useGlobalShortcuts";
import type { ContextMenuItem } from "../ContextMenu";
import * as commands from "../../commands";
import * as edits from "../../model/edits";
import type { ImageMark, PathPoint, Project, ShapeMark } from "../../model/types";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import { shiftBox } from "../../model/arrange";
import { imageHeightPt, markBounds } from "../../lib/markBounds";
import { levelOf, stackOrder } from "../../model/stacking";
import { pointBox, type AlignGuides } from "./useAlignGuides";
import { useAssetStore } from "../../lib/assetStore";
import type { LineCap } from "../../types/annotations";

type Pt = { x: number; y: number };

type ShapeDrag =
  | { type: "draw"; start: Pt }
  | { type: "move"; origin: ShapeMark; start: Pt }
  | { type: "resize"; origin: ShapeMark; handle: Extract<ShapeHandle, { kind: "resize" }> }
  | { type: "rotate"; origin: ShapeMark }
  | { type: "corner"; origin: ShapeMark; index: number }
  | { type: "handle"; origin: ShapeMark; index: number; side: HandleSide }
  | { type: "pull"; origin: ShapeMark; index: number }
  | { type: "image-move"; origin: ImageMark; start: Pt }
  | { type: "image-resize"; origin: ImageMark; handle: Extract<ShapeHandle, { kind: "resize" }> };

/** Handle size in screen pixels: bigger on touch screens. */
const HANDLE_PX = 5 * touchScale();
const ROTATE_GAP_PX = 22;
/** Clicking this close to the first point closes a path. */
const CLOSE_PX = 7 * touchScale();
/** The pointer has to move this far (screen pixels) before a click turns into a drag. */
const DRAG_PX = 4 * touchScale();
/** How closely a freehand stroke is followed when it becomes curves, in screen pixels: zoom in for finer detail. */
const FREEHAND_FIT_PX = 2;
const DEFAULT_BOX = { widthPt: 96, heightPt: 60 };
const HIGHLIGHT_COLOR = "#FFE14D";

/** A new shape of the chosen kind, linked to the selected shot when there is one. */
function newShape(project: Project, page: number, box: { x: number; y: number; widthPt: number; heightPt: number }, kind: string, shotId?: string): ShapeMark {
  const d = project.settings.markDefaults.shape;
  const shape: ShapeMark = { id: newId(), kind: "shape", page, shape: kind, ...box, rotation: 0 };
  if (d.stroke) shape.stroke = { ...d.stroke };
  if (d.fill) shape.fill = { ...d.fill };
  if (d.outline) shape.outline = { ...d.outline };
  if (kind === "polygon") shape.sides = 6;
  if (kind === "star") {
    shape.points = 5;
    shape.innerDepthPct = 50;
  }
  if (kind === "stamp") {
    shape.stamp = "arrow";
    shape.fill = { opacityPct: 100 };
  }
  if (kind === "highlight") {
    shape.color = d.highlightColor ?? HIGHLIGHT_COLOR;
    // Full strength: the highlight layer multiplies, so the text shows through like a highlighter.
    shape.fill = { opacityPct: 100 };
  } else if (shotId && edits.findShot(project, shotId)) shape.shotId = shotId;
  else shape.color = project.settings.general.newShotColor;
  return shape;
}

/** SVG for one shape, in page pixels at `k` pixels per point. */
export function ShapeGraphic({ project, shape, k }: { project: Project; shape: ShapeMark; k: number }) {
  const color = shapeColor(project, shape);
  if (shape.shape === "stamp") {
    const ending = { cap: (shape.stamp ?? "arrow") as LineCap, scalePercent: stampScalePercent(shape), filled: !!shape.fill };
    const widthPt = shape.stroke?.widthPt ?? 2;
    const angle = (shape.rotation * Math.PI) / 180;
    const cap = renderLineCap(ending, color, widthPt * k, angle, false, k);
    const halo = shapeHalo(shape);
    // The ending drawn again underneath, in the outline color and thicker.
    const under = halo ? renderLineCap(ending, halo.color, (widthPt + (halo.widthPt * 2.5)) * k, angle, false, k) : null;
    const tip = stampTip(shape);
    return cap ? (
      <g transform={`translate(${tip.x * k}, ${tip.y * k})`}>
        {under?.elements}
        {cap.elements}
      </g>
    ) : null;
  }
  const outline = shapeOutline(shape);
  if (!outline) return null;
  const fill = shapeFill(project, shape);
  const points = outline.points.map((p) => `${p.x * k},${p.y * k}`).join(" ");
  const stroke = shapeHasStroke(shape) ? shape.stroke! : null;
  const halo = shapeHalo(shape);
  const strands = stroke ? outlineStrands(outline, stroke) : [];
  const drawStrands = (ink: string, extraPt: number, key: string) =>
    strands.map((strand, index) => (
      <polyline
        key={`${key}-${index}`}
        points={strand.points.map((p) => `${p.x * k},${p.y * k}`).join(" ")}
        fill="none"
        stroke={ink}
        strokeWidth={(strand.widthPt + extraPt) * k}
        strokeDasharray={strand.dash?.map((part) => part * k).join(" ")}
        strokeOpacity={strand.opacity}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    ));
  return (
    <g>
      {/* A fill with no stroke still gets its outline around the edge. */}
      {halo && !stroke && fill && outline.closed && (
        <polygon points={points} fill="none" stroke={halo.color} strokeWidth={halo.widthPt * 2 * k} strokeLinejoin="round" />
      )}
      {fill && outline.closed && <polygon points={points} fill={fill.color} fillOpacity={fill.opacity} stroke="none" />}
      {halo && drawStrands(halo.color, halo.widthPt * 2, "halo")}
      {drawStrands(color, 0, "stroke")}
    </g>
  );
}

/** A point's curve handles: a line out to a dot on each side. */
function CurveHandles({ at, handles, k }: { at: Pt; handles: { in?: Pt; out?: Pt }; k: number }) {
  return (
    <>
      {[handles.in, handles.out].map(
        (h, i) =>
          h && (
            <g key={i}>
              <line x1={at.x * k} y1={at.y * k} x2={h.x * k} y2={h.y * k} stroke="#ff9f1c" strokeWidth={1.25} />
              <circle cx={h.x * k} cy={h.y * k} r={HANDLE_PX - 1} fill="#ffffff" stroke="#ff9f1c" strokeWidth={1.5} />
            </g>
          )
      )}
    </>
  );
}

export function useShapeGestures({
  pageNum,
  width,
  selectedId,
  selectedIds = [],
  snapDegrees,
  guides,
}: {
  pageNum: number;
  width: number;
  selectedId: string | undefined;
  /** Every selected mark; with several, each selected shape gets a dashed box. */
  selectedIds?: string[];
  snapDegrees: number | null | undefined;
  guides: AlignGuides;
}) {
  const project = useProjectStore((s) => s.project);
  const shapeKind = useSessionStore((s) => s.shapeKind);
  // The same click distance as lines (Settings → Interaction).
  const clickPx = usePrefsStore((s) => s.lineHitTolerancePx);
  const linkedShotId = useSessionStore((s) => (s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const page = project.script?.pages[pageNum - 1];
  const widthPt = page?.widthPt ?? 612;
  const heightPt = page?.heightPt ?? 792;
  const k = width / widthPt;
  const shapes = project.marks.filter((m): m is ShapeMark => m.kind === "shape" && m.page === pageNum && isShapeShown(project, m));
  const selected = shapes.find((shape) => shape.id === selectedId) ?? null;

  /* Images: an unrotated box whose height follows the picture's proportions. */
  const urls = useAssetStore((s) => s.urls);
  const images = project.marks.filter((m): m is ImageMark => m.kind === "image" && m.page === pageNum);
  const imageBox = (img: ImageMark): ShapeMark => {
    return { id: img.id, kind: "shape", page: img.page, shape: "rectangle", x: img.x, y: img.y, widthPt: img.widthPt, heightPt: imageHeightPt(project, img), rotation: 0 };
  };
  const selectedImage = images.find((img) => img.id === selectedId) ?? null;
  const replaceImage = (img: ImageMark) => useProjectStore.getState().apply(edits.replaceMark(img));

  const isHighlight = (shape: ShapeMark) => shape.shape === "highlight";
  const dragRef = useRef<ShapeDrag | null>(null);
  /** Where the box being drawn ends, after lining up. */
  const drawEnd = useRef<Pt | null>(null);
  const [preview, setPreview] = useState<ShapeMark | null>(null);

  /** Normalized page point (0–1) to PDF points. */
  const toPt = (n: Pt): Pt => ({ x: n.x * widthPt, y: n.y * heightPt });
  const capture = (e: ReactPointerEvent) => (e.currentTarget as Element).setPointerCapture(e.pointerId);
  const activeTool = useSessionStore((s) => s.activeTool);

  /* ---------- Freehand strokes, and Pen paths: click for points, click-drag for curves ---------- */

  // The path being drawn, in page points, and where the pointer is (the next point).
  const [draft, setDraft] = useState<{ points: PathPoint[]; hover?: Pt } | null>(null);
  // The freehand stroke being drawn.
  const strokeRef = useRef<{ points: Pt[]; straight: boolean } | null>(null);
  const pathRef = useRef<PathPoint[] | null>(null);
  // The point just pressed: dragging pulls its handles out. `closing` finishes the path on release.
  const pullRef = useRef<{ index: number; added: boolean; closing: boolean } | null>(null);

  // When the Pen last finished a path or added a point, so the rest of a double-click changes nothing more.
  const finishedAt = useRef(0);

  const addPath = (points: PathPoint[], closed: boolean) => {
    const blank = newShape(project, pageNum, { x: 0, y: 0, widthPt: 1, heightPt: 1 }, "path", linkedShotId);
    const shape = withPagePath(blank, { points, closed });
    breakUndoGroup();
    useProjectStore.getState().apply(edits.addMarks([shape]));
    breakUndoGroup();
    useSessionStore.getState().select("mark", shape.id);
  };

  /** Snaps the edge from `from` to the usual angles, as lines do (Shift snaps when Snap is off). */
  const snapFrom = (from: Pt | undefined, p: Pt, shift: boolean): Pt => {
    const step = snapDegrees ?? (shift ? 15 : null);
    if (!from || !step) return p;
    const len = Math.hypot(p.x - from.x, p.y - from.y);
    const angle = Math.round((Math.atan2(p.y - from.y, p.x - from.x) * 180) / Math.PI / step) * step * (Math.PI / 180);
    return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
  };

  const finishPath = (closed: boolean) => {
    const points = pathRef.current;
    pathRef.current = null;
    pullRef.current = null;
    setDraft(null);
    if (points) finishedAt.current = Date.now();
    if (points && points.length >= 2) addPath(points, closed && points.length >= 3);
  };

  /** Freehand tool: starts a stroke. */
  const startFreehand = (n: Pt, e: ReactPointerEvent) => {
    const p = toPt(n);
    strokeRef.current = { points: [p], straight: false };
    setDraft({ points: [p] });
    capture(e);
  };

  /** Pen tool: each press adds a point, dragging pulls its handles out, and the first point closes the path. */
  const pathDown = (n: Pt, e: ReactPointerEvent) => {
    const raw = toPt(n);
    const points = pathRef.current;
    // Between paths, the Pen edits the selected one: it moves points and handles, and adds a point where the path is pressed.
    if (!points && grabPoint(n, e)) return;
    if (!points && editable && addPointAt(editable, raw)) {
      const added = useProjectStore.getState().project.marks.find((m) => m.id === editable.id);
      const index = useSessionStore.getState().pathPoint?.index;
      if (added?.kind === "shape" && index !== undefined) dragRef.current = { type: "corner", origin: added, index };
      finishedAt.current = Date.now();
      capture(e);
      return;
    }
    capture(e);
    if (!points) {
      pathRef.current = [raw];
      pullRef.current = { index: 0, added: true, closing: false };
      setDraft({ points: [raw] });
      return;
    }
    const first = points[0]!;
    if (points.length >= 3 && Math.hypot(first.x - raw.x, first.y - raw.y) <= CLOSE_PX / k) {
      pullRef.current = { index: 0, added: false, closing: true };
      setDraft({ points: [...points], hover: first });
      return;
    }
    const last = points[points.length - 1]!;
    const p = snapFrom(last, raw, e.shiftKey);
    // Pressing the last point again (a double-click, or to pull its handles) adds nothing.
    const added = Math.hypot(last.x - raw.x, last.y - raw.y) > DRAG_PX / k;
    if (added) points.push(p);
    pullRef.current = { index: points.length - 1, added, closing: false };
    setDraft({ points: [...points] });
  };

  // Pen keys while drawing: Enter finishes the path open, Escape cancels, Backspace removes the last point.
  useEffect(() => {
    if (!draft || !pathRef.current) return;
    const onKey = (e: KeyboardEvent) => {
      const points = pathRef.current;
      if (!points) return;
      if (e.key === "Enter") finishPath(false);
      else if (e.key === "Escape") {
        pathRef.current = null;
        setDraft(null);
      } else if (e.key === "Backspace" || e.key === "Delete") {
        points.pop();
        if (points.length === 0) {
          pathRef.current = null;
          setDraft(null);
        } else setDraft({ points: [...points], hover: draft.hover });
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // Switching tools drops a path in progress.
  useEffect(() => {
    if (activeTool !== "polygon" && pathRef.current) {
      pathRef.current = null;
      setDraft(null);
    }
  }, [activeTool]);
  const replace = (shape: ShapeMark) => useProjectStore.getState().apply(edits.replaceMark(shape));
  /** Pen paths show a handle on each point, unless they have too many (long strokes from older versions). */
  const cornersShown = (shape: ShapeMark) => shape.shape === "path" && !!shape.path && shape.path.points.length <= MAX_CORNER_HANDLES;

  /* ---------- editing the points of the selected path ---------- */

  const pathPoint = useSessionStore((s) => s.pathPoint);
  const editable = selected && !selected.locked && cornersShown(selected) ? selected : null;
  /** The picked point of the selected path, whose handles show. */
  const activeIndex = editable && pathPoint?.markId === editable.id && pathPoint.index < editable.path!.points.length ? pathPoint.index : null;
  const pickPoint = (shape: ShapeMark, index: number | null) =>
    useSessionStore.getState().setPathPoint(index === null ? null : { markId: shape.id, index });
  /** One undo step on the path of a shape. */
  const editPath = (shape: ShapeMark, edit: (line: PathLine) => PathLine) => {
    breakUndoGroup();
    replace(withPagePath(shape, edit(pagePath(shape))));
    breakUndoGroup();
  };
  const reachPt = (HANDLE_PX + 3) / k;
  const pointAt = (shape: ShapeMark, p: Pt): number => {
    const far = pagePath(shape).points.map((c) => Math.hypot(c.x - p.x, c.y - p.y));
    const near = Math.min(...far);
    return near <= reachPt ? far.indexOf(near) : -1;
  };
  const addPointAt = (shape: ShapeMark, p: Pt): boolean => {
    const spot = nearestOnPath(pagePath(shape), p);
    if (!spot || spot.distance > Math.max(clickPx, HANDLE_PX) / k) return false;
    editPath(shape, (line) => addPointOn(line, spot.span, spot.t));
    pickPoint(shape, spot.span + 1);
    return true;
  };
  const deletePoint = (shape: ShapeMark, index: number) => {
    editPath(shape, (line) => removePoint(line, index));
    pickPoint(shape, null);
  };

  /** Select tool, or the Pen between paths: double-click a point to switch it between sharp and curved, or the path to add a point. */
  const doubleClick = (n: Pt): boolean => {
    if ((activeTool !== "select" && activeTool !== "polygon") || !editable || Date.now() - finishedAt.current < 500) return false;
    const p = toPt(n);
    const index = pointAt(editable, p);
    if (index < 0) return addPointAt(editable, p);
    editPath(editable, (line) => setPointKind(line, index, pointKind(line.points[index]!, line.smooth) === "corner" ? "auto" : "corner"));
    pickPoint(editable, index);
    return true;
  };

  /** Right-click entries for the point or the bit of path under the pointer. */
  const pathMenu = (id: string, n: Pt): ContextMenuItem[] => {
    const shape = shapes.find((s) => s.id === id);
    if (!shape || shape.locked || !cornersShown(shape)) return [];
    const p = toPt(n);
    const index = pointAt(shape, p);
    if (index < 0) {
      const spot = nearestOnPath(pagePath(shape), p);
      if (!spot || spot.distance > Math.max(clickPx, HANDLE_PX) / k) return [];
      return [{ label: "Add point here", onSelect: () => void addPointAt(shape, p) }, "separator"];
    }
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

  // With a point picked, Delete removes that point instead of the shape, and Escape lets go of it.
  useEffect(() => {
    if (!editable || activeIndex === null || draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || (e.target as Element | null)?.closest?.("[role=dialog], [role=menu], [role=grid]")) return;
      const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      if (by) {
        if (e.ctrlKey || e.metaKey || e.altKey || !commands.selectionInView()) return;
        const at = pagePath(editable).points[activeIndex]!;
        const step = e.shiftKey ? 10 : 1;
        commands.nudgeStep(`${editable.id}/${activeIndex}`);
        replace(moveCorner(editable, activeIndex, { x: at.x + by[0] * step, y: at.y + by[1] * step }));
      } else if (e.key === "Escape") pickPoint(editable, null);
      else if ((e.key === "Delete" || e.key === "Backspace") && editable.path!.points.length > 2) deletePoint(editable, activeIndex);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const boxFrom = (a: Pt, b: Pt, square: boolean) => {
    let w = b.x - a.x;
    let h = b.y - a.y;
    if (square) {
      const side = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * side;
      h = Math.sign(h || 1) * side;
    }
    return { x: Math.min(a.x, a.x + w), y: Math.min(a.y, a.y + h), widthPt: Math.abs(w), heightPt: Math.abs(h) };
  };

  /** Shape tool: starts drawing a box. */
  const startDraw = (n: Pt, e: ReactPointerEvent) => {
    dragRef.current = { type: "draw", start: toPt(n) };
    drawEnd.current = null;
    setPreview(null);
    capture(e);
  };

  /** Grabs a point of the selected path, or a curve handle of the picked point. */
  const grabPoint = (n: Pt, e: ReactPointerEvent): boolean => {
    if (!editable) return false;
    const p = toPt(n);
    const index = pointAt(editable, p);
    if (index >= 0) {
      pickPoint(editable, index);
      // Alt-drag pulls fresh handles out of the point.
      dragRef.current = { type: e.altKey ? "pull" : "corner", origin: editable, index };
    } else {
      const handles: { in?: Pt; out?: Pt } = activeIndex === null ? {} : handlesAt(pagePath(editable), activeIndex);
      const side = (["out", "in"] as const).find((s) => handles[s] && Math.hypot(handles[s]!.x - p.x, handles[s]!.y - p.y) <= reachPt);
      if (activeIndex === null || !side) return false;
      dragRef.current = { type: "handle", origin: editable, index: activeIndex, side };
    }
    breakUndoGroup();
    capture(e);
    return true;
  };

  /** Select tool, before lines and notes: grabs a handle of the selected shape. */
  const grabHandle = (n: Pt, e: ReactPointerEvent): boolean => {
    // Locked in place: no resizing, rotating or moving corners.
    if (selected?.locked || (!selected && selectedImage?.locked)) return false;
    if (!selected && selectedImage) {
      // Images resize from their corners only, keeping their proportions.
      const p = toPt(n);
      const reach = (HANDLE_PX + 3) / k;
      const hit = shapeHandles(imageBox(selectedImage), 0).find(
        (h) => h.handle.kind === "resize" && h.handle.sx !== 0 && h.handle.sy !== 0 && Math.hypot(h.at.x - p.x, h.at.y - p.y) <= reach
      );
      if (!hit || hit.handle.kind !== "resize") return false;
      breakUndoGroup();
      dragRef.current = { type: "image-resize", origin: selectedImage, handle: hit.handle };
      capture(e);
      return true;
    }
    if (!selected) return false;
    const p = toPt(n);
    const reach = (HANDLE_PX + 3) / k;
    // A path's own points and curve handles come before its box handles.
    if (grabPoint(n, e)) return true;
    const hit = shapeHandles(selected, ROTATE_GAP_PX / k).find((h) => Math.hypot(h.at.x - p.x, h.at.y - p.y) <= reach);
    if (!hit) return false;
    breakUndoGroup();
    dragRef.current = hit.handle.kind === "rotate" ? { type: "rotate", origin: selected } : { type: "resize", origin: selected, handle: hit.handle };
    capture(e);
    return true;
  };

  /** The front shape or image at a page point, on one level or any. Highlights lie under everything, so they come last. */
  const topAt = (p: Pt, level?: number): ShapeMark | ImageMark | undefined => {
    const stack = stackOrder([...images, ...shapes.filter((s) => !isHighlight(s))]).reverse() as (ShapeMark | ImageMark)[];
    const hit = stack.find((m) => (level === undefined || levelOf(m) === level) && (m.kind === "image" ? hitsShape(imageBox(m), p, 0) : hitsShape(m, p, clickPx / k)));
    return hit ?? (level === undefined ? (stackOrder(shapes.filter(isHighlight)).reverse() as ShapeMark[]).find((s) => hitsShape(s, p, clickPx / k)) : undefined);
  };

  /** Select tool, after lines and notes: picks the top shape under the pointer and starts moving it. */
  const grabShape = (n: Pt, e: ReactPointerEvent): boolean => {
    const p = toPt(n);
    const hit = topAt(p);
    if (!hit) return false;
    if (hit.kind === "image") {
      const img = hit;
      useSessionStore.getState().select("mark", img.id);
      if (img.locked) return true;
      breakUndoGroup();
      dragRef.current = { type: "image-move", origin: img, start: p };
      capture(e);
      return true;
    }
    useSessionStore.getState().select("mark", hit.id);
    if (hit.locked) return true;
    breakUndoGroup();
    dragRef.current = { type: "move", origin: hit, start: p };
    capture(e);
    return true;
  };

  /** Shapes whose box touches a box given in page points. */
  const shapesInBox = (a: Pt, b: Pt): string[] =>
    [...shapes, ...images.map(imageBox)]
      .filter((shape) => {
        const corners = shapeHandles(shape, 0).filter((h) => h.handle.kind === "resize").map((h) => h.at);
        const xs = corners.map((c) => c.x);
        const ys = corners.map((c) => c.y);
        return Math.min(...xs) <= b.x && Math.max(...xs) >= a.x && Math.min(...ys) <= b.y && Math.max(...ys) >= a.y;
      })
      .map((shape) => shape.id);

  /** The top shape under a normalized page point, if any. */
  const shapeAt = (n: Pt, level?: number): { id: string } | null => topAt(toPt(n), level) ?? null;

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

  /** Returns true when a shape gesture used the event. */
  const move = (n: Pt, e: ReactPointerEvent): boolean => {
    const pen = strokeRef.current;
    if (pen) {
      const p = toPt(n);
      const last = pen.points[pen.points.length - 1]!;
      if (e.shiftKey) {
        // Shift draws a straight segment: the last point follows the pointer.
        if (!pen.straight) pen.points.push(p);
        else pen.points[pen.points.length - 1] = p;
        pen.straight = true;
      } else {
        pen.straight = false;
        if (Math.hypot(p.x - last.x, p.y - last.y) >= 1 / k) pen.points.push(p);
      }
      setDraft({ points: [...pen.points] });
      return true;
    }
    const points = pathRef.current;
    if (points) {
      const pull = pullRef.current;
      if (!pull) {
        setDraft({ points: [...points], hover: snapFrom(points[points.length - 1], toPt(n), e.shiftKey) });
        return true;
      }
      const at = points[pull.index]!;
      const p = toPt(n);
      if (at.kind === undefined && Math.hypot(p.x - at.x, p.y - at.y) < DRAG_PX / k) return true;
      const to = e.shiftKey ? snapFrom(at, p, true) : p;
      const line = { points, closed: pull.closing };
      // Alt moves only the handle ahead, for a sharp turn into the next curve.
      const next = e.altKey && !pull.closing ? moveHandle(line, pull.index, "out", to, true) : pullHandles(line, pull.index, to);
      points[pull.index] = next.points[pull.index]!;
      setDraft({ points: [...points], ...(pull.closing ? { hover: points[0]! } : {}) });
      return true;
    }
    const drag = dragRef.current;
    if (!drag) return false;
    const p = toPt(n);
    if (drag.type === "draw") {
      drawEnd.current = e.shiftKey ? p : lineUp(p, [], e);
      setPreview(newShape(project, pageNum, boxFrom(drag.start, drawEnd.current, e.shiftKey), shapeKind, linkedShotId));
    } else if (drag.type === "image-move") {
      replaceImage(dropAt(drag.origin, drag.start, p, e));
    } else if (drag.type === "image-resize") {
      const box = resizeShape(imageBox(drag.origin), drag.handle, p, true);
      replaceImage({ ...drag.origin, x: box.x, y: box.y, widthPt: box.widthPt });
    } else if (drag.type === "move") {
      replace(dropAt(drag.origin, drag.start, p, e));
    } else if (drag.type === "resize") {
      // Only a straight, freely sized box has edges that follow the pointer exactly.
      const free = !e.shiftKey && drag.origin.rotation % 360 === 0;
      replace(resizeShape(drag.origin, drag.handle, free ? lineUp(p, [drag.origin.id], e, { x: drag.handle.sx !== 0, y: drag.handle.sy !== 0 }) : p, e.shiftKey));
    } else if (drag.type === "corner") {
      replace(moveCorner(drag.origin, drag.index, lineUp(p, [drag.origin.id], e)));
    } else if (drag.type === "handle" || drag.type === "pull") {
      const line = pagePath(drag.origin);
      const at = line.points[drag.index]!;
      if (drag.type === "pull" && Math.hypot(p.x - at.x, p.y - at.y) < DRAG_PX / k) return true;
      const to = e.shiftKey ? snapFrom(at, p, true) : p;
      replace(withPagePath(drag.origin, drag.type === "pull" ? pullHandles(line, drag.index, to) : moveHandle(line, drag.index, drag.side, to, e.altKey)));
    } else {
      replace({ ...drag.origin, rotation: rotationToward(drag.origin, p, e.shiftKey ? 15 : (snapDegrees ?? undefined)) });
    }
    return true;
  };

  const up = (n: Pt, e: ReactPointerEvent): boolean => {
    const pen = strokeRef.current;
    if (pen) {
      strokeRef.current = null;
      setDraft(null);
      const start = pen.points[0]!;
      // A stray click draws nothing.
      if (Math.max(...pen.points.map((p) => Math.hypot(p.x - start.x, p.y - start.y))) >= DRAG_PX / k) addPath(fitStroke(pen.points, Math.max(0.75, FREEHAND_FIT_PX / k)), false);
      return true;
    }
    if (pathRef.current) {
      const pull = pullRef.current;
      pullRef.current = null;
      if (pull?.closing) finishPath(true);
      return true;
    }
    const drag = dragRef.current;
    if (!drag) return false;
    dragRef.current = null;
    setPreview(null);
    guides.clear();
    if (drag.type === "draw") {
      const p = drawEnd.current ?? toPt(n);
      let box = boxFrom(drag.start, p, e.shiftKey);
      if (box.widthPt < MIN_SHAPE_PT && box.heightPt < MIN_SHAPE_PT) {
        // A click makes a shape of the usual size centered on the pointer.
        box = { x: drag.start.x - DEFAULT_BOX.widthPt / 2, y: drag.start.y - DEFAULT_BOX.heightPt / 2, ...DEFAULT_BOX };
      }
      box.widthPt = Math.max(MIN_SHAPE_PT, box.widthPt);
      box.heightPt = Math.max(MIN_SHAPE_PT, box.heightPt);
      const shape = newShape(project, pageNum, box, shapeKind, linkedShotId);
      breakUndoGroup();
      useProjectStore.getState().apply(edits.addMarks([shape]));
      breakUndoGroup();
      useSessionStore.getState().select("mark", shape.id);
    } else {
      breakUndoGroup();
    }
    return true;
  };

  const draftShot = linkedShotId ? edits.findShot(project, linkedShotId) : null;
  const draftColor = draftShot?.shot.color ?? project.settings.general.newShotColor;
  const draftWidth = project.settings.markDefaults.shape.stroke?.widthPt ?? 2;
  // The path so far, on to the pointer.
  const draftCurve = draft ? drawnPath({ points: [...draft.points, ...(draft.hover ? [draft.hover] : [])], closed: false }).points : [];
  const pulled = draft && pullRef.current ? draft.points[pullRef.current.index] : undefined;
  const nearFirst =
    !!draft?.hover && draft.points.length >= 3 && Math.hypot(draft.points[0]!.x - draft.hover.x, draft.points[0]!.y - draft.hover.y) <= CLOSE_PX / k;
  const draftLayer: ReactNode = draft ? (
    <g className="path-draft" pointerEvents="none">
      <polyline
        points={draftCurve.map((p) => `${p.x * k},${p.y * k}`).join(" ")}
        fill="none"
        stroke={draftColor}
        strokeWidth={draftWidth * k}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {pulled && <CurveHandles at={pulled} handles={pulled} k={k} />}
      {!strokeRef.current &&
        draft.points.map((p, i) => (
          <circle key={i} cx={p.x * k} cy={p.y * k} r={i === 0 && nearFirst ? 6 : 3} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
        ))}
    </g>
  ) : null;
  /** The images, then shapes, of one level. */
  const shapesAt = (level: number): ReactNode => (
    <g className="shape-layer">
      {images.filter((img) => levelOf(img) === level).map((img) => {
        const box = imageBox(img);
        const url = urls[img.assetId];
        return url ? (
          <image key={img.id} href={url} x={box.x * k} y={box.y * k} width={box.widthPt * k} height={box.heightPt * k} preserveAspectRatio="none" />
        ) : (
          // The picture file is missing: keep its place visible.
          <rect key={img.id} x={box.x * k} y={box.y * k} width={box.widthPt * k} height={box.heightPt * k} fill="#9e9e9e" fillOpacity={0.25} stroke="#9e9e9e" strokeDasharray="4 3" />
        );
      })}
      {shapes.filter((shape) => !isHighlight(shape) && levelOf(shape) === level).map((shape) => (
        <ShapeGraphic key={shape.id} project={project} shape={shape} k={k} />
      ))}
    </g>
  );
  /** What is being drawn right now, over everything. */
  const drawingLayer: ReactNode = (
    <g className="shape-layer">
      {preview && !isHighlight(preview) && (
        <g opacity={0.7}>
          <ShapeGraphic project={project} shape={preview} k={k} />
        </g>
      )}
      {draftLayer}
    </g>
  );

  /*
   * Highlights get their own layer just above the page image. The whole layer
   * multiplies with the page, so the script text stays dark under the color.
   */
  const highlights = stackOrder(shapes.filter(isHighlight)) as ShapeMark[];
  const highlightLayer: ReactNode =
    highlights.length > 0 || (preview && isHighlight(preview)) ? (
      <svg className="highlight-layer" width={width} height={width * (heightPt / widthPt)} aria-hidden="true">
        {highlights.map((shape) => (
          <ShapeGraphic key={shape.id} project={project} shape={shape} k={k} />
        ))}
        {preview && isHighlight(preview) && <ShapeGraphic project={project} shape={preview} k={k} />}
      </svg>
    ) : null;

  const multi = selectedIds.length > 1 ? [...shapes, ...images.map(imageBox)].filter((shape) => selectedIds.includes(shape.id)) : [];
  const multiLayer: ReactNode = multi.length ? (
    <g className="shape-multi" pointerEvents="none">
      {multi.map((shape) => {
        const corners = shapeHandles(shape, 0)
          .filter((h) => h.handle.kind === "resize" && h.handle.sx !== 0 && h.handle.sy !== 0)
          .map((h) => h.at);
        const c = shapeCenter(shape);
        corners.sort((p, q) => Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(q.y - c.y, q.x - c.x));
        return (
          <polygon key={shape.id} points={corners.map((p) => `${p.x * k},${p.y * k}`).join(" ")} fill="none" stroke="#4a9eff" strokeWidth={1.25} strokeDasharray="4 3" />
        );
      })}
    </g>
  ) : null;

  const imageHandles: ReactNode = selectedImage
    ? (() => {
        const box = imageBox(selectedImage);
        const corners = shapeHandles(box, 0).filter((h) => h.handle.kind === "resize" && h.handle.sx !== 0 && h.handle.sy !== 0);
        return (
          <g className="shape-handles" pointerEvents="none">
            <rect x={box.x * k} y={box.y * k} width={box.widthPt * k} height={box.heightPt * k} fill="none" stroke="#4a9eff" strokeWidth={1} strokeDasharray="4 3" />
            {corners.map((h, i) => (
              <rect key={i} x={h.at.x * k - HANDLE_PX} y={h.at.y * k - HANDLE_PX} width={HANDLE_PX * 2} height={HANDLE_PX * 2} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
            ))}
          </g>
        );
      })()
    : null;

  const handlesLayer: ReactNode = selected ? (
    <g className="shape-handles" pointerEvents="none">
      <polygon
        points={shapeHandles(selected, 0)
          .filter((h) => h.handle.kind === "resize" && h.handle.sx !== 0 && h.handle.sy !== 0)
          .map((h) => h.at)
          .sort((a, b) => Math.atan2(a.y - shapeCenter(selected).y, a.x - shapeCenter(selected).x) - Math.atan2(b.y - shapeCenter(selected).y, b.x - shapeCenter(selected).x))
          .map((p) => `${p.x * k},${p.y * k}`)
          .join(" ")}
        fill="none"
        stroke="#4a9eff"
        strokeWidth={1}
        strokeDasharray="4 3"
      />
      {(() => {
        const handles = shapeHandles(selected, ROTATE_GAP_PX / k);
        const rotate = handles.find((h) => h.handle.kind === "rotate")!;
        const top = handles.find((h) => h.handle.kind === "resize" && h.handle.sx === 0 && h.handle.sy === -1)!;
        return (
          <>
            <line x1={top.at.x * k} y1={top.at.y * k} x2={rotate.at.x * k} y2={rotate.at.y * k} stroke="#4a9eff" strokeWidth={1} />
            {handles.map((h, i) =>
              h.handle.kind === "rotate" ? (
                <circle key={i} cx={h.at.x * k} cy={h.at.y * k} r={HANDLE_PX} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
              ) : (
                <rect key={i} x={h.at.x * k - HANDLE_PX} y={h.at.y * k - HANDLE_PX} width={HANDLE_PX * 2} height={HANDLE_PX * 2} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
              )
            )}
            {/* A path's points: square when sharp, round when curved; the picked one is filled in. */}
            {editable &&
              (() => {
                const line = pagePath(editable);
                const at = activeIndex === null ? null : line.points[activeIndex]!;
                return (
                  <>
                    {at && <CurveHandles at={at} handles={handlesAt(line, activeIndex!)} k={k} />}
                    {line.points.map((c, i) => {
                      const look = { fill: i === activeIndex ? "#ff9f1c" : "#4a9eff", stroke: "#ffffff", strokeWidth: 1.5 };
                      const r = HANDLE_PX - 0.5;
                      return pointKind(c, line.smooth) === "corner" ? (
                        <rect key={`point-${i}`} x={c.x * k - r} y={c.y * k - r} width={r * 2} height={r * 2} {...look} />
                      ) : (
                        <circle key={`point-${i}`} cx={c.x * k} cy={c.y * k} r={r} {...look} />
                      );
                    })}
                  </>
                );
              })()}
          </>
        );
      })()}
    </g>
  ) : null;

  /** Drops a gesture in progress without finishing it (a pinch took over). The caller puts the project back. */
  const cancel = () => {
    // The press that began the pinch added a point: take it back.
    if (pullRef.current?.added) pathRef.current?.pop();
    pullRef.current = null;
    strokeRef.current = null;
    dragRef.current = null;
    if (pathRef.current?.length === 0) pathRef.current = null;
    setDraft(pathRef.current ? { points: [...pathRef.current] } : null);
    setPreview(null);
  };

  return { startDraw, startFreehand, pathDown, finishPath, drawingPath: () => !!pathRef.current, doubleClick, pathMenu, grabHandle, grabShape, shapeAt, shapesInBox, move, up, cancel, shapesAt, drawingLayer, highlightLayer, handlesLayer: multiLayer ?? handlesLayer ?? imageHandles };
}
