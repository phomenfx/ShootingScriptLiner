/*
 * One page's marks, and what the pointer does to them. Each press goes to the
 * tool that is on; the select tool looks for a handle, a mark, a guide line and
 * then empty page. Lines, captions and notes are dragged by useMarkDrag, and
 * shapes, images and floor plans by useShapeGestures.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import * as commands from "../../commands";
import { addText, selectMark } from "../../drawing/marks";
import { closestOnLine } from "../../gestures/lineDrag";
import { pickSelectTarget } from "../../gestures/priority";
import { toLegacyProject } from "../../legacy/legacyView";
import { annotationsForPage, isTextShown, isAnnotationVisible, textAnnotationsForPage } from "../../lib/annotationUtils";
import { clientToNormalizedUnclamped, clamp01, activeSnapDegrees } from "../../lib/coords";
import { newId } from "../../lib/ids";
import { viewerScalePxPerPt } from "../../lib/labelLayout";
import { markBounds } from "../../lib/markBounds";
import { carryingFrom, withOpenings } from "../../lib/planWalls";
import { touchScale } from "../../lib/touch";
import { shiftBox, unionBox, type Box } from "../../model/arrange";
import * as edits from "../../model/edits";
import { isFrameSheet } from "../../model/sheets";
import { levelOf, levelsIn } from "../../model/stacking";
import type { GuideLine, Mark } from "../../model/types";
import { applyDrawing, drawing, useDrawing, useSheetRef } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { breakUndoGroup } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { NormalizedPoint } from "../../types/annotations";
import { cropMenu } from "../boardMenus";
import { openMenuAt } from "../ContextMenu";
import { LineGraphic } from "./LineGraphic";
import { pageHits } from "./pageHits";
import { openEmptyMenu, openGuideMenu, openMarkMenu, openMarksMenu } from "./pageMenus";
import { barBounds, boxBetween, GuideLines, lineHandles, LineHandles, scaleBox } from "./pageParts";
import { placeLine, placeNote, useFontsLoaded, type Placing } from "./placeMarks";
import { ScriptActionBar } from "./ScriptActionBar";
import { ScriptTextBlock } from "./ScriptTextBlock";
import { useShapeGestures } from "./shapes/useShapeGestures";
import { useAlignGuides } from "./useAlignGuides";
import { useObstacles } from "./useObstacles";
import { pullBox, useMarkDrag } from "./useMarkDrag";

type Props = {
  pageNum: number;
  width: number;
  height: number;
};

/** How finely the eraser's path is checked. */
const ERASE_STEP_PX = 4;

/** A box smaller than this on a storyboard page was a click. */
const MIN_CROP_PT = 12;
const NO_IDS: string[] = [];
const NOTHING: ReadonlySet<string> = new Set();

/** Tools that show a cross to draw with. */
const DRAW_TOOLS = ["line", "arrow", "shape", "pen", "polygon", "image", "eraser", "plan", "push", "pull", "crop"];

