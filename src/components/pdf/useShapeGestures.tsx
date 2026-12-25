/*
 * Box shapes on one script page: drawing them, and the select tool's move,
 * resize and rotate handles. The page layer calls into this before and after
 * its own line and note handling, so lines and notes stay on top.
 */
import { touchScale } from "../../lib/touch";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { newId } from "../../lib/ids";
import {
  hitsShape,
  MAX_CORNER_HANDLES,
  moveCorner,
  pagePath,
  isShapeShown,
  MIN_SHAPE_PT,
  resizeShape,
  rotationToward,
  shapeCenter,
  shapeColor,
  shapeHandles,
  touchesShape,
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
import { alongWall, camerasOver, canMoveOn, canTie, dragPlanHandle, endsOf, facing, followItems, goodSide, isTwoEnded, lineActors, newPlanItem as plainPlanItem, ontoWall, planHandles, positionsOf, radiusOf, stopAt, tiedItems, turnSpot, withEnds, withoutStop, withPosition, withStop, withTies, type PlanHandle } from "../../lib/planItems";
import { carryingFrom, cornerNear, isJoined, isWall, lineUpCorner, lineUpLength, meetingAt, pushWall, replaceWalls, roomWalls, usualRoom, wallEdges, wallOf, wallSizes } from "../../lib/planWalls";
import { findSheet, frameIdOf, isFrameSheet } from "../../model/sheets";
import { NameInput, SizeInput, SizeLabels, type SizeLabel } from "./PlanSizes";
import { hasLabel, planCaption } from "../../lib/planDrawing";
import { measureViewerText, viewerFontShorthand } from "../../lib/textBox";
import { cameraCaption } from "../../model/cameraCaption";
import { inUsualStyle } from "../../model/markDefaults";
import { roomOf, setupsInRoom, whereIs } from "../../model/rooms";
import { findSetup } from "../../model/setups";
import { suggestionsFor } from "../../model/suggestions";
import { useSheetRef } from "../../stores/drawing";
import { isTyping } from "../../hooks/useGlobalShortcuts";
import type { ContextMenuItem } from "../ContextMenu";
import * as commands from "../../commands";
import * as edits from "../../model/edits";
import type { ImageMark, Mark, PathPoint, PlanInfo, Project, ShapeMark } from "../../model/types";
import { applyDrawing, drawing } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import { shiftBox } from "../../model/arrange";
import { imageHeightPt, markBounds } from "../../lib/markBounds";
import { levelOf, stackOrder } from "../../model/stacking";
import { ShapeGraphic } from "./ShapeGraphic";
import { pointBox, type AlignGuides } from "./useAlignGuides";
import { useAssetStore } from "../../lib/assetStore";
import { inkShape, isMoveBox } from "../../lib/ink";
import { allFrames, pictureOf } from "../../model/frames";
import { FrameMarks, PictureGraphic } from "./SheetMarks";

type Pt = { x: number; y: number };

type ShapeDrag =
  | { type: "draw"; start: Pt }
  | { type: "move"; origin: ShapeMark; start: Pt }
  | { type: "resize"; origin: ShapeMark; handle: Extract<ShapeHandle, { kind: "resize" }> }
  | { type: "rotate"; origin: ShapeMark }
  | { type: "plan-draw"; start: Pt }
  /** The next corner of walls drawn one after another. */
  | { type: "wall-corner" }
  | { type: "plan-handle"; origin: ShapeMark; handle: PlanHandle }
  | { type: "stop"; origin: ShapeMark; index: number; start: Pt }
  /** The name or caption of a floor plan item. */
  | { type: "caption"; origin: ShapeMark; start: Pt }
  | { type: "stop-turn"; origin: ShapeMark; index: number }
  /** The Movement tool, from one of an item's positions (0 is its first) or from the floor. */
  | { type: "movement"; start: Pt; source: { shape: ShapeMark; at: number } | null }
  | { type: "corner"; origin: ShapeMark; index: number }
  | { type: "handle"; origin: ShapeMark; index: number; side: HandleSide }
  | { type: "pull"; origin: ShapeMark; index: number }
  | { type: "image-move"; origin: ImageMark; start: Pt }
  | { type: "image-resize"; origin: ImageMark; handle: Extract<ShapeHandle, { kind: "resize" }> };

/** Handle size in screen pixels: bigger on touch screens. */
const HANDLE_PX = 5 * touchScale();
export const ROTATE_GAP_PX = 22;
/** Clicking this close to the first point closes a path. */
const CLOSE_PX = 7 * touchScale();
/** The pointer has to move this far (screen pixels) before a click turns into a drag. */
const DRAG_PX = 4 * touchScale();
/** How closely a freehand stroke is followed when it becomes curves, in screen pixels: zoom in for finer detail. */
const FREEHAND_FIT_PX = 2;
const DEFAULT_BOX = { widthPt: 96, heightPt: 60 };
const HIGHLIGHT_COLOR = "#FFE14D";

/** The corners of an item's box, some way out from it. */
const outlineOf = (shape: ShapeMark, by: number): Pt[] =>
  shapeHandles({ ...shape, x: shape.x - by, y: shape.y - by, widthPt: shape.widthPt + by * 2, heightPt: shape.heightPt + by * 2 }, 0)
    .filter((h) => h.handle.kind === "resize" && h.handle.sx !== 0 && h.handle.sy !== 0)
    .map((h) => h.at)
    .sort((a, b) => Math.atan2(a.y - shapeCenter(shape).y, a.x - shapeCenter(shape).x) - Math.atan2(b.y - shapeCenter(shape).y, b.x - shapeCenter(shape).x));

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
  /** Every selected mark; with several, each selected shape gets a dashed box. */
  selectedIds?: string[];
  snapDegrees: number | null | undefined;
  guides: AlignGuides;
}) {
  const shapeKind = useSessionStore((s) => s.shapeKind);
  // The same click distance as lines (Settings → Interaction).
  const clickPx = usePrefsStore((s) => s.lineHitTolerancePx);
  const linkedShotId = useSessionStore((s) => (onScript && s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const page = project.script?.pages[pageNum - 1];
  const widthPt = page?.widthPt ?? 612;
  const heightPt = page?.heightPt ?? 792;
  const k = width / widthPt;
  const shapes = project.marks.filter((m): m is ShapeMark => m.kind === "shape" && m.page === pageNum && isShapeShown(project, m));
  const selected = shapes.find((shape) => shape.id === selectedId) ?? null;

  /* Floor plans: what is looked up for the items, and which of them have handles of their own. */
  const ref = useSheetRef();
  const found = ref?.startsWith("setup:") ? findSetup(project, ref.slice("setup:".length)) : null;
  const planTool = useSessionStore((s) => s.planKind);
  const planKind = planTool;
  const others = useSessionStore((s) => s.showOthers);
  const crossing = found ? camerasOver(shapes) : null;
  const edges = wallEdges(shapes);
  const extras = (shape: ShapeMark) => (shape.shape === "camera" && found ? { caption: cameraCaption(project, found, shape), over: crossing?.has(shape.id) } : { edges: edges.get(shape.id) });
  /** A 180° line between two actors is where they are. */
  const isTied = (shape: ShapeMark) => lineActors(shapes, shape) !== null;
  const turnGap = ROTATE_GAP_PX / k;
  /** Where along the edge of a light's circle its handle is, in radians. It comes along with the pointer. */
  const [edgeAngle, setEdgeAngle] = useState(Math.PI / 2);
  const angleFrom = (shape: ShapeMark, p: Pt) => Math.atan2(p.y - shapeCenter(shape).y, p.x - shapeCenter(shape).x);
  const isOnEdge = (shape: ShapeMark, p: Pt) => Math.abs(Math.hypot(p.x - shapeCenter(shape).x, p.y - shapeCenter(shape).y) - (radiusOf(shape) ?? Infinity)) <= (HANDLE_PX + 3) / k;
  const edgePoint = (shape: ShapeMark) => ({ x: shapeCenter(shape).x + Math.cos(edgeAngle) * radiusOf(shape)!, y: shapeCenter(shape).y + Math.sin(edgeAngle) * radiusOf(shape)! });
  const ownHandles = (shape: ShapeMark) => !!shape.plan && shape.shape !== "furniture";

  /* Images: an unrotated box whose height follows the picture's proportions. */
  const urls = useAssetStore((s) => s.urls);
  const images = project.marks.filter((m): m is ImageMark => m.kind === "image" && m.page === pageNum && !m.picture);
  /** The page's own picture, under everything. Clicks go through it. */
  const picture = pictureOf(project.marks);
  const imageBox = (img: ImageMark): ShapeMark => {
    return { id: img.id, kind: "shape", page: img.page, shape: "rectangle", x: img.x, y: img.y, widthPt: img.widthPt, heightPt: imageHeightPt(project, img), rotation: 0 };
  };
  const selectedImage = images.find((img) => img.id === selectedId) ?? null;
  const replaceImage = (img: ImageMark) => applyDrawing(edits.replaceMark(img));

  const isHighlight = (shape: ShapeMark) => shape.shape === "highlight";
  const dragRef = useRef<ShapeDrag | null>(null);
  /** Where the box being drawn ends, after lining up. */
  const drawEnd = useRef<Pt | null>(null);
  const [preview, setPreview] = useState<ShapeMark | null>(null);
  /** Outlined while the Movement tool is on: what a drag starts from or is tied to. */
  const [rings, setRings] = useState<ShapeMark[]>([]);
  /** The item being named in place. */
  const [naming, setNaming] = useState<string | null>(null);
  const placeSeveral = useSessionStore((s) => s.placeSeveral);
  const nextActor = useSessionStore((s) => s.nextActor);

  /* Walls and rooms. */
  const scale = findSheet(project, ref)?.scale;
  const roomShape = useSessionStore((s) => s.roomShape);
  const showSizes = useSessionStore((s) => s.showSizes);
  const [roomPreview, setRoomPreview] = useState<ShapeMark[]>([]);
  /** The marks when a drag of walls, doors or windows began. While it is on, the lengths it changes are written. */
  const [dragFrom, setDragFrom] = useState<Mark[] | null>(null);
  /** Dashed lines from corners the pointer was pulled in line with. */
  const [corners, setCorners] = useState<[Pt, Pt][]>([]);
  /** Walls being drawn corner after corner: the corners so far, and the walls between them. */
  const chainRef = useRef<{ points: Pt[]; ids: string[] } | null>(null);
  const [chain, setChain] = useState<{ points: Pt[]; hover?: Pt } | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  /** Ids for the side walls of a part being pushed out, the same all through a drag. */
  const sideIds = useRef<string[]>([]);
  const wallSpot = useSessionStore((s) => s.wallSpot);
  /** The selected wall, when it can be pushed and cut. */
  const wall = selected?.shape === "wall" && !selected.locked ? selected : null;
  /** Room for a handle in the middle of a wall, clear of its ends. */
  const hasPush = (shape: ShapeMark) => shape.widthPt * k >= HANDLE_PX * 8;
  const startWallDrag = (shape: ShapeMark, start: Pt, e: ReactPointerEvent) => {
    breakUndoGroup();
    setDragFrom(project.marks);
    sideIds.current = [newId(), newId()];
    dragRef.current = { type: "move", origin: shape, start };
    capture(e);
  };
  /** Remembers where a wall was clicked: a new corner goes there. */
  const noteSpot = (shape: ShapeMark, p: Pt) => {
    const [a, b] = endsOf(shape);
    const share = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (shape.widthPt * shape.widthPt);
    useSessionStore.getState().setWallSpot({ id: shape.id, share: Math.max(0, Math.min(1, share)) });
  };

  /** Normalized page point (0–1) to PDF points. */
  const toPt = (n: Pt): Pt => ({ x: n.x * widthPt, y: n.y * heightPt });
  const capture = (e: ReactPointerEvent) => (e.currentTarget as Element).setPointerCapture(e.pointerId);
  const activeTool = useSessionStore((s) => s.activeTool);
  /** Stops showing what a click would put down. */
  const clearHover = () => {
    setPreview(null);
    setRoomPreview([]);
    setRings([]);
  };
  useEffect(() => {
    if (!dragRef.current) clearHover();
  }, [activeTool, planTool, nextActor]);

  /* ---------- Freehand strokes, and Pen paths: click for points, click-drag for curves ---------- */

  // The path being drawn, in page points, and where the pointer is (the next point).
  const [draft, setDraft] = useState<{ points: PathPoint[]; hover?: Pt } | null>(null);
  // The freehand stroke being drawn.
  const strokeRef = useRef<{ points: Pt[]; straight: boolean } | null>(null);
  const pathRef = useRef<PathPoint[] | null>(null);
  // The point just pressed: dragging pulls its handles out. `closing` finishes the path on release.
  const pullRef = useRef<{ index: number; added: boolean; closing: boolean } | null>(null);

  /** Frames are drawn on in the ink picked there. */
  const onFrame = isFrameSheet(ref);
  const ink = useSessionStore((s) => s.ink);
  const drawnShape = (box: { x: number; y: number; widthPt: number; heightPt: number }, kind: string, freehand = false): ShapeMark => {
    const shape = newShape(project, pageNum, box, kind, linkedShotId);
    return onFrame ? inkShape(shape, ink, freehand) : shape;
  };
  /** The box of a camera move has the shape of the frame. */
  const drawKind = activeTool === "push" || activeTool === "pull" ? activeTool : shapeKind;
  const sideways = isMoveBox({ shape: drawKind }) ? widthPt / heightPt : 1;

  // When the Pen last finished a path or added a point, so the rest of a double-click changes nothing more.
  const finishedAt = useRef(0);

  const addPath = (points: PathPoint[], closed: boolean, freehand = false) => {
    const blank = drawnShape({ x: 0, y: 0, widthPt: 1, heightPt: 1 }, "path", freehand);
    const shape = withPagePath(blank, { points, closed });
    breakUndoGroup();
    applyDrawing(edits.addMarks([shape]));
    breakUndoGroup();
    // Sketching a frame is one stroke after another: none is picked.
    if (freehand && onFrame) useSessionStore.getState().clearSelection();
    else useSessionStore.getState().select("mark", shape.id);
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
      const added = drawing().marks.find((m) => m.id === editable.id);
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
      } else if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Sharp or curved: the point under the pointer, or the last one placed.
        const h = draft.hover;
        const near = h ? points.findIndex((q) => Math.hypot(q.x - h.x, q.y - h.y) <= CLOSE_PX / k) : -1;
        const index = near >= 0 ? near : points.length - 1;
        points[index] = setPointKind({ points, closed: false }, index, pointKind(points[index]!) === "corner" ? "auto" : "corner").points[index]!;
        setDraft({ points: [...points], hover: h });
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

  // The hint under the script follows the path being drawn.
  const placed = draft && pathRef.current ? draft.points.length : (chain?.points.length ?? 0);
  useEffect(() => {
    if (!placed) return;
    useSessionStore.getState().setPathDrawing(placed);
    return () => useSessionStore.getState().setPathDrawing(0);
  }, [placed]);

  // Switching tools drops a path in progress.
  useEffect(() => {
    if (activeTool !== "polygon" && pathRef.current) {
      pathRef.current = null;
      setDraft(null);
    }
  }, [activeTool]);
  const replace = (shape: ShapeMark) => applyDrawing(edits.replaceMark(shape));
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
    if (activeTool === "select" && wall && hitsShape(wall, toPt(n), clickPx / k) && !endsOf(wall).some((q) => Math.hypot(q.x - toPt(n).x, q.y - toPt(n).y) <= reachPt)) {
      commands.addCorner(wall.id, toPt(n));
      return true;
    }
    const item = activeTool === "select" ? (captionAt(toPt(n)) ?? topAt(toPt(n))) : undefined;
    if (item?.kind === "shape" && item.plan && canMoveOn(item.shape) && !item.locked) {
      setNaming(item.id);
      return true;
    }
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
    const p = toPt(n);
    if (shape?.shape === "wall" && !shape.locked) {
      const near = Math.max(wallReach, shape.heightPt);
      return [
        cornerNear(project.marks, shape, p, near)
          ? { label: "Remove this corner", onSelect: () => commands.takeOutCorner(id, p, near) }
          : { label: "Add a corner here", onSelect: () => commands.addCorner(id, p) },
        "separator",
      ];
    }
    const stop = shape && !shape.locked && !hitsShape(shape, p, 0) ? stopAt(shape, p, 0) : -1;
    if (shape && stop >= 0) {
      pickPoint(shape, stop);
      return [{ label: `Remove position ${stop + 2}`, onSelect: () => removeStop(shape, stop) }, "separator"];
    }
    if (!shape || shape.locked || !cornersShown(shape)) return [];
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

  /** Which of the selected item's further positions is picked. */
  const stopIndex = selected && !selected.locked && pathPoint?.markId === selected.id && pathPoint.index < (selected.plan?.stops?.length ?? 0) ? pathPoint.index : null;
  const removeStop = (shape: ShapeMark, index: number) => {
    breakUndoGroup();
    replace(withoutStop(shape, index));
    breakUndoGroup();
    pickPoint(shape, null);
  };
  // With a position picked, the arrow keys, Delete and Escape are for that position.
  useEffect(() => {
    if (!selected || stopIndex === null || activeTool !== "select") return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || (e.target as Element | null)?.closest?.("[role=dialog], [role=menu], [role=grid]")) return;
      const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
      if (by) {
        if (e.ctrlKey || e.metaKey || e.altKey || !commands.selectionInView()) return;
        const at = selected.plan!.stops![stopIndex]!;
        const step = e.shiftKey ? 10 : 1;
        commands.nudgeStep(`${selected.id}/${stopIndex}`);
        replace(withStop(selected, stopIndex, { x: at.x + by[0] * step, y: at.y + by[1] * step }));
      } else if (e.key === "Escape") pickPoint(selected, null);
      else if (e.key === "Delete" || e.key === "Backspace") removeStop(selected, stopIndex);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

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
      const side = Math.max(Math.abs(w) / sideways, Math.abs(h));
      w = Math.sign(w || 1) * side * sideways;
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

  /** Plan tool: puts an item down, or starts drawing one. */
  const startPlan = (n: Pt, e: ReactPointerEvent) => {
    const start = toPt(n);
    capture(e);
    if (chainNow()) {
      dragRef.current = { type: "wall-corner" };
      return;
    }
    if (planKind === "move") {
      dragRef.current = { type: "movement", start, source: moverAt(start) };
      return;
    }
    setRings([]);
    dragRef.current = { type: "plan-draw", start };
    if (planKind === "room") setRoomPreview(roomAt(start, start, e));
    // A press alone starts walls corner by corner, so there is nothing to show yet.
    else if (planKind !== "wall") setPreview(planItemAt(start, start, e.shiftKey));
  };
  const front = () => (stackOrder(shapes) as ShapeMark[]).reverse();
  const isAt = (shape: ShapeMark, p: Pt) => hitsShape(shape, p, clickPx / k) || stopAt(shape, p, clickPx / k) >= 0;
  /** What the Movement tool would take further from a point: an item, and which of its positions that is. */
  const moverAt = (p: Pt): { shape: ShapeMark; at: number } | null => {
    const shape = front().find((one) => canMoveOn(one.shape) && !one.locked && isAt(one, p));
    return shape ? { shape, at: hitsShape(shape, p, clickPx / k) ? 0 : stopAt(shape, p, clickPx / k) + 1 } : null;
  };
  /** What an arrow let go at a point is tied to. */
  const tieAt = (p: Pt, but?: string): ShapeMark | undefined => front().find((one) => canTie(one) && one.id !== but && isAt(one, p));
  /**
   * What dragging with the Movement tool makes. From an item: its next position,
   * or an arrow to the camera, actor or light it is let go on. From the floor:
   * an arrow. Null when it was only a click on an item.
   */
  const movementAt = (from: Pt, to: Pt, source: { shape: ShapeMark; at: number } | null, shift: boolean): { made: ShapeMark; tied: ShapeMark[]; position?: number } | null => {
    if (Math.hypot(to.x - from.x, to.y - from.y) < DRAG_PX / k) return source ? null : { made: newPlanItem("move", pageNum, from, shapes, scale), tied: [] };
    const start = source?.shape ?? tieAt(from);
    const end = tieAt(to, start?.id);
    if (source && !end) {
      const straight = shift ? snapFrom(shapeCenter(positionsOf(source.shape)[source.at]!), to, true) : to;
      return { made: withPosition(source.shape, source.at, straight), tied: [], position: source.at };
    }
    const drawn = withEnds(newPlanItem("move", pageNum, from, shapes, scale), from, end ? to : snapFrom(from, to, shift));
    const arrow = withTies(drawn, { ...(start ? { from: start.id } : {}), ...(end ? { to: end.id } : {}) });
    return { made: followItems([...shapes, arrow], { widthPt, heightPt }).at(-1) as ShapeMark, tied: [start, end].flatMap((one) => one ?? []) };
  };
  /** Shows what a click would do before it is made. A finger has nothing to show. */
  const hover = (p: Pt, e: ReactPointerEvent) => {
    if (e.pointerType === "touch") return;
    if (planKind === "move") {
      const source = moverAt(p);
      setRings(source ? [positionsOf(source.shape)[source.at]!] : []);
    } else if (planKind === "room") setRoomPreview(roomAt(p, p, e));
    else if (planKind !== "wall" && planKind !== "axis") setPreview(planItemAt(p, p, e.shiftKey));
  };
  const wallReach = (CLOSE_PX + 3) / k;
  const wallMarks = shapes.filter(isWall);
  /** How close a wall comes to another corner's level before it is pulled there. Ctrl turns it off, as for guides. */
  const levelReach = (e: { ctrlKey: boolean; metaKey: boolean }) => (e.ctrlKey || e.metaKey ? 0 : DRAG_PX / k);
  const lineUpWith = (found: { at: Pt; with: Pt[] }): Pt => {
    setCorners(found.with.map((q) => [q, found.at]));
    return found.at;
  };

  const levelRoom = (p: Pt, e: { ctrlKey: boolean; metaKey: boolean }) => lineUpCorner(wallMarks.flatMap(endsOf), p, levelReach(e));
  const inStyle = (walls: ShapeMark[]) => walls.map((wall) => inUsualStyle(project.settings, wall));
  /** The walls of the room a press at `a` and a drag to `b` make. */
  const roomAt = (a: Pt, b: Pt, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): ShapeMark[] => {
    if (Math.hypot(b.x - a.x, b.y - a.y) < DRAG_PX / k) return inStyle(roomWalls(roomShape, pageNum, ...usualRoom(roomShape, b, scale), shapes, scale));
    const from = ontoWall(shapes, "wall", a, wallReach) ?? a;
    let to = ontoWall(shapes, "wall", b, wallReach) ?? levelRoom(b, e).at;
    if (e.shiftKey) {
      const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      to = { x: from.x + Math.sign(to.x - from.x || 1) * side, y: from.y + Math.sign(to.y - from.y || 1) * side };
    }
    return inStyle(roomWalls(roomShape, pageNum, from, to, shapes, scale));
  };

  /** The walls being drawn, without those taken back with undo. */
  const chainNow = () => {
    const now = chainRef.current;
    if (!now) return null;
    const there = new Set(drawing().marks.map((mark) => mark.id));
    while (now.ids.length > 0 && !there.has(now.ids[now.ids.length - 1]!)) {
      now.ids.pop();
      now.points.pop();
    }
    return now;
  };
  const endChain = () => {
    chainRef.current = null;
    setChain(null);
    setCorners([]);
  };
  // Undo took a wall back: the next one starts from the corner before it.
  useEffect(() => {
    const now = chain && chainNow();
    if (now && now.points.length !== chain.points.length) setChain({ points: [...now.points] });
  }, [project.marks]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Where the next corner goes for a pointer: the first corner, a wall close by, or a straight angle level with another corner. */
  const nextCorner = (p: Pt, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): Pt => {
    const { points, ids } = chainRef.current!;
    const [first, last] = [points[0]!, points[points.length - 1]!];
    const near = ids.length >= 2 && Math.hypot(first.x - p.x, first.y - p.y) <= wallReach ? first : ontoWall(shapes, "wall", p, wallReach);
    if (near) {
      setCorners([]);
      return near;
    }
    return lineUpWith(lineUpLength(wallMarks, last, snapFrom(last, p, e.shiftKey), levelReach(e)));
  };
  const addCorner = (to: Pt) => {
    const now = chainRef.current!;
    const last = now.points[now.points.length - 1]!;
    // The same place again, as in a double-click: that was the last one.
    if (Math.hypot(to.x - last.x, to.y - last.y) < (DRAG_PX * 1.5) / k) return endChain();
    const wall = withEnds(newPlanItem("wall", pageNum, last, shapes, scale), last, to);
    breakUndoGroup();
    applyDrawing(edits.addMarks([wall]));
    breakUndoGroup();
    useSessionStore.getState().select("mark", wall.id);
    now.points.push(to);
    now.ids.push(wall.id);
    if (now.ids.length >= 3 && to === now.points[0]) return endChain();
    setChain({ points: [...now.points] });
  };
  useEffect(() => {
    if (!chain) return;
    if (activeTool !== "plan" || planKind !== "wall") return endChain();
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === "Enter" || e.key === "Escape") endChain();
      else if (e.key === "Backspace" || e.key === "Delete") {
        const now = chainNow()!;
        const id = now.ids.pop();
        now.points.pop();
        if (id) {
          breakUndoGroup();
          applyDrawing(edits.deleteMarks([id]));
          breakUndoGroup();
        }
        if (now.points.length === 0) endChain();
        else setChain({ points: [...now.points], hover: chain.hover });
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  const newPlanItem = (...item: Parameters<typeof plainPlanItem>) => inUsualStyle(project.settings, plainPlanItem(...item));
  /** The item a press at `a` and a drag to `b` make. A press alone puts down one of the usual size. */
  const planItemAt = (a: Pt, b: Pt, shift: boolean): ShapeMark => {
    const planKind = planTool === "room" ? "wall" : planTool;
    const dragged = Math.hypot(b.x - a.x, b.y - a.y) >= DRAG_PX / k;
    if (planKind === "furniture" && dragged) return { ...newPlanItem(planKind, pageNum, a, shapes, scale), ...boxFrom(a, b, shift) };
    if (planKind === "camera" || planKind === "light" || planKind === "actor") {
      // Pressed where it stands and dragged to where it looks.
      const made = newPlanItem(planKind, pageNum, a, shapes, scale);
      const item = planKind === "actor" && nextActor ? { ...made, plan: { ...made.plan, label: nextActor } } : made;
      return { ...item, rotation: dragged ? rotationToward(item, b, shift ? 15 : (snapDegrees ?? undefined)) : facing(shapes, a) };
    }
    if (!isTwoEnded(planKind)) return newPlanItem(planKind, pageNum, b, shapes, scale);
    const item = newPlanItem(planKind, pageNum, a, shapes, scale);
    if (!dragged) return (planKind === "door" || planKind === "window") ? alongWall(shapes, item, a, wallReach) : item;
    const from = ontoWall(shapes, planKind, a, wallReach) ?? a;
    return withEnds(item, from, ontoWall(shapes, planKind, b, wallReach) ?? snapFrom(from, b, shift));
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
    // A light's circle can be held anywhere along its edge.
    const onEdge = stopIndex === null && isOnEdge(selected, p);
    // A path's own points and curve handles come before its box handles.
    if (grabPoint(n, e)) return true;
    if (stopIndex !== null) {
      const spot = turnSpot(positionsOf(selected)[stopIndex + 1]!, turnGap);
      if (!spot || Math.hypot(spot.x - p.x, spot.y - p.y) > reach) return false;
      breakUndoGroup();
      dragRef.current = { type: "stop-turn", origin: selected, index: stopIndex };
      capture(e);
      return true;
    }
    if (ownHandles(selected)) {
      if (isTied(selected)) return false;
      const near = planHandles(selected, turnGap)
        .filter((h) => h.handle.kind !== "radius")
        .map((h) => ({ ...h, far: Math.hypot(h.at.x - p.x, h.at.y - p.y) }))
        .filter((h) => h.far <= reach)
        .sort((a, b) => a.far - b.far)[0];
      if (!near && onEdge) {
        breakUndoGroup();
        dragRef.current = { type: "plan-handle", origin: selected, handle: { kind: "radius" } };
        capture(e);
        return true;
      }
      if (!near) {
        const c = shapeCenter(selected);
        if (selected !== wall || !hasPush(wall) || Math.hypot(c.x - p.x, c.y - p.y) > reach) return false;
        startWallDrag(wall, p, e);
        return true;
      }
      breakUndoGroup();
      if (selected.shape === "wall" || selected.shape === "door" || selected.shape === "window") setDragFrom(project.marks);
      dragRef.current = near.handle.kind === "turn" ? { type: "rotate", origin: selected } : { type: "plan-handle", origin: selected, handle: near.handle };
      capture(e);
      return true;
    }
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
    const hit = stack.find((m) => (level === undefined || levelOf(m) === level) && (m.kind === "image" ? hitsShape(imageBox(m), p, 0) : hitsShape(m, p, clickPx / k) || stopAt(m, p, 0) >= 0));
    return hit ?? (level === undefined ? (stackOrder(shapes.filter(isHighlight)).reverse() as ShapeMark[]).find((s) => hitsShape(s, p, clickPx / k)) : undefined);
  };

  const captionPart = (shape: ShapeMark) => planCaption(shape, shapeColor(project, shape), extras(shape));
  const captionBox = (part: NonNullable<ReturnType<typeof captionPart>>) => {
    const w = measureViewerText(part.text, viewerFontShorthand(part.font!, part.sizePt, !!part.bold, !!part.italic));
    const h = part.sizePt * 1.2;
    return { x: part.at.x - w / 2, y: part.at.y - h / 2, w, h };
  };
  /** The item whose name or caption is at a page point. Small items on top of the words come first, and a name on its own furniture is the furniture. */
  const captionAt = (p: Pt, level?: number): ShapeMark | undefined => {
    const owner = front().find((shape) => {
      const part = (level === undefined || levelOf(shape) === level) && shape.plan && hasLabel(shape) && captionPart(shape);
      if (!part) return false;
      const box = captionBox(part);
      return p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
    });
    if (!owner) return undefined;
    const over = topAt(p);
    if (over?.id === owner.id) return owner.shape === "furniture" ? undefined : owner;
    return over && over.kind === "shape" && ["camera", "actor", "light", "stand"].includes(over.shape) ? undefined : owner;
  };

  /** Select tool, after lines and notes: picks the top shape under the pointer and starts moving it. */
  const grabShape = (n: Pt, e: ReactPointerEvent): boolean => {
    const p = toPt(n);
    const named = captionAt(p);
    if (named) {
      useSessionStore.getState().select("mark", named.id);
      if (named.locked) return true;
      breakUndoGroup();
      dragRef.current = { type: "caption", origin: named, start: p };
      capture(e);
      return true;
    }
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
    if (hit.shape === "wall") noteSpot(hit, p);
    // Each position of an item moves by itself.
    const stop = hitsShape(hit, p, 0) ? -1 : stopAt(hit, p, 0);
    if (stop >= 0) pickPoint(hit, stop);
    // An arrow between two items goes where they go.
    const ties = tiedItems(shapes, hit);
    if (hit.locked || isTied(hit) || (ties.from && ties.to)) return true;
    if (hit.shape === "wall") {
      startWallDrag(hit, p, e);
      return true;
    }
    breakUndoGroup();
    if (hit.shape === "door" || hit.shape === "window") setDragFrom(project.marks);
    dragRef.current = stop >= 0 ? { type: "stop", origin: hit, index: stop, start: p } : { type: "move", origin: hit, start: p };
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
  const shapeAt = (n: Pt, level?: number): { id: string } | null => captionAt(toPt(n), level) ?? topAt(toPt(n), level) ?? null;

  /** The shapes drawn under a page point that the eraser may take: every one, but none locked. */
  const erasableAt = (n: Pt): string[] => shapes.filter((shape) => !shape.locked && touchesShape(project, shape, toPt(n), clickPx / k)).map((shape) => shape.id);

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
      if (at.kind !== "smooth" && at.kind !== "free" && Math.hypot(p.x - at.x, p.y - at.y) < DRAG_PX / k) return true;
      const to = e.shiftKey ? snapFrom(at, p, true) : p;
      const line = { points, closed: pull.closing };
      // Alt moves only the handle ahead, for a sharp turn into the next curve.
      const next = e.altKey && !pull.closing ? moveHandle(line, pull.index, "out", to, true) : pullHandles(line, pull.index, to);
      points[pull.index] = next.points[pull.index]!;
      setDraft({ points: [...points], ...(pull.closing ? { hover: points[0]! } : {}) });
      return true;
    }
    const drag = dragRef.current;
    if (chainRef.current && (!drag || drag.type === "wall-corner")) {
      const now = chainNow()!;
      setChain({ points: [...now.points], hover: nextCorner(toPt(n), e) });
      return true;
    }
    if (!drag) {
      if (activeTool !== "plan") {
        if (selected && stopIndex === null && isOnEdge(selected, toPt(n))) setEdgeAngle(angleFrom(selected, toPt(n)));
        return false;
      }
      hover(toPt(n), e);
      return true;
    }
    const p = toPt(n);
    if (drag.type === "movement") {
      const now = movementAt(drag.start, p, drag.source, e.shiftKey);
      setPreview(now?.made ?? null);
      setRings(now?.tied ?? []);
    } else if (drag.type === "plan-draw") {
      if (planKind === "room") {
        setRoomPreview(roomAt(drag.start, p, e));
        if (!e.shiftKey && !ontoWall(shapes, "wall", p, wallReach)) lineUpWith(levelRoom(p, e));
        else setCorners([]);
      } else setPreview(planKind === "wall" && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < DRAG_PX / k ? null : planItemAt(drag.start, p, e.shiftKey));
    } else if (drag.type === "plan-handle" && drag.origin.shape === "wall" && dragFrom && drag.handle.kind === "end") {
      // A corner: every wall that meets there comes along, or with Alt only this one.
      const walls = dragFrom.filter(isWall);
      const ends = endsOf(drag.origin);
      const at = ends[drag.handle.index];
      const met = e.altKey ? [] : meetingAt(walls, drag.origin, at).filter((m) => m.corner && !m.wall.locked).map((m) => m.wall.id);
      const still = walls.filter((wall) => wall.id !== drag.origin.id && !met.includes(wall.id));
      const near = ontoWall(still, "wall", p, wallReach);
      const other = ends[1 - drag.handle.index]!;
      // What the walls at this corner have at their far ends is worth lining up with too.
      const level = walls.flatMap(endsOf).filter((q) => Math.hypot(q.x - at.x, q.y - at.y) > wallReach);
      if (near) setCorners([]);
      const to = near ?? lineUpWith(met.length && !e.shiftKey ? lineUpCorner(level, p, levelReach(e)) : lineUpLength(still, other, snapFrom(other, p, e.shiftKey), levelReach(e)));
      applyDrawing(carryingFrom(dragFrom, edits.replaceMark(dragPlanHandle(drag.origin, drag.handle, to, turnGap)), { walls: !e.altKey }));
    } else if (drag.type === "plan-handle") {
      const { origin, handle } = drag;
      if (origin.shape === "move" && handle.kind === "end") {
        // Let go on an item it is tied there; pulled away it is free.
        const [end, far] = handle.index === 0 ? (["from", "to"] as const) : (["to", "from"] as const);
        const ties: NonNullable<PlanInfo["ties"]> = { ...origin.plan?.ties };
        delete ties[end];
        const item = tieAt(p, ties[far]);
        setRings(item ? [item] : []);
        replace(withTies(dragPlanHandle(origin, handle, item ? p : snapFrom(endsOf(origin)[1 - handle.index], p, e.shiftKey), turnGap), { ...ties, ...(item ? { [end]: item.id } : {}) }));
        return true;
      }
      const other = handle.kind === "end" ? endsOf(origin)[1 - handle.index]! : null;
      const to = other ? (ontoWall(shapes, origin.shape, p, wallReach, origin.id) ?? snapFrom(other, p, e.shiftKey)) : p;
      if (handle.kind === "radius") setEdgeAngle(angleFrom(origin, p));
      replace(dragPlanHandle(origin, handle, to, turnGap));
    } else if (drag.type === "caption") {
      const by = { x: p.x - drag.start.x, y: p.y - drag.start.y };
      // A click that wobbles a little leaves it where it is.
      if (drag.origin === shapes.find((shape) => shape.id === drag.origin.id) && Math.hypot(by.x, by.y) < DRAG_PX / k) return true;
      const { caption } = drag.origin.plan!;
      const offset = { x: Math.round((caption?.offset?.x ?? 0) + by.x), y: Math.round((caption?.offset?.y ?? 0) + by.y) };
      replace({ ...drag.origin, plan: { ...drag.origin.plan, caption: { ...caption, offset } } });
    } else if (drag.type === "stop") {
      const stop = drag.origin.plan!.stops![drag.index]!;
      replace(withStop(drag.origin, drag.index, { x: stop.x + p.x - drag.start.x, y: stop.y + p.y - drag.start.y }));
    } else if (drag.type === "stop-turn") {
      const rotation = rotationToward(positionsOf(drag.origin)[drag.index + 1]!, p, e.shiftKey ? 15 : (snapDegrees ?? undefined));
      replace(withStop(drag.origin, drag.index, { rotation }));
    } else if (drag.type === "draw") {
      const even = e.shiftKey || isMoveBox({ shape: drawKind });
      drawEnd.current = even ? p : lineUp(p, [], e);
      setPreview(drawnShape(boxFrom(drag.start, drawEnd.current, even), drawKind));
    } else if (drag.type === "image-move") {
      replaceImage(dropAt(drag.origin, drag.start, p, e));
    } else if (drag.type === "image-resize") {
      const box = resizeShape(imageBox(drag.origin), drag.handle, p, true);
      replaceImage({ ...drag.origin, x: box.x, y: box.y, widthPt: box.widthPt });
    } else if (drag.type === "move" && drag.origin.shape === "wall" && dragFrom) {
      const by = { x: p.x - drag.start.x, y: p.y - drag.start.y };
      const push = !e.altKey && isJoined(dragFrom, drag.origin) ? pushWall(dragFrom, drag.origin, by, { reach: levelReach(e), how: "drag", ids: sideIds.current }) : null;
      applyDrawing(carryingFrom(dragFrom, replaceWalls(push?.walls ?? [dropAt(drag.origin, drag.start, p, e)]), { walls: !e.altKey, still: push?.still }));
    } else if (drag.type === "move" && (drag.origin.shape === "door" || drag.origin.shape === "window")) {
      // Along its wall, or into another. Away from them all it is free.
      const c = shapeCenter(drag.origin);
      const inWall = alongWall(shapes, drag.origin, { x: c.x + p.x - drag.start.x, y: c.y + p.y - drag.start.y }, wallReach);
      if (inWall !== drag.origin) guides.clear();
      replace(inWall !== drag.origin ? inWall : dropAt(drag.origin, drag.start, p, e));
    } else if (drag.type === "move") {
      replace(dropAt(drag.origin, drag.start, p, e));
    } else if (drag.type === "resize") {
      // Only a straight, freely sized box has edges that follow the pointer exactly.
      const even = e.shiftKey || isMoveBox(drag.origin);
      const free = !even && drag.origin.rotation % 360 === 0;
      replace(resizeShape(drag.origin, drag.handle, free ? lineUp(p, [drag.origin.id], e, { x: drag.handle.sx !== 0, y: drag.handle.sy !== 0 }) : p, even));
    } else if (drag.type === "corner") {
      replace(moveCorner(drag.origin, drag.index, lineUp(p, [drag.origin.id], e)));
    } else if (drag.type === "handle" || drag.type === "pull") {
      const line = pagePath(drag.origin);
      const at = line.points[drag.index]!;
      if (drag.type === "pull" && Math.hypot(p.x - at.x, p.y - at.y) < DRAG_PX / k) return true;
      const to = e.shiftKey ? snapFrom(at, p, true) : p;
      replace(withPagePath(drag.origin, drag.type === "pull" ? pullHandles(line, drag.index, to) : moveHandle(line, drag.index, drag.side, to, e.altKey)));
    } else if (drag.type === "rotate") {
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
      if (Math.max(...pen.points.map((p) => Math.hypot(p.x - start.x, p.y - start.y))) >= DRAG_PX / k) addPath(fitStroke(pen.points, Math.max(0.75, FREEHAND_FIT_PX / k)), false, true);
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
    clearHover();
    setDragFrom(null);
    setCorners([]);
    guides.clear();
    /** Another one can follow with Shift held, or when the tool was double-clicked. */
    const several = e.shiftKey || placeSeveral;
    const session = useSessionStore.getState;
    if (drag.type === "movement") {
      const done = movementAt(drag.start, toPt(n), drag.source, e.shiftKey);
      if (!done) {
        session().select("mark", drag.source!.shape.id);
        return true;
      }
      const { made, position } = done;
      breakUndoGroup();
      applyDrawing(position === undefined ? edits.addMarks([made]) : edits.replaceMark(made));
      breakUndoGroup();
      if (several) return true;
      session().setActiveTool("select");
      session().select("mark", made.id);
      if (position !== undefined) pickPoint(made, position);
    } else if (drag.type === "wall-corner") {
      if (chainNow()) addCorner(nextCorner(toPt(n), e));
    } else if (drag.type === "plan-draw" && planKind === "room") {
      const walls = roomAt(drag.start, toPt(n), e);
      if (walls.length === 0) return true;
      breakUndoGroup();
      applyDrawing(edits.addMarks(walls));
      breakUndoGroup();
      if (several) return true;
      session().setActiveTool("select");
      session().selectMarks(walls.map((wall) => wall.id));
    } else if (drag.type === "plan-draw" && planKind === "wall" && Math.hypot(toPt(n).x - drag.start.x, toPt(n).y - drag.start.y) < DRAG_PX / k) {
      chainRef.current = { points: [ontoWall(shapes, "wall", drag.start, wallReach) ?? drag.start], ids: [] };
      setChain({ points: [...chainRef.current.points] });
    } else if (drag.type === "plan-draw") {
      const shape = planItemAt(drag.start, toPt(n), e.shiftKey);
      if (shape.shape === "furniture") {
        shape.widthPt = Math.max(MIN_SHAPE_PT, shape.widthPt);
        shape.heightPt = Math.max(MIN_SHAPE_PT, shape.heightPt);
      }
      breakUndoGroup();
      applyDrawing(edits.addMarks([shape]));
      breakUndoGroup();
      // Someone picked from the cast is put down once.
      if (nextActor) session().setPlanKind("actor", { several: placeSeveral });
      // Walls come several at a time; anything else is adjusted next.
      if (several && shape.shape !== "wall") return session().clearSelection(), true;
      if (shape.shape !== "wall") session().setActiveTool("select");
      session().select("mark", shape.id);
    } else if (drag.type === "draw") {
      const p = drawEnd.current ?? toPt(n);
      let box = boxFrom(drag.start, p, e.shiftKey || isMoveBox({ shape: drawKind }));
      if (box.widthPt < MIN_SHAPE_PT && box.heightPt < MIN_SHAPE_PT) {
        // A click makes a shape of the usual size centered on the pointer.
        const usual = isMoveBox({ shape: drawKind }) ? { widthPt: widthPt / 2, heightPt: heightPt / 2 } : DEFAULT_BOX;
        box = { x: drag.start.x - usual.widthPt / 2, y: drag.start.y - usual.heightPt / 2, ...usual };
      }
      box.widthPt = Math.max(MIN_SHAPE_PT, box.widthPt);
      box.heightPt = Math.max(MIN_SHAPE_PT, box.heightPt);
      const shape = drawnShape(box, drawKind);
      breakUndoGroup();
      applyDrawing(edits.addMarks([shape]));
      breakUndoGroup();
      useSessionStore.getState().select("mark", shape.id);
    } else {
      if (dragFrom && "origin" in drag && drag.origin.kind === "shape" && drag.origin.shape === "wall" && drawing().marks !== dragFrom) commands.settleWalls(dragFrom, drag.origin.id);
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
      {(stackOrder(shapes.filter((shape) => !isHighlight(shape) && levelOf(shape) === level)) as ShapeMark[]).map((shape) => (
        <ShapeGraphic key={shape.id} project={project} shape={shape} k={k} {...extras(shape)} />
      ))}
    </g>
  );
  const chainEnd = chain?.points[chain.points.length - 1];
  const chainWall = chainEnd && chain?.hover && Math.hypot(chain.hover.x - chainEnd.x, chain.hover.y - chainEnd.y) > DRAG_PX / k ? { ...withEnds(newPlanItem("wall", pageNum, chainEnd, shapes, scale), chainEnd, chain.hover), id: "next-wall" } : null;
  /** What is being drawn right now, over everything. */
  const drawingLayer: ReactNode = (
    <g className="shape-layer">
      {preview && !isHighlight(preview) && (
        <g opacity={0.7}>
          <ShapeGraphic project={project} shape={preview} k={k} />
        </g>
      )}
      {[...roomPreview, ...(chainWall ? [chainWall] : [])].map((wall) => (
        <g key={wall.id} opacity={0.7}>
          <ShapeGraphic project={project} shape={wall} k={k} />
        </g>
      ))}
      {rings.map((shape, i) => (
        <polygon key={i} className="plan-ring" points={outlineOf(shape, 5 / k).map((p) => `${p.x * k},${p.y * k}`).join(" ")} />
      ))}
      {corners.map(([a, b], i) => (
        <line key={i} className="plan-level" x1={a.x * k} y1={a.y * k} x2={b.x * k} y2={b.y * k} />
      ))}
      {chain?.points.map((p, i) => (
        <circle key={i} cx={p.x * k} cy={p.y * k} r={i === 0 && chain.points.length >= 3 && chain.hover === p ? 7 : 4} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
      ))}
      {draftLayer}
    </g>
  );

  /*
   * Highlights get their own layer just above the page image. The whole layer
   * multiplies with the page, so the script text stays dark under the color.
   */
  const highlights = stackOrder(shapes.filter(isHighlight)) as ShapeMark[];
  /** Under the highlights, so they show on it, and cut off at the edges of the page. */
  const pictureLayer: ReactNode = picture ? (
    <svg className="picture-layer" width={width} height={width * (heightPt / widthPt)} aria-hidden="true">
      <PictureGraphic project={project} image={picture} k={k} />
    </svg>
  ) : null;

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

  /* What the other setups in the room have of their own, faintly, under this plan. */
  const room = found && roomOf(project, found.setup);
  const traced = useSessionStore((s) => onFrame && s.traceFrame);
  const frames = traced ? allFrames(project) : [];
  const before = frames[frames.findIndex((frame) => frame.id === frameIdOf(ref)) - 1];
  const ghostLayer: ReactNode = before ? (
    // The frame before, to trace.
    <g opacity={0.25} pointerEvents="none" transform={`scale(${k})`}>
      <FrameMarks project={project} frame={before} />
    </g>
  ) :
    others && found && room ? (
      <g className="plan-others" opacity={0.3} pointerEvents="none">
        {setupsInRoom(project, room.id)
          .filter((setup) => setup !== found.setup)
          .map((setup) => findSetup(project, setup.id)!)
          .flatMap((other) =>
            (stackOrder((other.setup.plan?.marks ?? []).filter((mark) => mark.kind === "shape" && !mark.from && !isHighlight(mark))) as ShapeMark[]).map((shape) => (
              <ShapeGraphic key={`${other.setup.id}/${shape.id}`} project={project} shape={shape} k={k} caption={shape.shape === "camera" ? cameraCaption(project, other, shape) : undefined} />
            ))
          )}
      </g>
    ) : null;

  /** A link beside a picked item that other setups have too. */
  const linkBadge: ReactNode =
    selected && found && room && setupsInRoom(project, room.id).length > 1 && whereIs(project, found.setup, selected.id) === "room" && !isTied(selected)
      ? (() => {
          const box = markBounds(project, selected);
          return (
            <g transform={`translate(${box.right * k + 12} ${box.top * k - 12})`}>
              <title>Shared with the room</title>
              <circle r={9} fill="#4a9eff" />
              <g transform="translate(-6 -6) scale(0.5)" fill="none" stroke="#ffffff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </g>
            </g>
          );
        })()
      : null;

  /** The picked position of an item: its outline, and what turns it. */
  const stopLayer: ReactNode =
    selected && stopIndex !== null
      ? (() => {
          const at = positionsOf(selected)[stopIndex + 1]!;
          const spot = turnSpot(at, turnGap);
          return (
            <g className="shape-handles" pointerEvents="none">
              <polygon points={outlineOf(at, 3 / k).map((p) => `${p.x * k},${p.y * k}`).join(" ")} fill="none" stroke="#4a9eff" strokeWidth={1} strokeDasharray="4 3" />
              {spot && <circle cx={spot.x * k} cy={spot.y * k} r={HANDLE_PX} fill="#4a9eff" stroke="#ffffff" strokeWidth={1.5} />}
            </g>
          );
        })()
      : null;

  /** Around the name or caption of the picked item, with a line to the item once it was moved. */
  const captionLayer: ReactNode = (() => {
    const part = selected?.plan && !selected.locked && stopIndex === null ? captionPart(selected) : null;
    const moved = selected?.plan?.caption?.offset;
    if (!selected || !part || (selected.shape === "furniture" && !moved)) return null;
    const [box, c] = [captionBox(part), shapeCenter(selected)];
    const near = { x: Math.max(box.x, Math.min(box.x + box.w, c.x)), y: Math.max(box.y, Math.min(box.y + box.h, c.y)) };
    return (
      <g className="shape-handles" pointerEvents="none" fill="none" stroke="#4a9eff" strokeWidth={1}>
        {moved && <line x1={c.x * k} y1={c.y * k} x2={near.x * k} y2={near.y * k} strokeDasharray="3 3" />}
        <rect x={box.x * k - 3} y={box.y * k - 1} width={box.w * k + 6} height={box.h * k + 2} strokeDasharray="2 3" />
      </g>
    );
  })();

  const planLayer: ReactNode =
    stopLayer ? stopLayer : selected && ownHandles(selected) ? (
      <g className="shape-handles" pointerEvents="none">
        {selected.shape === "axis" && (
          <polygon points={goodSide(selected, { widthPt, heightPt }).map((p) => `${p.x * k},${p.y * k}`).join(" ")} fill="#43a047" fillOpacity={0.1} />
        )}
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
        {!isTied(selected) &&
          !selected.locked &&
          planHandles(selected, turnGap).map((h) => (h.handle.kind === "radius" ? { ...h, at: edgePoint(selected) } : h)).map((h, i) =>
            h.handle.kind === "turn" ? (
              <circle key={i} cx={h.at.x * k} cy={h.at.y * k} r={HANDLE_PX} fill="#4a9eff" stroke="#ffffff" strokeWidth={1.5} />
            ) : (
              <circle key={i} cx={h.at.x * k} cy={h.at.y * k} r={HANDLE_PX} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
            )
          )}
        {wall && (
          <>
            {wallSpot?.id === wall.id && !dragFrom && (
              // Where the next corner goes.
              <rect
                className="wall-spot"
                transform={`translate(${(endsOf(wall)[0].x + (endsOf(wall)[1].x - endsOf(wall)[0].x) * wallSpot.share) * k} ${(endsOf(wall)[0].y + (endsOf(wall)[1].y - endsOf(wall)[0].y) * wallSpot.share) * k}) rotate(${wall.rotation + 45})`}
                x={-4.5}
                y={-4.5}
                width={9}
                height={9}
              />
            )}
            {hasPush(wall) && (
              // Two arrows across the wall: drag it in or out.
              <g className="wall-push" transform={`translate(${shapeCenter(wall).x * k} ${shapeCenter(wall).y * k}) rotate(${wall.rotation})`}>
                <circle r={HANDLE_PX + 5} />
                <path d={`M0 ${-HANDLE_PX - 2}l3.5 4h-7zM0 ${HANDLE_PX + 2}l3.5 -4h-7z`} />
              </g>
            )}
          </>
        )}
        {linkBadge}
      </g>
    ) : null;

  const handlesLayer: ReactNode = planLayer ?? (selected ? (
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
      {linkBadge}
    </g>
  ) : null);

  /* ---------- lengths, on a plan drawn to scale ---------- */

  const labels: SizeLabel[] = [];
  if (scale) {
    const drawn = [...roomPreview, ...(chainWall ? [chainWall] : preview?.shape === "wall" ? [preview] : [])];
    const sizes = wallSizes(project.marks);
    const before = dragFrom && new Map(dragFrom.map((mark) => [mark.id, mark]));
    const picked = selected && !dragFrom && drawn.length === 0 && activeTool === "select" ? selected : null;
    for (const wall of wallMarks) {
      const strong = before ? before.get(wall.id) !== wall : picked === wall;
      if (!strong && !showSizes) continue;
      const { from, to, side } = sizes.get(wall.id)!;
      labels.push({ id: wall.id, from, to, aside: (-side * wall.heightPt) / 2, strong, ...(picked === wall && !wall.locked ? { onPick: () => setTyping(wall.id) } : {}) });
    }
    const withDrawn = drawn.length > 0 ? wallSizes([...wallMarks, ...drawn]) : null;
    for (const wall of drawn) {
      const { from, to, side } = withDrawn!.get(wall.id)!;
      labels.push({ id: wall.id, from, to, aside: (-side * wall.heightPt) / 2, strong: true });
    }
    // A door or window: how wide it is, and how far from each end of its wall.
    const opening = preview?.shape === "door" || preview?.shape === "window" ? preview : (picked ?? (dragFrom ? selected : null));
    if (opening?.shape === "door" || opening?.shape === "window") {
      const wall = wallOf(project.marks, opening);
      const [p, q] = endsOf(opening);
      labels.push({ id: "opening", from: p, to: q, aside: opening.heightPt / 2, strong: true });
      if (wall) {
        const { from, to } = sizes.get(wall.id)!;
        const [near, far] = Math.hypot(p.x - from.x, p.y - from.y) < Math.hypot(q.x - from.x, q.y - from.y) ? [p, q] : [q, p];
        const flipped = near === q;
        labels.push({ id: "before", from: flipped ? near : from, to: flipped ? from : near, aside: opening.heightPt / 2, strong: true }, { id: "after", from: flipped ? to : far, to: flipped ? far : to, aside: opening.heightPt / 2, strong: true });
      }
    }
  }
  const sizesLayer: ReactNode = scale && labels.length > 0 ? <SizeLabels labels={labels.filter((label) => label.id !== typing)} scale={scale} k={k} /> : null;
  const typed = typing ? labels.find((label) => label.id === typing && label.onPick) : undefined;
  const sizeInput: ReactNode = scale && typed ? <SizeInput key={typed.id} label={typed} scale={scale} k={k} onSet={(pt) => commands.setWallLength(typed.id, pt)} onClose={() => setTyping(null)} /> : null;

  const named = naming ? shapes.find((shape) => shape.id === naming) : undefined;
  const nameAt = named && shapeCenter(positionsOf(named)[named === selected && stopIndex !== null ? stopIndex + 1 : 0]!);
  const nameInput: ReactNode = named && nameAt ? (
    <NameInput
      key={named.id}
      at={{ x: nameAt.x * k, y: nameAt.y * k }}
      name={named.plan?.label ?? ""}
      choices={named.shape === "actor" ? [...new Set([...commands.castForPlan(project), ...suggestionsFor(project, "cast", {})])] : named.shape === "camera" ? (found?.setup.defaults.cameras ?? []).flatMap((row) => row.name || []) : []}
      onSet={(name) => commands.nameItem(named.id, name)}
      onClose={() => setNaming(null)}
    />
  ) : null;

  /** The pointer left the page: nothing would be put down. */
  const leave = () => {
    if (!dragRef.current && activeTool === "plan") clearHover();
  };

  /** Drops a gesture in progress without finishing it (a pinch took over). The caller puts the project back. */
  const cancel = () => {
    // The press that began the pinch added a point: take it back.
    if (pullRef.current?.added) pathRef.current?.pop();
    pullRef.current = null;
    strokeRef.current = null;
    dragRef.current = null;
    clearHover();
    setDragFrom(null);
    setCorners([]);
    if (pathRef.current?.length === 0) pathRef.current = null;
    setDraft(pathRef.current ? { points: [...pathRef.current] } : null);
  };

  return { startDraw, startPlan, ghostLayer, startFreehand, pathDown, finishPath, drawingPath: () => !!pathRef.current, doubleClick, pathMenu, grabHandle, grabShape, shapeAt, erasableAt, shapesInBox, move, up, cancel, shapesAt, drawingLayer, sizesLayer, sizeInput: nameInput ?? sizeInput, naming: !!named, leave, pictureLayer, highlightLayer, handlesLayer: multiLayer ?? (captionLayer ? <>{captionLayer}{handlesLayer}</> : handlesLayer) ?? imageHandles };
}
