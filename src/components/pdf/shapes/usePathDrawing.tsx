/* Drawing paths: the Freehand tool's strokes, and the Pen's points (click for points, drag for curves). */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { drawnPath, fitStroke, moveHandle, pointKind, pullHandles, setPointKind } from "../../../lib/pathPoints";
import { withPagePath } from "../../../lib/shapeGeometry";
import * as edits from "../../../model/edits";
import type { PathPoint, ShapeMark } from "../../../model/types";
import { applyDrawing } from "../../../stores/drawing";
import { breakUndoGroup } from "../../../stores/projectStore";
import { useSessionStore } from "../../../stores/sessionStore";
import { CurveHandles } from "./ShapeHandles";
import type { Pt, ShapeBox } from "./newShape";
import { apart, capture, CLOSE_PX, DRAG_PX, type ShapePage } from "./useShapePage";

/** How closely a freehand stroke is followed when it becomes curves, in screen pixels: zoom in for finer detail. */
const FREEHAND_FIT_PX = 2;

export function usePathDrawing(
  { project, k, activeTool, onFrame, toPt, snapFrom }: ShapePage,
  { drawnShape, color, settledAt }: { drawnShape: (box: ShapeBox, kind: string, freehand?: boolean) => ShapeMark; color: string; settledAt: RefObject<number> }
) {
  // The path being drawn, in page points, and where the pointer is (the next point).
  const [draft, setDraft] = useState<{ points: PathPoint[]; hover?: Pt } | null>(null);
  // The freehand stroke being drawn.
  const strokeRef = useRef<{ points: Pt[]; straight: boolean } | null>(null);
  const pathRef = useRef<PathPoint[] | null>(null);
  // The point just pressed: dragging pulls its handles out. `closing` finishes the path on release.
  const pullRef = useRef<{ index: number; added: boolean; closing: boolean } | null>(null);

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

  const finish = (closed: boolean) => {
    const points = pathRef.current;
    pathRef.current = null;
    pullRef.current = null;
    setDraft(null);
    if (points) settledAt.current = Date.now();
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
  const press = (n: Pt, e: ReactPointerEvent) => {
    const raw = toPt(n);
    const points = pathRef.current;
    capture(e);
    if (!points) {
      pathRef.current = [raw];
      pullRef.current = { index: 0, added: true, closing: false };
      setDraft({ points: [raw] });
      return;
    }
    const first = points[0]!;
    if (points.length >= 3 && apart(first, raw) <= CLOSE_PX / k) {
      pullRef.current = { index: 0, added: false, closing: true };
      setDraft({ points: [...points], hover: first });
      return;
    }
    const last = points[points.length - 1]!;
    // Pressing the last point again (a double-click, or to pull its handles) adds nothing.
    const added = apart(last, raw) > DRAG_PX / k;
    if (added) points.push(snapFrom(last, raw, e.shiftKey));
    pullRef.current = { index: points.length - 1, added, closing: false };
    setDraft({ points: [...points] });
  };

  // Pen keys while drawing: Enter finishes the path open, Escape cancels, Backspace removes the last point.
  useEffect(() => {
    if (!draft || !pathRef.current) return;
    const onKey = (e: KeyboardEvent) => {
      const points = pathRef.current;
      if (!points) return;
      if (e.key === "Enter") finish(false);
      else if (e.key === "Escape") {
        pathRef.current = null;
        setDraft(null);
      } else if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Sharp or curved: the point under the pointer, or the last one placed.
        const h = draft.hover;
        const near = h ? points.findIndex((q) => apart(q, h) <= CLOSE_PX / k) : -1;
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

  // Switching tools drops a path in progress.
  useEffect(() => {
    if (activeTool !== "polygon" && pathRef.current) {
      pathRef.current = null;
      setDraft(null);
    }
  }, [activeTool]);

  const moveStroke = (stroke: { points: Pt[]; straight: boolean }, p: Pt, shift: boolean) => {
    if (shift) {
      // Shift draws a straight segment: the last point follows the pointer.
      if (!stroke.straight) stroke.points.push(p);
      else stroke.points[stroke.points.length - 1] = p;
      stroke.straight = true;
    } else {
      stroke.straight = false;
      if (apart(p, stroke.points[stroke.points.length - 1]!) >= 1 / k) stroke.points.push(p);
    }
    setDraft({ points: [...stroke.points] });
  };

  /** Returns true when a path is being drawn. */
  const move = (n: Pt, e: ReactPointerEvent): boolean => {
    const p = toPt(n);
    if (strokeRef.current) return moveStroke(strokeRef.current, p, e.shiftKey), true;
    const points = pathRef.current;
    if (!points) return false;
    const pull = pullRef.current;
    if (!pull) {
      setDraft({ points: [...points], hover: snapFrom(points[points.length - 1], p, e.shiftKey) });
      return true;
    }
    const at = points[pull.index]!;
    if (at.kind !== "smooth" && at.kind !== "free" && apart(p, at) < DRAG_PX / k) return true;
    const to = e.shiftKey ? snapFrom(at, p, true) : p;
    const line = { points, closed: pull.closing };
    // Alt moves only the handle ahead, for a sharp turn into the next curve.
    const next = e.altKey && !pull.closing ? moveHandle(line, pull.index, "out", to, true) : pullHandles(line, pull.index, to);
    points[pull.index] = next.points[pull.index]!;
    setDraft({ points: [...points], ...(pull.closing ? { hover: points[0]! } : {}) });
    return true;
  };

  const up = (): boolean => {
    const stroke = strokeRef.current;
    if (stroke) {
      strokeRef.current = null;
      setDraft(null);
      // A stray click draws nothing.
      if (Math.max(...stroke.points.map((p) => apart(p, stroke.points[0]!))) >= DRAG_PX / k) addPath(fitStroke(stroke.points, Math.max(0.75, FREEHAND_FIT_PX / k)), false, true);
      return true;
    }
    if (!pathRef.current) return false;
    const pull = pullRef.current;
    pullRef.current = null;
    if (pull?.closing) finish(true);
    return true;
  };

  /** A pinch took over: the point its first press added is taken back. */
  const cancel = () => {
    if (pullRef.current?.added) pathRef.current?.pop();
    pullRef.current = null;
    strokeRef.current = null;
    if (pathRef.current?.length === 0) pathRef.current = null;
    setDraft(pathRef.current ? { points: [...pathRef.current] } : null);
  };

  // The path so far, on to the pointer.
  const curve = draft ? drawnPath({ points: [...draft.points, ...(draft.hover ? [draft.hover] : [])], closed: false }).points : [];
  const pulled = draft && pullRef.current ? draft.points[pullRef.current.index] : undefined;
  const nearFirst = !!draft?.hover && draft.points.length >= 3 && apart(draft.points[0]!, draft.hover) <= CLOSE_PX / k;
  const layer: ReactNode = draft && (
    <g className="path-draft" pointerEvents="none">
      <polyline
        points={curve.map((p) => `${p.x * k},${p.y * k}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={(project.settings.markDefaults.shape.stroke?.widthPt ?? 2) * k}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {pulled && <CurveHandles at={pulled} handles={pulled} k={k} />}
      {!strokeRef.current &&
        draft.points.map((p, i) => <circle key={i} cx={p.x * k} cy={p.y * k} r={i === 0 && nearFirst ? 6 : 3} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />)}
    </g>
  );

  return {
    startFreehand,
    press,
    finish,
    /** Whether the Pen is in the middle of a path. */
    isOpen: () => !!pathRef.current,
    /** A path or a stroke is showing. */
    drawing: draft !== null,
    /** How many points the Pen has put down. */
    placed: draft && pathRef.current ? draft.points.length : 0,
    move,
    up,
    cancel,
    layer,
  };
}
