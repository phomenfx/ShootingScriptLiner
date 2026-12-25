/* The shapes and images of one page, and the measures that drawing and dragging them share. */
import type { PointerEvent as ReactPointerEvent } from "react";
import { imageHeightPt } from "../../../lib/markBounds";
import { camerasOver, lineActors } from "../../../lib/planItems";
import { isWall, wallEdges } from "../../../lib/planWalls";
import { isShapeShown } from "../../../lib/shapeGeometry";
import { touchScale } from "../../../lib/touch";
import { cameraCaption } from "../../../model/cameraCaption";
import * as edits from "../../../model/edits";
import { findSetup } from "../../../model/setups";
import { findSheet, isFrameSheet } from "../../../model/sheets";
import type { ImageMark, Project, ShapeMark } from "../../../model/types";
import { applyDrawing, useSheetRef } from "../../../stores/drawing";
import { usePrefsStore } from "../../../stores/prefsStore";
import { useSessionStore } from "../../../stores/sessionStore";
import { snapAngle, type Pt } from "./newShape";

/** Handle size in screen pixels: bigger on touch screens. */
export const HANDLE_PX = 5 * touchScale();
export const ROTATE_GAP_PX = 22;
/** Clicking this close to the first point closes a path. */
export const CLOSE_PX = 7 * touchScale();
/** The pointer has to move this far (screen pixels) before a click turns into a drag. */
export const DRAG_PX = 4 * touchScale();

export const isHighlight = (shape: ShapeMark) => shape.shape === "highlight";
export const apart = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const capture = (e: ReactPointerEvent) => (e.currentTarget as Element).setPointerCapture(e.pointerId);
export const replace = (mark: ShapeMark | ImageMark) => applyDrawing(edits.replaceMark(mark));

export type ShapePage = ReturnType<typeof useShapePage>;

export function useShapePage({ project, pageNum, width, selectedId, snapDegrees }: { project: Project; pageNum: number; width: number; selectedId: string | undefined; snapDegrees: number | null | undefined }) {
  const page = project.script?.pages[pageNum - 1];
  const widthPt = page?.widthPt ?? 612;
  const heightPt = page?.heightPt ?? 792;
  const k = width / widthPt;
  // The same click distance as lines (Settings → Interaction).
  const clickPt = usePrefsStore((s) => s.lineHitTolerancePx) / k;
  const shapes = project.marks.filter((m): m is ShapeMark => m.kind === "shape" && m.page === pageNum && isShapeShown(project, m));
  const images = project.marks.filter((m): m is ImageMark => m.kind === "image" && m.page === pageNum && !m.picture);

  /* Floor plans: what is looked up for the items. */
  const ref = useSheetRef();
  const found = ref?.startsWith("setup:") ? findSetup(project, ref.slice("setup:".length)) : null;
  const crossing = found ? camerasOver(shapes) : null;
  const edges = wallEdges(shapes);

  return {
    project,
    pageNum,
    width,
    widthPt,
    heightPt,
    /** Page pixels to the point. */
    k,
    clickPt,
    /** How far from a handle it can be grabbed. */
    reachPt: (HANDLE_PX + 3) / k,
    /** How far from a wall a corner or a door is pulled onto it. */
    wallReach: (CLOSE_PX + 3) / k,
    turnGap: ROTATE_GAP_PX / k,
    snapDegrees,
    shapes,
    walls: shapes.filter(isWall),
    images,
    selected: shapes.find((shape) => shape.id === selectedId) ?? null,
    selectedImage: images.find((img) => img.id === selectedId) ?? null,
    activeTool: useSessionStore((s) => s.activeTool),
    ref,
    /** The setup this is the plan of, with its scene. */
    found,
    scale: findSheet(project, ref)?.scale,
    /** Frames are drawn on in the ink picked there. */
    onFrame: isFrameSheet(ref),
    /** What a floor plan item is drawn with besides itself. */
    extras: (shape: ShapeMark) => (shape.shape === "camera" && found ? { caption: cameraCaption(project, found, shape), over: crossing?.has(shape.id) } : { edges: edges.get(shape.id) }),
    /** A 180° line between two actors is where they are. */
    isTied: (shape: ShapeMark) => lineActors(shapes, shape) !== null,
    /** An image as an unrotated box, whose height follows the picture's proportions. */
    imageBox: (img: ImageMark): ShapeMark => ({ id: img.id, kind: "shape", page: img.page, shape: "rectangle", x: img.x, y: img.y, widthPt: img.widthPt, heightPt: imageHeightPt(project, img), rotation: 0 }),
    /** Normalized page point (0–1) to PDF points. */
    toPt: (n: Pt): Pt => ({ x: n.x * widthPt, y: n.y * heightPt }),
    /** Snaps the edge from `from` to the usual angles, as lines do (Shift snaps when Snap is off). */
    snapFrom: (from: Pt | undefined, p: Pt, shift: boolean): Pt => {
      const step = snapDegrees ?? (shift ? 15 : null);
      return from && step ? snapAngle(from, p, step) : p;
    },
  };
}