/** The nearest point that is on the page. */
const onPage = (n: NormalizedPoint): NormalizedPoint => ({ x: clamp01(n.x), y: clamp01(n.y) });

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
  /** The shot that is up beside its takes, where the script is only read. */
  const reading = useSessionStore((s) => onScript && s.tab === "onset");
  const picked = useSessionStore((s) => (reading && !s.soundOnly && s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const upShot = picked && drawn.marks.some((mark) => mark.kind === "line" && mark.shotId === picked) ? picked : undefined;
  /** Beside the takes, the lines of other shots stand back. */
  const markClass = (shotId: string | undefined) => (upShot && shotId !== upShot ? "mark-dim" : undefined);
  const tool = useSessionStore((s) => s.activeTool);
  const activeTool = reading ? "select" : tool;
  const selectedIds = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids : NO_IDS));
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  // One mark: its handles, action bar and form. Several: they highlight and move together.
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : undefined;
  const cursorClass = DRAW_TOOLS.includes(activeTool) ? "tool-draw" : activeTool === "text" ? "tool-text" : "tool-select";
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
  const lineSegment = useSessionStore((s) => s.lineSegment);
  const sheetPt = v2Project.script?.pages[pageNum - 1] ?? { widthPt: 612, heightPt: 792 };
  const ptPerPx = sheetPt.widthPt / Math.max(1, width);
  const guides = useAlignGuides(pageNum, 1 / ptPerPx);
  const shapeGestures = useShapeGestures({ project: v2Project, onScript, pageNum, width, selectedId, selectedIds, snapDegrees, guides });

  /* ---------- guide lines from the rulers ---------- */
  const showRulers = usePrefsStore((s) => s.rulers);
  const guideLines = showRulers && !reading ? (v2Project.guides ?? []).filter((g) => g.page === undefined || g.page === pageNum) : [];
  const guideDrag = useRef<GuideLine | null>(null);
  const guideAt = (px: { x: number; y: number }) => guideLines.find((g) => Math.abs(px[g.axis] * ptPerPx - g.at) <= 5 * touchScale() * ptPerPx);

  /* ---------- several marks: drag box, toggle, move together ---------- */
  const groupRef = useRef<{ startPx: { x: number; y: number }; origins: Mark[]; box: Box | null; before: Mark[] } | null>(null);
  const marqueeRef = useRef<{ start: { x: number; y: number }; end: { x: number; y: number }; add: boolean } | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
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

  const lines = annotationsForPage(project, pageNum).filter((line) => isAnnotationVisible(project, line));
  const texts = textAnnotationsForPage(project, pageNum);

  /** Where on the page the pointer is, from 0 to 1. Off the page it goes past that. */
  const getPointUnclamped = (e: { clientX: number; clientY: number }) => clientToNormalizedUnclamped(e.clientX, e.clientY, svgRef.current!.getBoundingClientRect());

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

  const hits = pageHits({
    lines,
    labels: placedLabels,
    notes: placedNotes,
    width,
    height,
    reachPx: lineHitTolerancePx * touchScale(),
    isSmooth: (id) => {
      const mark = markById.get(id);
      return mark?.kind === "line" && !!mark.smooth;
    },
    levelOf: levelOfId,
  });
  const markDrag = useMarkDrag({ project, pageNum, width, height, sheetPt, ptPerPx, labelScale, pageHeightPt, onScript, onFrame, snapDegrees, guides });

  /** Eraser: takes every unlocked line and shape between the last point and this one. */
  const eraseTo = (to: NormalizedPoint) => {
    const from = eraseFrom.current ?? to;
    eraseFrom.current = to;
    const steps = Math.max(1, Math.ceil(Math.hypot((to.x - from.x) * width, (to.y - from.y) * height) / ERASE_STEP_PX));
    const hit: string[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
      hit.push(...lines.filter((line) => !lockedIds.has(line.id) && hits.segmentUnder(line, p) !== null).map((line) => line.id), ...shapeGestures.erasableAt(p));
    }
    if (hit.length > 0) setErased((before) => new Set([...before, ...hit]));
  };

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

  const lookAt = useSessionStore((s) => (reading ? s.lookAt : null));
  useEffect(() => {
    if (!lookAt || markById.get(lookAt)?.page !== pageNum) return;
    // After the view has started for the page, which would else have the last word.
    const timer = setTimeout(() => {
      svgRef.current?.querySelector(`[data-mark-id="${CSS.escape(lookAt)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      useSessionStore.getState().setOnSet({ lookAt: null });
    }, 50);
    return () => clearTimeout(timer);
  }, [lookAt, pageNum]); // eslint-disable-line react-hooks/exhaustive-deps

  const lockedIds = new Set(v2Project.marks.filter((mark) => mark.locked).map((mark) => mark.id));
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // Leave whatever field or list had the keyboard, so arrows and Delete act on the page.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    downProjectRef.current = drawing();
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    markPageInUse();
    if (reading) {
      const mark = markById.get(topHit(e)?.id ?? "");
      if (mark && mark.kind !== "image" && mark.shotId) commands.pickSetShot(mark.shotId);
      return;
    }
    const pu = getPointUnclamped(e);
    const p = onPage(pu);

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
      const at = { x: p.x * sheetPt.widthPt, y: p.y * sheetPt.heightPt };
      useSessionStore.getState().setActiveTool("select");
      void commands.pickFile(commands.PICTURES).then((file) => file && commands.addImage(file, pageNum, at));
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

    if (activeTool === "line" || activeTool === "arrow") {
      markDrag.begin({ type: "draw", start: pu, by: e.nativeEvent });
      capture(e);
      return;
    }
    if (activeTool === "select") pressSelect(pu, p, e);
  };

  /** Select tool: grabs or picks what is under the pointer, or starts a selection box. */
  const pressSelect = (pu: NormalizedPoint, p: NormalizedPoint, e: React.PointerEvent) => {
    // The selected shape's handles come first; other shapes sit under lines and notes.
    if (shapeGestures.grabHandle(pu, e)) return;
    const px = eventPx(e);
    const selectedLine = lines.find((line) => line.id === selectedId) ?? null;
    const handles = selectedLine && lineHandles(selectedLine, width, height);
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
      selectedLabels: placedLabels.filter((label) => label.line.id === selectedId),
      notesTopFirst: placedNotes.filter((note) => onTop(note.text.id)).reverse(),
      labelsTopFirst: placedLabels.filter((label) => onTop(label.line.id)).reverse(),
      hitId: hitId && onTop(hitId) ? hitId : null,
      lineForHitId: hitId && onTop(hitId) ? (lines.find((item) => item.id === hitId) ?? null) : null,
      lineAtPoint: hits.segmentAt(p, top?.level)?.line ?? null,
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
      setMarquee(boxBetween(startPx, startPx));
      capture(e);
      return;
    }
    if (target.type === "alt-clone") {
      selectMark(target.line.id);
      markDrag.begin({ type: "alt-clone", origin: target.line });
      capture(e);
      return;
    }
    if (target.type === "handle") {
      if (target.handle.kind === "vertex") useSessionStore.getState().clearLineSegment();
      else useSessionStore.getState().setLineSegment(target.line.id, target.handle.index);
      markDrag.begin({ type: "handle", handle: target.handle, origin: target.line });
      capture(e);
      return;
    }
    if (target.type === "note-resize") {
      markDrag.begin({ type: "note-resize", handle: target.handle, origin: target.note, startPx, startFrame: target.frame });
      capture(e);
      return;
    }
    if (target.type === "label-move" || target.type === "label-resize") {
      const { which, line: origin, frame: startFrame, anchor } = target.label;
      const from = { which, origin, startPx, startFrame, anchor };
      if (target.type === "label-move") selectMark(origin.id);
      markDrag.begin(target.type === "label-move" ? { type: "label-move", ...from } : { type: "label-resize", handle: target.handle, ...from });
      capture(e);
      return;
    }
    if (target.type === "note-move") {
      selectMark(target.note.id);
      markDrag.begin({ type: "note-move", origin: target.note, startPx, startFrame: target.frame });
      capture(e);
      return;
    }
    if (target.type === "select-line") {
      selectMark(target.line.id);
      const spot = hits.segmentAt(p, top?.level);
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
    setMarquee(boxBetween(startPx, startPx));
    capture(e);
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
      const extra = g.box ? pullBox(guides, shiftBox(g.box, by), selectedIds, e) : { dx: 0, dy: 0 };
      applyDrawing(carryingFrom(g.before, edits.translateMarks(g.origins, by.dx + extra.dx, by.dy + extra.dy), { walls: !e.altKey }));
      return;
    }
    if (marqueeRef.current) {
      marqueeRef.current.end = eventPx(e);
      setMarquee(boxBetween(marqueeRef.current.start, marqueeRef.current.end));
      return;
    }
    if (!shapeGestures.move(getPointUnclamped(e), e)) markDrag.move(getPointUnclamped(e), eventPx(e), e);
  };

  /** The mark under the pointer: the front level first, and on each level notes, captions, lines, then shapes. */
  const topHit = (e: { clientX: number; clientY: number; target: EventTarget | null }): { id: string; level: number } | null => {
    const pu = getPointUnclamped(e);
    const p = onPage(pu);
    const px = eventPx(e);
    const hitId = (e.target as Element | null)?.closest?.("[data-hit-id]")?.getAttribute("data-hit-id");
    for (const level of [...levels].reverse()) {
      const id = hits.markOn(level, p, px, hitId) ?? shapeGestures.shapeAt(pu, level)?.id;
      if (id) return { id, level };
    }
    // Highlights are under everything.
    const highlight = shapeGestures.shapeAt(pu)?.id;
    return highlight ? { id: highlight, level: -Infinity } : null;
  };

  /** Right-click: picks the mark under the pointer the way a click would, then offers its actions. */
  const handleContextMenu = (e: React.MouseEvent) => {
    if (reading) return e.preventDefault();
    markPageInUse();
    const pu = getPointUnclamped(e);
    const p = onPage(pu);
    const top = topHit(e);
    const menuPage = { project: v2Project, pageNum, at: { x: p.x * sheetPt.widthPt, y: p.y * sheetPt.heightPt }, onScript, onFrame };
    const mark = top ? markById.get(top.id) : undefined;
    if (!mark) {
      const guide = guideAt(eventPx(e));
      if (guide) return openGuideMenu(e, guide, menuPage);
      useSessionStore.getState().clearSelection();
      return openEmptyMenu(e, menuPage);
    }
    // Right-clicking one of several selected marks keeps them all, so the menu acts on every one.
    if (selectedIds.length > 1 && selectedSet.has(mark.id)) return openMarksMenu(e, v2Project.marks.filter((one) => selectedSet.has(one.id)), menuPage);
    selectMark(mark.id);
    const segment = hits.segmentAt(p, top!.level);
    const spot = segment?.line.id === mark.id ? { index: segment.index, at: p } : undefined;
    if (spot && mark.kind === "line" && mark.points.length > 2) useSessionStore.getState().setLineSegment(mark.id, spot.index);
    openMarkMenu(e, mark, menuPage, { spot, first: shapeGestures.pathMenu(mark.id, pu) });
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (reading) return;
    // Pen: a double-click finishes the path, left open.
    if (activeTool === "polygon" && shapeGestures.drawingPath()) {
      shapeGestures.finishPath(false);
      return;
    }
    if (shapeGestures.doubleClick(getPointUnclamped(e)) || activeTool === "polygon") return;
    const pu = getPointUnclamped(e);
    const p = onPage(pu);
    const hit = hits.isOnText(eventPx(e)) ? null : hits.segmentAt(p)?.line;
    if (hit && hit.id === selectedId) {
      const spot = closestOnLine(hit.points, p);
      if (spot) commands.splitSelection(spot.index, spot.point);
      return;
    }
    if (hit !== undefined) useSessionStore.getState().setActiveTool("select");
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
    markDrag.cancel();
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
      const box = boxBetween(m.start, m.end);
      const inPt = scaleBox(box, ptPerPx);
      if (activeTool === "crop") {
        const crop = { x: inPt.left, y: inPt.top, widthPt: inPt.right - inPt.left, heightPt: inPt.bottom - inPt.top };
        if (crop.widthPt >= MIN_CROP_PT && crop.heightPt >= MIN_CROP_PT) openMenuAt(e.clientX, e.clientY, cropMenu(v2Project, crop));
        return;
      }
      if (box.right - box.left < 3 && box.bottom - box.top < 3) {
        if (!m.add) useSessionStore.getState().clearSelection();
        return;
      }
      const found = [...new Set([...hits.inBox(box), ...shapeGestures.shapesInBox({ x: inPt.left, y: inPt.top }, { x: inPt.right, y: inPt.bottom })])];
      const before = m.add && useSessionStore.getState().selection?.kind === "mark" ? useSessionStore.getState().selection!.ids : [];
      useSessionStore.getState().selectMarks([...before, ...found]);
      return;
    }
    if (!shapeGestures.up(getPointUnclamped(e), e) && markDrag.up(getPointUnclamped(e), e)) {
      // A click with the Line tool picks what is under it.
      const hit = topHit(e);
      if (hit) selectMark(hit.id);
    }
  };

  // The action bar sits beside whatever is selected: one mark of any kind, or several together.
  // With marks on several pages it shows on the page of the first one.
  const barLine = lines.find((line) => line.id === selectedId);
  const barNote = placedNotes.find((note) => note.text.id === selectedId);
  const firstSelected = selectedIds.length > 0 ? v2Project.marks.find((m) => m.id === selectedIds[0]) : undefined;
  const isShown = (mark: Mark) =>
    mark.page === pageNum && (mark.kind === "line" ? lines.some((line) => line.id === mark.id) : mark.kind !== "text" || placedNotes.some((note) => note.text.id === mark.id));
  const barMarks = firstSelected?.page === pageNum ? selectedIds.flatMap((id) => markById.get(id) ?? []).filter(isShown) : [];
  const bar = barBounds(v2Project, project, barMarks, ptPerPx);
  const obstacles = useObstacles({ project: v2Project, drawn: project, pageNum, labels: placedLabels, selectedIds, ptPerPx, width, height, onScript, wanted: !!bar && showActionBar });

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
      // The middle button is left to the browser, which scrolls with it.
      onMouseDown={(e) => e.button !== 1 && e.preventDefault()}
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
        if (reading) return;
        const pu = getPointUnclamped(e);
        void commands.addImage(file, pageNum, { x: clamp01(pu.x) * sheetPt.widthPt, y: clamp01(pu.y) * sheetPt.heightPt });
      }}
    >
      {shapeGestures.ghostLayer}
      {levels.map((level) => (
      <Fragment key={level}>
      {shapeGestures.shapesAt(level)}
      {drawnLines.filter(({ mark }) => levelOf(mark) === level).map(({ line, mark, style }) => (
        <g key={line.id} data-mark-id={line.id} className={markClass(line.shotId)}>
          <LineGraphic
            line={line}
            mark={mark?.kind === "line" ? mark : undefined}
            style={style}
            width={width}
            height={height}
            scale={labelScale}
            selected={selectedSet.has(line.id)}
            segment={lineSegment?.lineId === line.id ? lineSegment.index : null}
          />
        </g>
      ))}
      {placedLabels.filter((label) => levelOfId(label.line.id) === level).map((label) => (
        <ScriptTextBlock
          key={`${label.line.id}-${label.which}`}
          className={markClass(label.line.shotId)}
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
          className={markClass(note.text.shotId)}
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
      {barLine && <LineHandles line={barLine} width={width} height={height} />}
      {markDrag.layer}
      <GuideLines guides={guideLines} ptPerPx={ptPerPx} width={width} height={height} />
      {shapeGestures.handlesLayer}
      {shapeGestures.sizesLayer}
      {guides.layer}
      {marquee && (
        <rect className="select-box" x={marquee.left} y={marquee.top} width={marquee.right - marquee.left} height={marquee.bottom - marquee.top} pointerEvents="none" />
      )}
    </svg>
    {shapeGestures.sizeInput}
    {/* Not over a plan while more is being put on it: walls come one after another. */}
    {bar && showActionBar && !shapeGestures.naming && activeTool !== "plan" && (
      <ScriptActionBar
        markIds={selectedIds}
        shotId={barLine?.shotId ?? barNote?.text.shotId ?? (firstSelected && firstSelected.kind !== "image" ? firstSelected.shotId : undefined)}
        isLine={Boolean(barLine) && selectedIds.length === 1}
        bounds={scaleBox(bar, 1 / ptPerPx)}
        obstacles={obstacles}
        pageWidth={width}
        pageHeight={height}
      />
    )}
    </>
  );
}
