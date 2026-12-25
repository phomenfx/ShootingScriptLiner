import { markBounds } from "../../lib/markBounds";
import { shiftBox, unionBox, type Box } from "../../model/arrange";
import { carryingFrom, withOpenings } from "../../lib/planWalls";
import { levelOf, levelsIn } from "../../model/stacking";
import { arrangeLists } from "../arrangeMenu";
import { pointBox, useAlignGuides } from "./useAlignGuides";
import { touchScale } from "../../lib/touch";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  annotationsForPage,
  cloneLine,
  createLineFromShot,
  getLineFontFamily,
  getLineLabelBold,
  getLineScriptLabels,
  getTextLabelBold,
  getTextDisplayText,
  isTextShown,
  isAnnotationVisible,
  textAnnotationsForPage,
} from "../../lib/annotationUtils";
import type { MarginTrimHint } from "../../lib/lineMarginContinuation";
import {
  clientToNormalizedUnclamped,
  clamp01,
  distance,
  normalizedToPx,
  activeSnapDegrees,
} from "../../lib/coords";
import { newId } from "../../lib/ids";
import * as commands from "../../commands";
import { toLegacyProject } from "../../legacy/legacyView";
import { addLine, addLineJoined, addText, applyMarginContinuationTrim, replaceLine, selectMark, updateText } from "../../drawing/marks";
import { applyDrawing, drawing, useDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { sceneNumber } from "../../model/numbering";
import { shotIdLabel } from "../../model/shotList";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { LineAnnotation, NormalizedPoint, TextAnnotation } from "../../types/annotations";
import {
  viewerScalePxPerPt,
} from "../../lib/labelLayout";
import { smoothSpan, } from "../../lib/strokeGeometry";
import { planHandles } from "../../lib/planItems";
import { labelDragPatch } from "../../gestures/labelDrag";
import { ROTATE_GAP_PX, useShapeGestures } from "./useShapeGestures";
import * as edits from "../../model/edits";
import type { GuideLine, Mark } from "../../model/types";
import { openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { inkLine } from "../../lib/ink";
import { isFrameSheet } from "../../model/sheets";
import { boardLinks, cropMenu } from "../boardMenus";
import { hiddenItems } from "../../model/rooms";
import { planActions } from "../planMenu";
import { clonedLinePoints, closestOnLine, dragLinePoints, drawPreviewEnd, finishDrawEnd, type LineHandle } from "../../gestures/lineDrag";
import { noteMovePatch, noteResizePatch } from "../../gestures/noteDrag";
import { pickSelectTarget } from "../../gestures/priority";
import { ScriptActionBar } from "./ScriptActionBar";
import { LineGraphic } from "./LineGraphic";
import { placeLine, placeNote, useFontsLoaded, type PlacedLabel, type Placing } from "./placeMarks";
import { ScriptTextBlock } from "./ScriptTextBlock";
import {
  measureViewerText,
  pointInFrame,
  viewerFontShorthand,
  type BoxHandle,
  type TextFrame,
} from "../../lib/textBox";
import { keysFor } from "../../hooks/useShortcutKeys";

type Props = {
  pageNum: number;
  width: number;
  height: number;
};

type DragMode =
  | { type: "draw"; start: NormalizedPoint }
  | { type: "handle"; lineId: string; handle: LineHandle; origin: LineAnnotation }
  | { type: "alt-clone"; lineId: string; origin: LineAnnotation; offset: NormalizedPoint }
  | {
      type: "note-move";
      origin: TextAnnotation;
      startPx: { x: number; y: number };
      startFrame: TextFrame;
    }
  | {
      type: "note-resize";
      handle: BoxHandle;
      origin: TextAnnotation;
      startPx: { x: number; y: number };
      startFrame: TextFrame;
    }
  | {
      type: "label-move";
      which: "primary" | "secondary";
      origin: LineAnnotation;
      startPx: { x: number; y: number };
      startFrame: TextFrame;
      anchor: { x: number; y: number };
    }
  | {
      type: "label-resize";
      which: "primary" | "secondary";
      handle: BoxHandle;
      origin: LineAnnotation;
      startPx: { x: number; y: number };
      startFrame: TextFrame;
      anchor: { x: number; y: number };
    }
  | null;

/** How finely the eraser's path is checked. */
const ERASE_STEP_PX = 4;

/** The system file picker for one JPG or PNG. */
function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".jpg,.jpeg,.png,image/jpeg,image/png";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** A box smaller than this on a storyboard page was a click. */
const MIN_CROP_PT = 12;
const NO_IDS: string[] = [];
const NOTHING: ReadonlySet<string> = new Set();

const arrangeItems = (count: number): ContextMenuItem[] => arrangeLists(count).map(({ label, items }) => ({ label, sub: items }));

/** What a floor plan offers for these marks, with a line under it. */
const planItems = (marks: Mark[]): ContextMenuItem[] => {
  const actions = planActions(marks);
  return actions.length > 0 ? [...actions.map(({ label, onSelect }) => ({ label, onSelect })), "separator"] : [];
};

export function AnnotationLayer({ pageNum, width, height }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drawn = useDrawing();
  const ref = useSheetRef();
  const onScript = ref === null;
  const onFrame = isFrameSheet(ref);
  // While the eraser is down, what it crossed is out of sight; letting go removes it as one step.
  const eraseFrom = useRef<NormalizedPoint | null>(null);
  const [erased, setErased] = useState<ReadonlySet<string>>(NOTHING);
  const v2Project = useMemo(() => (erased.size === 0 ? drawn : { ...drawn, marks: drawn.marks.filter((mark) => !erased.has(mark.id)) }), [drawn, erased]);
  const project = useMemo(() => toLegacyProject(v2Project), [v2Project]);
  const activeTool = useSessionStore((s) => s.activeTool);
  const selectedIds = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids : NO_IDS));
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  // One mark: its handles, action bar and form. Several: they highlight and move together.
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : undefined;
  const cursorClass =
    activeTool === "line" || activeTool === "shape" || activeTool === "pen" || activeTool === "polygon" || activeTool === "image" || activeTool === "eraser" || activeTool === "plan" || activeTool === "arrow" || activeTool === "push" || activeTool === "pull" || activeTool === "crop"
      ? "tool-draw"
      : activeTool === "text"
        ? "tool-text"
        : "tool-select";
  const scriptHeightPt = useSessionStore((s) => s.scriptPageHeightPt);
  // A sheet knows its own size; on the script it is the active page's.
  const pageHeightPt = onScript ? scriptHeightPt : (v2Project.script?.pages[0]?.heightPt ?? 612);
  // Arrows on a storyboard frame point anywhere; Shift still straightens them.
  const snapDegrees = activeSnapDegrees(
    v2Project.settings.drawing.angleSnapDegrees,
    useSessionStore((s) => s.snapEnabled) && !onFrame
  );
  const lineHitTolerancePx = usePrefsStore((s) => s.lineHitTolerancePx);
  const showActionBar = usePrefsStore((s) => s.showActionBar);
  const markPageInUse = () => {
    if (onScript) useSessionStore.getState().setActivePage(pageNum);
  };
  const linkedShotId = useSessionStore((s) => (onScript && s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const lineSegment = useSessionStore((s) => s.lineSegment);
  const ptPerPx = (v2Project.script?.pages[pageNum - 1]?.widthPt ?? 612) / Math.max(1, width);
  const guides = useAlignGuides(pageNum, 1 / ptPerPx);
  const shapeGestures = useShapeGestures({ project: v2Project, onScript, pageNum, width, selectedId, selectedIds, snapDegrees, guides });

  /* ---------- guide lines from the rulers ---------- */
  const showRulers = usePrefsStore((s) => s.rulers);
  const guideLines = showRulers ? (v2Project.guides ?? []).filter((g) => g.page === undefined || g.page === pageNum) : [];
  const guideDrag = useRef<GuideLine | null>(null);
  const guideAt = (px: { x: number; y: number }) => guideLines.find((g) => Math.abs(px[g.axis] * ptPerPx - g.at) <= 5 * touchScale() * ptPerPx);

  /* ---------- several marks: drag box, toggle, move together ---------- */
  const groupRef = useRef<{ startPx: { x: number; y: number }; origins: Mark[]; box: Box | null; before: Mark[] } | null>(null);
  const marqueeRef = useRef<{ start: { x: number; y: number }; end: { x: number; y: number }; add: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  const toggleMark = (id: string) => {
    const ids = useSessionStore.getState().selection?.kind === "mark" ? useSessionStore.getState().selection!.ids : [];
    useSessionStore.getState().selectMarks(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const block = (event: Event) => event.preventDefault();
    svg.addEventListener("selectstart", block);
    svg.addEventListener("dragstart", block);
    return () => {
      svg.removeEventListener("selectstart", block);
      svg.removeEventListener("dragstart", block);
    };
  }, []);

  /** The project when the current gesture began, so a cancelled one can be put back. */
  const downProjectRef = useRef<typeof v2Project | null>(null);
  const dragRef = useRef<DragMode>(null);
  const [drag, setDragState] = useState<DragMode>(null);
  const setDrag = (next: DragMode) => {
    dragRef.current = next;
    setDragState(next);
  };
  const [previewEnd, setPreviewEnd] = useState<NormalizedPoint | null>(null);
  /** The pointer while drawing a line, after lining up. */
  const drawEnd = useRef<NormalizedPoint | null>(null);

  const lines = annotationsForPage(project, pageNum).filter((l) =>
    isAnnotationVisible(project, l)
  );
  const texts = textAnnotationsForPage(project, pageNum);

  const getPointUnclamped = useCallback(
    (e: React.MouseEvent | MouseEvent | React.PointerEvent) => {
      const rect = svgRef.current!.getBoundingClientRect();
      return clientToNormalizedUnclamped(e.clientX, e.clientY, rect);
    },
    []
  );

  const labelScale = viewerScalePxPerPt(height, pageHeightPt);

  // Outlines saved on the marks: a line's caption and a note each carry their own.
  const markById = useMemo(() => new Map(v2Project.marks.map((mark) => [mark.id, mark])), [v2Project.marks]);
  const levelOfId = (id: string) => levelOf(markById.get(id));
  /** Back to front. Highlights have a layer of their own. */
  const levels = levelsIn(v2Project.marks.filter((mark) => mark.page === pageNum && !(mark.kind === "shape" && mark.shape === "highlight")));
  // Lines and notes that did not change keep their finished layout, so only changed ones redraw.
  const placing: Placing = { project, settings: v2Project.settings, width, height, labelScale, fonts: useFontsLoaded() };
  const drawnLines = lines.map((line) => ({ line, mark: markById.get(line.id), ...placeLine(line, markById.get(line.id), placing) }));
  const placedLabels = drawnLines.flatMap((drawn) => drawn.labels);
  const placedNotes = texts.filter((text) => isTextShown(project, text)).map((text) => placeNote(text, markById.get(text.id), placing));

  const smoothLineIds = new Set(v2Project.marks.filter((m) => m.kind === "line" && m.smooth).map((m) => m.id));
  /** Which segment of a line a point is on, or null. */
  const segmentUnder = (line: LineAnnotation, p: NormalizedPoint): number | null => {
    const threshold = (lineHitTolerancePx * touchScale()) / Math.max(width, height);
    // A smooth line is hit along its curve, not the straight chord.
    const smooth = smoothLineIds.has(line.id) && line.points.length > 2;
    for (let index = 0; index < line.points.length - 1; index += 1) {
      const a = line.points[index];
      const b = line.points[index + 1];
      if (!a || !b) continue;
      if (!smooth) {
        if (pointToSegmentDistance(p, a, b) < threshold) return index;
        continue;
      }
      const span = smoothSpan(line.points, index, false);
      for (let k = 1; k < span.length; k += 1) {
        if (pointToSegmentDistance(p, span[k - 1]!, span[k]!) < threshold) return index;
      }
    }
    return null;
  };
  const findSegmentAt = (p: NormalizedPoint, level?: number): { line: LineAnnotation; index: number } | null => {
    for (const line of [...lines].reverse()) {
      if (level !== undefined && levelOfId(line.id) !== level) continue;
      const index = segmentUnder(line, p);
      if (index !== null) return { line, index };
    }
    return null;
  };

  /** Eraser: takes every unlocked line and shape between the last point and this one. */
  const eraseTo = (to: NormalizedPoint) => {
    const from = eraseFrom.current ?? to;
    eraseFrom.current = to;
    const steps = Math.max(1, Math.ceil(Math.hypot((to.x - from.x) * width, (to.y - from.y) * height) / ERASE_STEP_PX));
    const hit: string[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
      hit.push(...lines.filter((line) => !lockedIds.has(line.id) && segmentUnder(line, p) !== null).map((line) => line.id), ...shapeGestures.erasableAt(p));
    }
    if (hit.length > 0) setErased((before) => new Set([...before, ...hit]));
  };

  const findLineAt = (p: NormalizedPoint): LineAnnotation | null => findSegmentAt(p)?.line ?? null;

  const selectLine = (line: LineAnnotation) => selectMark(line.id);

  const eventPx = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const rect = svg.getBoundingClientRect();
    const w = svg.width.baseVal.value || width;
    const h = svg.height.baseVal.value || height;
    return {
      x: ((e.clientX - rect.left) / Math.max(rect.width, 1)) * w,
      y: ((e.clientY - rect.top) / Math.max(rect.height, 1)) * h,
      w,
      h,
      scale: viewerScalePxPerPt(h, onScript ? useSessionStore.getState().scriptPageHeightPt : pageHeightPt),
    };
  };

  const capture = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const lockedIds = new Set(v2Project.marks.filter((mark) => mark.locked).map((mark) => mark.id));
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // Leave whatever field or list had the keyboard, so arrows and Delete act on the page.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    downProjectRef.current = drawing();
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    markPageInUse();
    const pu = getPointUnclamped(e);
    const p = { x: clamp01(pu.x), y: clamp01(pu.y) };

    if (activeTool === "eraser") {
      if (onScript) return;
      useSessionStore.getState().clearSelection();
      eraseFrom.current = pu;
      eraseTo(pu);
      capture(e);
      return;
    }
    if (activeTool === "shape" || activeTool === "push" || activeTool === "pull") {
      shapeGestures.startDraw(pu, e);
      return;
    }
    if (activeTool === "plan") {
      shapeGestures.startPlan(pu, e);
      return;
    }
    if (activeTool === "pen") {
      shapeGestures.startFreehand(pu, e);
      return;
    }
    if (activeTool === "polygon") {
      shapeGestures.pathDown(pu, e);
      return;
    }
    if (activeTool === "image") {
      // Image tool: pick a file, place it centered where the page was clicked, then back to Select.
      const sheet = v2Project.script?.pages[pageNum - 1];
      const at = sheet ? { x: clamp01(pu.x) * sheet.widthPt, y: clamp01(pu.y) * sheet.heightPt } : undefined;
      useSessionStore.getState().setActiveTool("select");
      void pickImageFile().then((file) => file && commands.addImage(file, pageNum, at));
      return;
    }

    if (activeTool === "crop") {
      const startPx = eventPx(e);
      marqueeRef.current = { start: startPx, end: startPx, add: false };
      capture(e);
      return;
    }
    if (activeTool === "text") {
      addText({
        id: newId(),
        kind: "text",
        page: pageNum,
        x: p.x,
        y: p.y,
        text: "Note",
        color: onFrame ? useSessionStore.getState().ink.color : v2Project.settings.markDefaults.text.color,
        fontSize: project.defaultLine.fontSizePt,
        fontFamily: project.defaultLine.fontFamily,
        labelBold: project.defaultLine.labelBold,
      });
      return;
    }

    const isDrawTool = activeTool === "line" || activeTool === "arrow";

    if (activeTool === "select") {
      // The selected shape's handles come first; other shapes sit under lines and notes.
      if (shapeGestures.grabHandle(pu, e)) return;
      const px = eventPx(e);
      const selectedLine = lines.find((line) => line.id === selectedId) ?? null;
      const selectedPx = selectedLine ? selectedLine.points.map((point) => normalizedToPx(point, width, height)) : [];
      const handles = selectedLine
        ? {
            vertices: selectedPx,
            mids: selectedPx.slice(0, -1).map((point, index) => {
              const next = selectedPx[index + 1]!;
              return { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 };
            }),
          }
        : null;
      const asLabel = (label: PlacedLabel) => ({
        which: label.which,
        line: label.line,
        frame: label.frame,
        align: label.align,
        anchor: label.anchor,
      });
      const hitId = (e.target as Element).closest?.("[data-hit-id]")?.getAttribute("data-hit-id") ?? null;
      // Only marks on the front level under the pointer can be picked.
      const top = topHit(e);
      const onTop = (id: string) => levelOfId(id) === top?.level;
      const target = pickSelectTarget({
        altKey: e.altKey,
        px,
        selectedLine,
        handles,
        selectedNote: placedNotes.find((note) => note.text.id === selectedId) ?? null,
        selectedLabels: placedLabels.filter((label) => label.line.id === selectedId).map(asLabel),
        notesTopFirst: placedNotes.filter((note) => onTop(note.text.id)).reverse(),
        labelsTopFirst: placedLabels.filter((label) => onTop(label.line.id)).reverse().map(asLabel),
        hitId: hitId && onTop(hitId) ? hitId : null,
        lineForHitId: hitId && onTop(hitId) ? (lines.find((item) => item.id === hitId) ?? null) : null,
        lineAtPoint: findSegmentAt(p, top?.level)?.line ?? null,
      });
      const startPx = { x: px.x, y: px.y };
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const grabsHandle = target.type === "handle" || target.type === "note-resize" || target.type === "label-resize" || target.type === "alt-clone";
      const clickedId = grabsHandle ? null : (top?.id ?? null);
      // A mark locked in place is only selected, never dragged.
      const targetId =
        target.type === "handle"
          ? target.line.id
          : target.type === "label-move" || target.type === "label-resize"
            ? target.label.line.id
            : target.type === "note-move" || target.type === "note-resize"
              ? target.note.id
              : null;
      if (!additive && targetId && lockedIds.has(targetId)) {
        e.preventDefault();
        selectMark(targetId);
        return;
      }
      // Shift/Ctrl-click adds a mark to the selection, or takes it out.
      if (additive && clickedId) {
        toggleMark(clickedId);
        return;
      }
      // Several selected: dragging any of them moves them all.
      if (!additive && clickedId && selectedIds.length > 1 && selectedSet.has(clickedId)) {
        const origins = v2Project.marks.filter((mark) => selectedSet.has(mark.id) && !mark.locked);
        breakUndoGroup();
        groupRef.current = { startPx, origins, before: v2Project.marks, box: unionBox(origins.filter((mark) => mark.page === pageNum).map((mark) => markBounds(v2Project, mark, project))) };
        capture(e);
        return;
      }
      if (additive && !grabsHandle) {
        marqueeRef.current = { start: startPx, end: startPx, add: true };
        setMarquee({ start: startPx, end: startPx });
        capture(e);
        return;
      }
      if (target.type === "alt-clone") {
        selectMark(target.line.id);
        setDrag({ type: "alt-clone", lineId: target.line.id, origin: target.line, offset: { x: 0, y: 0 } });
        capture(e);
        return;
      }
      if (target.type === "handle") {
        if (target.handle.kind === "vertex") useSessionStore.getState().clearLineSegment();
        else useSessionStore.getState().setLineSegment(target.line.id, target.handle.index);
        setDrag({ type: "handle", lineId: target.line.id, handle: target.handle, origin: target.line });
        capture(e);
        return;
      }
      if (target.type === "note-resize") {
        e.preventDefault();
        setDrag({ type: "note-resize", handle: target.handle, origin: target.note, startPx, startFrame: target.frame });
        capture(e);
        return;
      }
      if (target.type === "label-move") {
        e.preventDefault();
        selectLine(target.label.line);
        setDrag({
          type: "label-move",
          which: target.label.which,
          origin: target.label.line,
          startPx,
          startFrame: target.label.frame,
          anchor: target.label.anchor,
        });
        capture(e);
        return;
      }
      if (target.type === "label-resize") {
        e.preventDefault();
        setDrag({
          type: "label-resize",
          which: target.label.which,
          handle: target.handle,
          origin: target.label.line,
          startPx,
          startFrame: target.label.frame,
          anchor: target.label.anchor,
        });
        capture(e);
        return;
      }
      if (target.type === "note-move") {
        e.preventDefault();
        selectMark(target.note.id);
        setDrag({ type: "note-move", origin: target.note, startPx, startFrame: target.frame });
        capture(e);
        return;
      }
      if (target.type === "select-line") {
        selectLine(target.line);
        const spot = findSegmentAt(p, top?.level);
        if (spot && spot.line.id === target.line.id) useSessionStore.getState().setLineSegment(target.line.id, spot.index);
        return;
      }
      if (target.type === "select-id") {
        selectMark(target.id);
        return;
      }
      if (shapeGestures.grabShape(pu, e)) return;
      const guide = guideAt(px);
      if (guide) {
        breakUndoGroup();
        guideDrag.current = guide;
        capture(e);
        return;
      }
      // Empty page: a drag draws a selection box; a plain click clears the selection.
      marqueeRef.current = { start: startPx, end: startPx, add: false };
      setMarquee({ start: startPx, end: startPx });
      capture(e);
      return;
    }

    if (!isDrawTool) return;

    drawEnd.current = null;
    setDrag({ type: "draw", start: pu });
    setPreviewEnd(pu);
    capture(e);
  };

  /** How far a box is pulled into line, with the guides drawn for where it ends up. */
  const pull = (box: Box, moving: string[], e: React.PointerEvent) => {
    const by = guides.snap(box, moving, e);
    guides.show(shiftBox(box, by));
    return by;
  };
  const sheetPt = v2Project.script?.pages[pageNum - 1] ?? { widthPt: width * ptPerPx, heightPt: height * ptPerPx };
  const toPt = (n: NormalizedPoint) => ({ x: n.x * sheetPt.widthPt, y: n.y * sheetPt.heightPt });
  /** The pointer moved so that the points it drags line up. `place` gives those points for a pointer. */
  const pullPointer = (pu: NormalizedPoint, moving: string[], e: React.PointerEvent, place: (at: NormalizedPoint) => NormalizedPoint[]): NormalizedPoint => {
    const boxAt = (at: NormalizedPoint) => unionBox(place(at).map((point) => pointBox(toPt(point))))!;
    const by = guides.snap(boxAt(pu), moving, e);
    const next = { x: pu.x + by.dx / sheetPt.widthPt, y: pu.y + by.dy / sheetPt.heightPt };
    guides.show(boxAt(next));
    return next;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (eraseFrom.current) {
      eraseTo(getPointUnclamped(e));
      return;
    }
    if (guideDrag.current) {
      const at = eventPx(e)[guideDrag.current.axis] * ptPerPx;
      applyDrawing(edits.putGuide({ ...guideDrag.current, at }));
      return;
    }
    if (groupRef.current) {
      const px = eventPx(e);
      const g = groupRef.current;
      const by = { dx: (px.x - g.startPx.x) * ptPerPx, dy: (px.y - g.startPx.y) * ptPerPx };
      const extra = g.box ? pull(shiftBox(g.box, by), selectedIds, e) : { dx: 0, dy: 0 };
      applyDrawing(carryingFrom(g.before, edits.translateMarks(g.origins, by.dx + extra.dx, by.dy + extra.dy), { walls: !e.altKey }));
      return;
    }
    if (marqueeRef.current) {
      marqueeRef.current.end = eventPx(e);
      setMarquee({ start: marqueeRef.current.start, end: marqueeRef.current.end });
      return;
    }
    if (shapeGestures.move(getPointUnclamped(e), e)) return;
    const current = dragRef.current;
    if (!current) return;
    const pu = getPointUnclamped(e);

    if (current.type === "draw") {
      const start = current.start;
      drawEnd.current = pullPointer(pu, [], e, (at) => [drawPreviewEnd(start, at, snapDegrees, e.shiftKey)]);
      setPreviewEnd(drawPreviewEnd(start, drawEnd.current, snapDegrees, e.shiftKey));
      return;
    }

    if (current.type === "handle") {
      const { origin, handle } = current;
      const drag = (at: NormalizedPoint) => dragLinePoints(origin.points, handle, at, snapDegrees, e.shiftKey);
      const at = pullPointer(pu, [current.lineId], e, (to) => drag(to).slice(handle.index, handle.index + (handle.kind === "vertex" ? 1 : 2)));
      replaceLine(current.lineId, { points: drag(at) });
      return;
    }

    if (current.type === "alt-clone") {
      setDrag({ ...current, offset: pu });
      return;
    }

    const px = eventPx(e);
    const dx = px.x - current.startPx.x;
    const dy = px.y - current.startPx.y;
    if (Math.hypot(dx, dy) < 1) return;
    const live = toLegacyProject(drawing());

    if (current.type === "note-move") {
      const f = current.startFrame;
      const box = { left: f.left, top: f.top, right: f.left + f.width, bottom: f.top + f.height };
      const inPt = (v: number) => v * ptPerPx;
      const by = pull({ left: inPt(box.left + dx), top: inPt(box.top + dy), right: inPt(box.right + dx), bottom: inPt(box.bottom + dy) }, [current.origin.id], e);
      updateText(current.origin.id, noteMovePatch(f, dx + by.dx / ptPerPx, dy + by.dy / ptPerPx, px));
      return;
    }

    if (current.type === "note-resize") {
      const note = current.origin;
      const family = note.fontFamily ?? live.defaultLine.fontFamily;
      updateText(
        note.id,
        noteResizePatch(
          note,
          current.startFrame,
          current.handle,
          dx,
          dy,
          px,
          getTextDisplayText(note, live),
          getTextLabelBold(note, live),
          note.labelItalic === true,
          family
        )
      );
      return;
    }

    if (current.type === "label-move" || current.type === "label-resize") {
      const line = current.origin;
      const labels = getLineScriptLabels(line, live);
      const bold = getLineLabelBold(line, live);
      const italic = line.labelItalic === true;
      const family = getLineFontFamily(line, live);
      replaceLine(
        line.id,
        labelDragPatch({
          which: current.which,
          resizing: current.type === "label-resize",
          handle: current.type === "label-resize" ? current.handle : null,
          startFrame: current.startFrame,
          anchor: current.anchor,
          dx,
          dy,
          sampleText: current.which === "primary" ? labels.primary : labels.secondary ?? "",
          align: current.which === "primary" ? line.labelAlign ?? "left" : line.secondaryAlign ?? "left",
          scale: px.scale,
          measure: (sample) =>
            measureViewerText(sample, viewerFontShorthand(family, current.startFrame.fontSize, bold, italic)),
        })
      );
    }
  };

  /** The mark under the pointer: the front level first, and on each level notes, captions, lines, then shapes. */
  const topHit = (e: { clientX: number; clientY: number; target: EventTarget | null }): { id: string; level: number } | null => {
    const pu = getPointUnclamped(e as React.PointerEvent);
    const p = { x: clamp01(pu.x), y: clamp01(pu.y) };
    const px = eventPx(e);
    const hitId = (e.target as Element | null)?.closest?.("[data-hit-id]")?.getAttribute("data-hit-id");
    for (const level of [...levels].reverse()) {
      const on = (id: string) => levelOfId(id) === level;
      const id =
        [...placedNotes].reverse().find((n) => on(n.text.id) && pointInFrame(px.x, px.y, n.frame))?.text.id ??
        [...placedLabels].reverse().find((l) => on(l.line.id) && pointInFrame(px.x, px.y, l.frame))?.line.id ??
        (hitId && on(hitId) ? hitId : undefined) ??
        findSegmentAt(p, level)?.line.id ??
        shapeGestures.shapeAt(pu, level)?.id;
      if (id) return { id, level };
    }
    // Highlights are under everything.
    const highlight = shapeGestures.shapeAt(pu)?.id;
    return highlight ? { id: highlight, level: -Infinity } : null;
  };

  /** Marks touching a box (page pixels): lines, captions, notes and shapes. */
  const marksInBox = (a: { x: number; y: number }, b: { x: number; y: number }): string[] => {
    const box = { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
    const touches = (l: number, t: number, r: number, bt: number) => l <= box.right && r >= box.left && t <= box.bottom && bt >= box.top;
    const ids: string[] = [];
    for (const line of lines) {
      const pts = line.points.map((point) => normalizedToPx(point, width, height));
      const xs = pts.map((q) => q.x);
      const ys = pts.map((q) => q.y);
      if (touches(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) ids.push(line.id);
    }
    for (const label of placedLabels) {
      const f = label.frame;
      if (touches(f.left, f.top, f.left + f.width, f.top + f.height)) ids.push(label.line.id);
    }
    for (const note of placedNotes) {
      const f = note.frame;
      if (touches(f.left, f.top, f.left + f.width, f.top + f.height)) ids.push(note.text.id);
    }
    ids.push(...shapeGestures.shapesInBox({ x: box.left * ptPerPx, y: box.top * ptPerPx }, { x: box.right * ptPerPx, y: box.bottom * ptPerPx }));
    return [...new Set(ids)];
  };

  /** Right-click: picks the mark under the pointer the way a click would, then offers its actions. */
  const handleContextMenu = (e: React.MouseEvent) => {
    markPageInUse();
    const pu = getPointUnclamped(e);
    const p = { x: clamp01(pu.x), y: clamp01(pu.y) };
    const px = eventPx(e);
    const top = topHit(e);
    const segment = findSegmentAt(p, top?.level);
    const id = top?.id ?? null;
    const hasClip = !!useSessionStore.getState().clipboard?.length;
    const pasteItems: ContextMenuItem[] = [
      { label: "Paste", shortcut: keysFor("paste"), disabled: !hasClip, onSelect: () => commands.paste(pageNum) },
      { label: "Paste in place", shortcut: keysFor("pasteInPlace"), disabled: !hasClip, onSelect: () => commands.paste(pageNum, true) },
    ];
    const guide = id ? undefined : guideAt(px);
    if (guide) {
      const { page: _only, ...everywhere } = guide;
      const step = (edit: edits.Edit) => {
        breakUndoGroup();
        applyDrawing(edit);
        breakUndoGroup();
      };
      openContextMenu(e, [
        ...(!onScript
          ? []
          : guide.page === undefined
          ? [{ label: "Only on this page", onSelect: () => step(edits.putGuide({ ...guide, page: pageNum })) }, "separator" as const]
          : [{ label: "Show on every page", onSelect: () => step(edits.putGuide(everywhere)) }, "separator" as const]),
        { label: "Delete guide line", danger: true, onSelect: () => step(edits.removeGuides(guide.id)) },
        { label: "Delete all guide lines", danger: true, onSelect: commands.clearGuides },
      ]);
      return;
    }
    if (!id) {
      useSessionStore.getState().clearSelection();
      const setup = commands.planSetup();
      const hidden = setup ? hiddenItems(v2Project, setup).length : 0;
      openContextMenu(e, [...pasteItems, ...(hidden > 0 ? ["separator" as const, { label: hidden === 1 ? "Show 1 hidden item" : `Show ${hidden} hidden items`, onSelect: commands.showHiddenHere }] : [])]);
      return;
    }
    // Right-clicking one of several selected marks keeps them all, so the menu acts on every one.
    const several = selectedIds.length > 1 && selectedSet.has(id);
    if (several) {
      openContextMenu(e, [
        { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
        { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
        ...pasteItems,
        { label: "Duplicate", shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
        { label: commands.selectionLocked() ? "Unlock position" : "Lock in place", shortcut: keysFor("lock"), onSelect: commands.toggleLockSelection },
        "separator",
        ...arrangeItems(selectedIds.length),
        "separator",
        ...planItems(v2Project.marks.filter((mark) => selectedSet.has(mark.id))),
        ...(onScript
          ? [
              { label: "Hide shots", shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
              { label: "Show everything hidden", shortcut: keysFor("showAll"), onSelect: commands.showAllHidden },
            ]
          : []),
        { label: "Delete", shortcut: "Del", danger: true, onSelect: commands.deleteSelection },
      ]);
      return;
    }
    selectMark(id);
    const mark = edits.findMark(v2Project, id);
    const shotId = mark ? edits.markShotId(mark) : undefined;
    const found = edits.findShot(v2Project, shotId);
    const linkedShot = found
      ? {
          id: found.shot.id,
          label: shotIdLabel(v2Project, found.sceneIndex, found.shotIndex),
          sceneNumber: sceneNumber(v2Project, found.sceneIndex),
        }
      : null;
    const isLine = mark?.kind === "line";
    if (isLine && segment?.line.id === id && mark.points.length > 2) useSessionStore.getState().setLineSegment(id, segment.index);
    openContextMenu(e, [
      ...shapeGestures.pathMenu(id, pu),
      { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
      { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
      ...pasteItems,
      { label: "Duplicate", shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
      { label: mark?.locked ? "Unlock position" : "Lock in place", shortcut: keysFor("lock"), onSelect: commands.toggleLockSelection },
      ...arrangeItems(1),
      ...(mark && mark.kind !== "image" && (!onFrame || mark.kind === "text") ? [{ label: "Set as default", onSelect: commands.setSelectionAsDefault }] : []),
      ...(isLine
        ? [
            "separator" as const,
            { label: "Split here", onSelect: () => commands.splitSelection(segment?.line.id === id ? segment.index : undefined, segment?.line.id === id ? p : undefined) },
            { label: "Rejoin", disabled: mark.points.length < 3, onSelect: commands.rejoinSelection },
          ]
        : []),
      ...(linkedShot
        ? [
            "separator" as const,
            { label: `Select shot ${linkedShot.label}`, onSelect: () => useSessionStore.getState().select("shot", linkedShot.id) },
            // The same as the shot's eye in the Scenes list: all its lines, notes and shapes hide.
            { label: `Hide shot ${linkedShot.label}`, shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
            { label: `Hide scene ${linkedShot.sceneNumber}`, shortcut: keysFor("hideScene"), onSelect: commands.hideSelectedScene },
            { label: `Go to start of scene ${linkedShot.sceneNumber}`, onSelect: () => void commands.jumpToScene(found!.scene.id) },
            "separator" as const,
            ...boardLinks(v2Project, linkedShot.id),
          ]
        : []),
      "separator",
      ...(mark ? planItems([mark]) : []),
      ...(onScript ? [{ label: "Show everything hidden", shortcut: keysFor("showAll"), onSelect: commands.showAllHidden }] : []),
      { label: "Delete", shortcut: "Del", danger: true, onSelect: commands.deleteSelection },
    ]);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    // Pen: a double-click finishes the path, left open.
    if (activeTool === "polygon" && shapeGestures.drawingPath()) {
      shapeGestures.finishPath(false);
      return;
    }
    if (shapeGestures.doubleClick(getPointUnclamped(e)) || activeTool === "polygon") return;
    const px = eventPx(e);
    if (placedNotes.some((note) => pointInFrame(px.x, px.y, note.frame))) {
      useSessionStore.getState().setActiveTool("select");
      return;
    }
    if (placedLabels.some((label) => pointInFrame(px.x, px.y, label.frame))) {
      useSessionStore.getState().setActiveTool("select");
      return;
    }
    const pu = getPointUnclamped(e);
    const p = { x: clamp01(pu.x), y: clamp01(pu.y) };
    const hit = findLineAt(p);
    if (hit && hit.id === selectedId) {
      const spot = closestOnLine(hit.points, p);
      if (spot) commands.splitSelection(spot.index, spot.point);
      return;
    }
    if (hit) useSessionStore.getState().setActiveTool("select");
  };

  /** A gesture cut short (two fingers became a pinch): nothing is added, and anything moved goes back. */
  const handlePointerCancel = () => {
    eraseFrom.current = null;
    setErased(NOTHING);
    guideDrag.current = null;
    guides.clear();
    groupRef.current = null;
    marqueeRef.current = null;
    setMarquee(null);
    setDrag(null);
    setPreviewEnd(null);
    shapeGestures.cancel();
    const before = downProjectRef.current;
    downProjectRef.current = null;
    if (before && drawing() !== before) {
      applyDrawing(() => before);
    }
    breakUndoGroup();
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    guides.clear();
    if (eraseFrom.current) {
      eraseFrom.current = null;
      if (erased.size > 0) {
        breakUndoGroup();
        applyDrawing(edits.deleteMarks(withOpenings(drawn.marks, [...erased])));
        breakUndoGroup();
        setErased(NOTHING);
      }
      return;
    }
    if (guideDrag.current) {
      // Dropped off the page: the guide line goes away.
      const { id, axis } = guideDrag.current;
      const at = eventPx(e)[axis];
      if (at < 0 || at > (axis === "x" ? width : height)) applyDrawing(edits.removeGuides(id));
      guideDrag.current = null;
      breakUndoGroup();
      return;
    }
    if (groupRef.current) {
      groupRef.current = null;
      breakUndoGroup();
      return;
    }
    if (marqueeRef.current) {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      setMarquee(null);
      const tiny = Math.abs(m.end.x - m.start.x) < 3 && Math.abs(m.end.y - m.start.y) < 3;
      if (activeTool === "crop") {
        const box = {
          x: Math.min(m.start.x, m.end.x) * ptPerPx,
          y: Math.min(m.start.y, m.end.y) * ptPerPx,
          widthPt: Math.abs(m.end.x - m.start.x) * ptPerPx,
          heightPt: Math.abs(m.end.y - m.start.y) * ptPerPx,
        };
        if (box.widthPt >= MIN_CROP_PT && box.heightPt >= MIN_CROP_PT) openMenuAt(e.clientX, e.clientY, cropMenu(v2Project, box));
        return;
      }
      if (tiny) {
        if (!m.add) useSessionStore.getState().clearSelection();
        return;
      }
      const found = marksInBox(m.start, m.end);
      const before = m.add && useSessionStore.getState().selection?.kind === "mark" ? useSessionStore.getState().selection!.ids : [];
      useSessionStore.getState().selectMarks([...before, ...found]);
      return;
    }
    if (shapeGestures.up(getPointUnclamped(e), e)) return;
    const current = dragRef.current;
    if (!current) return;

    let trimLineId: string | null = null;
    let trimHint: MarginTrimHint = "drawEnd";

    if (current.type === "draw") {
      const pu = drawEnd.current ?? getPointUnclamped(e);
      const end = finishDrawEnd(current.start, pu, snapDegrees, e.shiftKey);

      if (onFrame) {
        const at = (n: NormalizedPoint) => ({ x: n.x * width * ptPerPx, y: n.y * height * ptPerPx });
        const line = inkLine(drawing(), [at(current.start), at(end)], useSessionStore.getState().ink, activeTool === "arrow");
        if (distance(normalizedToPx(current.start, width, height), normalizedToPx(end, width, height)) >= 3) {
          breakUndoGroup();
          applyDrawing(edits.addMarks([line]));
          breakUndoGroup();
          useSessionStore.getState().select("mark", line.id);
        }
      } else if (onScript && (e.ctrlKey || e.metaKey)) {
        // Ctrl+drag: a new shot for this line, in one undo step.
        const shotId = commands.newShotForLine();
        const line = createLineFromShot(pageNum, [current.start, end], toLegacyProject(drawing()), shotId);
        addLineJoined(line);
        trimLineId = line.id;
      } else {
        const line = createLineFromShot(pageNum, [current.start, end], project, linkedShotId);
        addLine(line, true);
        trimLineId = line.id;
      }
      trimHint = "drawEnd";
    }

    if (current.type === "alt-clone") {
      const pu = getPointUnclamped(e);
      const dup = cloneLine(current.origin, pageNum);
      dup.points = clonedLinePoints(current.origin.points, pu);
      addLine(dup);
      trimLineId = dup.id;
      trimHint = "center";
    }

    if (current.type === "handle") {
      trimLineId = current.lineId;
      trimHint =
        current.handle.kind === "vertex"
          ? current.handle.index === 0
            ? "start"
            : current.handle.index === current.origin.points.length - 1
              ? "end"
              : "center"
          : "center";
    }

    // Lines run past the margin only on the script.
    if (trimLineId && onScript) {
      applyMarginContinuationTrim(trimLineId, pageHeightPt, trimHint);
    }

    setDrag(null);
    setPreviewEnd(null);
    if (svgRef.current?.hasPointerCapture(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
  };

  // The action bar sits beside whatever is selected: one mark of any kind, or several together.
  // With marks on several pages it shows on the page of the first one.
  const barLine = lines.find((line) => line.id === selectedId);
  const barNote = placedNotes.find((note) => note.text.id === selectedId);
  const firstSelected = selectedIds.length > 0 ? v2Project.marks.find((m) => m.id === selectedIds[0]) : undefined;
  const barBounds = (() => {
    if (!firstSelected || firstSelected.page !== pageNum) return null;
    const boxes = selectedIds.flatMap((id) => {
      const mark = markById.get(id);
      if (!mark || mark.page !== pageNum) return [];
      if (mark.kind === "line" && !lines.some((line) => line.id === id)) return [];
      if (mark.kind === "text" && !placedNotes.some((note) => note.text.id === id)) return [];
      return [markBounds(v2Project, mark, project)];
    });
    const box = unionBox(boxes);
    if (!box) return null;
    // Clear of the handle that turns a floor plan item, whichever side it is on.
    const only = selectedIds.length === 1 ? markById.get(selectedIds[0]!) : undefined;
    const turn = only?.kind === "shape" && only.plan && only.shape !== "furniture" ? planHandles(only, ROTATE_GAP_PX * ptPerPx).find(({ handle }) => handle.kind === "turn")?.at.x : undefined;
    const [left, right] = turn === undefined ? [box.left, box.right] : [Math.min(box.left, turn - 8 * ptPerPx), Math.max(box.right, turn + 8 * ptPerPx)];
    return { left: left / ptPerPx, top: box.top / ptPerPx, right: right / ptPerPx, bottom: box.bottom / ptPerPx };
  })();

  return (
    <>
    {shapeGestures.pictureLayer}
    {shapeGestures.highlightLayer}
    <svg
      ref={svgRef}
      className={`annotation-layer ${cursorClass}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      onDragStart={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={shapeGestures.leave}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      // A JPG or PNG dropped on the page is placed where it lands.
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = [...e.dataTransfer.files].find((f) => f.type === "image/png" || f.type === "image/jpeg");
        if (!file) return;
        e.preventDefault();
        const pu = getPointUnclamped(e);
        const sheet = v2Project.script?.pages[pageNum - 1];
        void commands.addImage(file, pageNum, sheet ? { x: clamp01(pu.x) * sheet.widthPt, y: clamp01(pu.y) * sheet.heightPt } : undefined);
      }}
    >
      {shapeGestures.ghostLayer}
      {levels.map((level) => (
      <Fragment key={level}>
      {shapeGestures.shapesAt(level)}
      {drawnLines.filter(({ mark }) => levelOf(mark) === level).map(({ line, mark, style }) => (
        <LineGraphic
          key={line.id}
          line={line}
          mark={mark?.kind === "line" ? mark : undefined}
          style={style}
          width={width}
          height={height}
          scale={labelScale}
          selected={selectedSet.has(line.id)}
          segment={lineSegment?.lineId === line.id ? lineSegment.index : null}
        />
      ))}
      {placedLabels.filter((label) => levelOfId(label.line.id) === level).map((label) => (
        <ScriptTextBlock
          key={`${label.line.id}-${label.which}`}
          frame={label.frame}
          runs={label.runs}
          fill={label.fill}
          fontFamily={label.fontFamily}
          bold={label.bold}
          italic={label.italic}
          selected={selectedSet.has(label.line.id)}
          hitId={label.line.id}
          align={label.align}
          anchor={label.anchor}
          halo={label.halo}
        />
      ))}
      {placedNotes.filter((note) => levelOfId(note.text.id) === level).map((note) => (
        <ScriptTextBlock
          key={note.text.id}
          frame={note.frame}
          runs={note.runs}
          fill={note.fill}
          fontFamily={note.fontFamily}
          bold={note.bold}
          italic={note.italic}
          selected={selectedSet.has(note.text.id)}
          hitId={note.text.id}
          halo={note.halo}
        />
      ))}
      </Fragment>
      ))}
      {shapeGestures.drawingLayer}
      {lines.map((line) => {
        if (line.id !== selectedId) return null;
        const pts = line.points.map((point) => normalizedToPx(point, width, height));
        return (
          <g key={`${line.id}-handles`}>
            {pts.map((point, index) => (
              <circle key={`v${index}`} className="line-handle" cx={point.x} cy={point.y} r={6 * touchScale()} />
            ))}
            {pts.slice(0, -1).map((point, index) => {
              const next = pts[index + 1]!;
              return (
                <circle
                  key={`m${index}`}
                  className="line-handle line-handle-center"
                  cx={(point.x + next.x) / 2}
                  cy={(point.y + next.y) / 2}
                  r={6 * touchScale()}
                />
              );
            })}
          </g>
        );
      })}
      {drag?.type === "draw" && previewEnd && (
        <line
          x1={normalizedToPx(drag.start, width, height).x}
          y1={normalizedToPx(drag.start, width, height).y}
          x2={normalizedToPx(previewEnd, width, height).x}
          y2={normalizedToPx(previewEnd, width, height).y}
          stroke="#4a9eff"
          strokeWidth={2 * labelScale}
          strokeDasharray={`${4 * labelScale} ${4 * labelScale}`}
          pointerEvents="none"
        />
      )}
      {guideLines.map((g) => {
        const at = g.at / ptPerPx;
        const ends = g.axis === "x" ? { x1: at, x2: at, y1: 0, y2: height } : { y1: at, y2: at, x1: 0, x2: width };
        return (
          <g key={g.id} className={`ruler-guide ruler-guide-${g.axis}`}>
            <line {...ends} className="ruler-guide-grab" />
            <line {...ends} className="ruler-guide-line" />
          </g>
        );
      })}
      {shapeGestures.handlesLayer}
      {shapeGestures.sizesLayer}
      {guides.layer}
      {marquee && (
        <rect
          className="select-box"
          x={Math.min(marquee.start.x, marquee.end.x)}
          y={Math.min(marquee.start.y, marquee.end.y)}
          width={Math.abs(marquee.end.x - marquee.start.x)}
          height={Math.abs(marquee.end.y - marquee.start.y)}
          pointerEvents="none"
        />
      )}
    </svg>
    {shapeGestures.sizeInput}
    {/* Not over a plan while more is being put on it: walls come one after another. */}
    {barBounds && showActionBar && !shapeGestures.naming && activeTool !== "plan" && (
      <ScriptActionBar
        markIds={selectedIds}
        shotId={barLine?.shotId ?? barNote?.text.shotId ?? (firstSelected && firstSelected.kind !== "image" ? firstSelected.shotId : undefined)}
        isLine={Boolean(barLine) && selectedIds.length === 1}
        bounds={barBounds}
        pageWidth={width}
        pageHeight={height}
      />
    )}
    </>
  );
}

function pointToSegmentDistance(
  p: NormalizedPoint,
  a: NormalizedPoint,
  b: NormalizedPoint
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return distance(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return distance(p, proj);
}
