/* Drawing a line, and dragging lines, captions and notes: by their handles or as a whole. */
import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import * as commands from "../../commands";
import { addDrawnLine, addLine, applyMarginContinuationTrim, replaceLine, updateText } from "../../drawing/marks";
import { labelDragPatch } from "../../gestures/labelDrag";
import { linePieces, topEnd, type Spot } from "../../gestures/lineAcross";
import { clonedLinePoints, dragLinePoints, drawPreviewEnd, finishDrawEnd, type LineHandle } from "../../gestures/lineDrag";
import { noteMovePatch, noteResizePatch } from "../../gestures/noteDrag";
import { toLegacyProject } from "../../legacy/legacyView";
import { cloneLine, createLineFromShot, getLineFontFamily, getLineLabelBold, getLineScriptLabels, getTextDisplayText, getTextLabelBold } from "../../lib/annotationUtils";
import { distance, normalizedToPx } from "../../lib/coords";
import { inkLine } from "../../lib/ink";
import { touchScale } from "../../lib/touch";
import type { MarginTrimHint } from "../../lib/lineMarginContinuation";
import { measureViewerText, viewerFontShorthand, type BoxHandle, type TextFrame } from "../../lib/textBox";
import { shiftBox, unionBox, type Box, type Shift } from "../../model/arrange";
import * as edits from "../../model/edits";
import { shotIdLabel } from "../../model/shotList";
import type { FoundHeading } from "../../model/sceneDetect";
import { applyDrawing, drawing } from "../../stores/drawing";
import { useLineDraft } from "../../stores/lineDraft";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { LineAnnotation, NormalizedPoint, TextAnnotation } from "../../types/annotations";
import type { Project as DrawnProject } from "../../types/project";
import { followPages } from "./followPages";
import { pointBox, type AlignGuides } from "./useAlignGuides";

type Px = { x: number; y: number };
/** The pointer on screen, and the keys held with it. */
type At = Pick<PointerEvent, "clientX" | "clientY" | "ctrlKey" | "metaKey" | "shiftKey">;
type FromFrame = { startPx: Px; startFrame: TextFrame };
type OfLabel = FromFrame & { which: "primary" | "secondary"; origin: LineAnnotation; anchor: Px };

export type MarkDrag =
  | { type: "draw"; start: NormalizedPoint; by: At }
  | { type: "handle"; handle: LineHandle; origin: LineAnnotation }
  | { type: "alt-clone"; origin: LineAnnotation }
  | ({ type: "note-move"; origin: TextAnnotation } & FromFrame)
  | ({ type: "note-resize"; origin: TextAnnotation; handle: BoxHandle } & FromFrame)
  | ({ type: "label-move" } & OfLabel)
  | ({ type: "label-resize"; handle: BoxHandle } & OfLabel);

/** How far a box is pulled into line, with the guides drawn for where it ends up. */
export function pullBox(guides: AlignGuides, box: Box, moving: string[], e: ReactPointerEvent): Shift {
  const by = guides.snap(box, moving, e);
  guides.show(shiftBox(box, by));
  return by;
}

/** Which part of a line was just changed: the margin rule trims it from there. */
function trimmedFrom({ handle, origin }: Extract<MarkDrag, { type: "handle" }>): MarginTrimHint {
  if (handle.kind !== "vertex") return "center";
  return handle.index === 0 ? "start" : handle.index === origin.points.length - 1 ? "end" : "center";
}

/** A press that moves less than this, in pixels on screen, is a click. */
const CLICK_PX = 3;

export function useMarkDrag({
  project,
  pageNum,
  width,
  height,
  sheetPt,
  ptPerPx,
  labelScale,
  pageHeightPt,
  onScript,
  onFrame,
  snapDegrees,
  guides,
}: {
  project: DrawnProject;
  pageNum: number;
  width: number;
  height: number;
  sheetPt: { widthPt: number; heightPt: number };
  ptPerPx: number;
  /** Page pixels per point of text. */
  labelScale: number;
  pageHeightPt: number;
  onScript: boolean;
  onFrame: boolean;
  snapDegrees: number;
  guides: AlignGuides;
}) {
  const activeTool = useSessionStore((s) => s.activeTool);
  const linkedShotId = useSessionStore((s) => (onScript && s.selection?.kind === "shot" ? s.selection.ids[0] : undefined));
  const dragRef = useRef<MarkDrag | null>(null);
  /** The line being drawn, on to the pointer, when some of it is on this page. */
  const drawn = useLineDraft(({ line }) => (line && line.onScript === onScript && Math.min(line.start.page, line.end.page) <= pageNum && pageNum <= Math.max(line.start.page, line.end.page) ? line : null));
  const headings = useLineDraft((s) => (s.line?.newShot ? s.headings : null));
  /** The page a line drawn on the script has come to. */
  const across = useRef<{ from: Spot; pages: ReturnType<typeof followPages>; stop: () => void } | null>(null);
  /** The pointer while drawing a line, after lining up. */
  const drawEnd = useRef<NormalizedPoint | null>(null);

  /** The pointer moved so that the points it drags line up. `place` gives those points for a pointer. */
  const pullPointer = (pu: NormalizedPoint, moving: string[], e: At, place: (at: NormalizedPoint) => NormalizedPoint[]): NormalizedPoint => {
    const boxAt = (at: NormalizedPoint) => unionBox(place(at).map((point) => pointBox({ x: point.x * sheetPt.widthPt, y: point.y * sheetPt.heightPt })))!;
    const by = guides.snap(boxAt(pu), moving, e);
    const next = { x: pu.x + by.dx / sheetPt.widthPt, y: pu.y + by.dy / sheetPt.heightPt };
    guides.show(boxAt(next));
    return next;
  };

  const begin = (drag: MarkDrag) => {
    dragRef.current = drag;
    drawEnd.current = null;
    if (drag.type !== "draw") return;
    const from = { page: pageNum, ...drag.start };
    useLineDraft.setState({ line: { start: from, end: from, onScript, newShot: false } });
    if (!onScript) return;
    void commands.scriptHeadings().then((found) => useLineDraft.setState({ headings: found }));
    let last: At = drag.by;
    const pages = followPages(from, drag.by, () => latest.current.drawTo(last));
    // The page the line was begun on can go away, and what it does with the pointer then goes on here.
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!mounted.current) latest.current.drawTo(e);
    };
    const onUp = (e: PointerEvent) => void (!mounted.current && latest.current.finishDraw(e));
    const onCancel = () => void (!mounted.current && latest.current.cancel());
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    across.current = {
      from,
      pages,
      stop: () => {
        pages.stop();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      },
    };
  };

  /** Runs the line being drawn on to the pointer, which can be on another page by now. */
  const drawTo = (e: At, on?: NormalizedPoint) => {
    const drag = dragRef.current;
    if (drag?.type !== "draw") return;
    const start = across.current?.from ?? { page: pageNum, ...drag.start };
    const spot = across.current?.pages.at(e) ?? { page: pageNum, ...on! };
    const newShot = onScript && (e.ctrlKey || e.metaKey);
    const line = (end: Spot) => useLineDraft.setState({ line: { start, end, onScript, newShot } });
    if (spot.page !== start.page) {
      drawEnd.current = null;
      guides.clear();
      return line(spot);
    }
    const endFor = (at: NormalizedPoint) => drawPreviewEnd(drag.start, at, snapDegrees, e.shiftKey);
    // Only the page the line was begun on knows what there is to line up with.
    drawEnd.current = mounted.current && pageNum === start.page ? pullPointer(spot, [], e, (at) => [endFor(at)]) : spot;
    line({ page: spot.page, ...endFor(drawEnd.current) });
  };

  const moveNote = (drag: Extract<MarkDrag, { type: "note-move" }>, dx: number, dy: number, page: { w: number; h: number; scale: number }, e: ReactPointerEvent) => {
    const f = drag.startFrame;
    const box = { left: (f.left + dx) * ptPerPx, top: (f.top + dy) * ptPerPx, right: (f.left + f.width + dx) * ptPerPx, bottom: (f.top + f.height + dy) * ptPerPx };
    const by = pullBox(guides, box, [drag.origin.id], e);
    updateText(drag.origin.id, noteMovePatch(f, dx + by.dx / ptPerPx, dy + by.dy / ptPerPx, page));
  };
  const resizeNote = ({ origin: note, startFrame, handle }: Extract<MarkDrag, { type: "note-resize" }>, dx: number, dy: number, page: { w: number; h: number; scale: number }) => {
    const live = toLegacyProject(drawing());
    updateText(
      note.id,
      noteResizePatch(note, startFrame, handle, dx, dy, page, getTextDisplayText(note, live), getTextLabelBold(note, live), note.labelItalic === true, note.fontFamily ?? live.defaultLine.fontFamily)
    );
  };
  const dragLabel = (drag: Extract<MarkDrag, { type: "label-move" | "label-resize" }>, dx: number, dy: number, scale: number) => {
    const { origin: line, which, startFrame, anchor } = drag;
    const live = toLegacyProject(drawing());
    const labels = getLineScriptLabels(line, live);
    const font = viewerFontShorthand(getLineFontFamily(line, live), startFrame.fontSize, getLineLabelBold(line, live), line.labelItalic === true);
    replaceLine(
      line.id,
      labelDragPatch({
        which,
        resizing: drag.type === "label-resize",
        handle: drag.type === "label-resize" ? drag.handle : null,
        startFrame,
        anchor,
        dx,
        dy,
        sampleText: (which === "primary" ? labels.primary : labels.secondary) ?? "",
        align: (which === "primary" ? line.labelAlign : line.secondaryAlign) ?? "left",
        scale,
        measure: (sample) => measureViewerText(sample, font),
      })
    );
  };

  /** `px` is the pointer in page pixels, with the size and scale of the page as it is on screen. */
  const move = (pu: NormalizedPoint, px: Px & { w: number; h: number; scale: number }, e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.type === "alt-clone") return;
    if (drag.type === "draw") return drawTo(e, pu);
    if (drag.type === "handle") {
      const { origin, handle } = drag;
      const pointsFor = (at: NormalizedPoint) => dragLinePoints(origin.points, handle, at, snapDegrees, e.shiftKey);
      const at = pullPointer(pu, [origin.id], e, (to) => pointsFor(to).slice(handle.index, handle.index + (handle.kind === "vertex" ? 1 : 2)));
      replaceLine(origin.id, { points: pointsFor(at) });
      return;
    }
    const dx = px.x - drag.startPx.x;
    const dy = px.y - drag.startPx.y;
    if (Math.hypot(dx, dy) < 1) return;
    if (drag.type === "note-move") moveNote(drag, dx, dy, px, e);
    else if (drag.type === "note-resize") resizeNote(drag, dx, dy, px);
    else dragLabel(drag, dx, dy, px.scale);
  };

  /** Where a line starts: its top end, whichever way it was drawn. */
  const lineStart = (start: Spot, end: Spot, found: FoundHeading[]) => {
    const { page, y } = topEnd(start, end);
    return { page, y, headings: found };
  };

  /** Adds the line that was drawn, with a new shot in the scene it starts in when headings are given. */
  const finishLine = (start: Spot, end: Spot, forNewShot?: FoundHeading[]) => {
    if (onFrame) {
      const at = (n: NormalizedPoint) => ({ x: n.x * width * ptPerPx, y: n.y * height * ptPerPx });
      const line = inkLine(drawing(), [at(start), at(end)], useSessionStore.getState().ink, activeTool === "arrow");
      breakUndoGroup();
      applyDrawing(edits.addMarks([line]));
      breakUndoGroup();
      useSessionStore.getState().select("mark", line.id);
      return;
    }
    // The shot and its line are one undo step.
    const shotId = forNewShot ? commands.newShotForLine(lineStart(start, end, forNewShot)) : linkedShotId;
    const now = toLegacyProject(drawing());
    const point = ({ x, y }: Spot) => ({ x, y });
    if (start.page === end.page) {
      const line = createLineFromShot(start.page, [point(start), point(end)], now, shotId);
      addDrawnLine([line], !!forNewShot);
      if (onScript) applyMarginContinuationTrim(line.id, pageHeightPt, "drawEnd");
      return;
    }
    const pieces = linePieces(start, end, (page) => drawing().script?.pages[page - 1]?.heightPt ?? pageHeightPt);
    addDrawnLine(pieces.map(({ page, points, marginContinuation }) => ({ ...createLineFromShot(page, points, now, shotId), marginContinuation })), !!forNewShot);
  };

  /** Lets go of the line being drawn. True when it was only a click, which draws nothing. */
  const finishDraw = (e: At, on?: NormalizedPoint): boolean => {
    const drag = dragRef.current;
    if (drag?.type !== "draw") return false;
    const start = across.current?.from ?? { page: pageNum, ...drag.start };
    const spot = across.current?.pages.at(e) ?? { page: pageNum, ...on! };
    const pulled = drawEnd.current;
    cancel();
    if (spot.page === start.page && distance(normalizedToPx(start, width, height), normalizedToPx(spot, width, height)) < CLICK_PX * touchScale()) return true;
    const end = spot.page === start.page ? { page: spot.page, ...finishDrawEnd(drag.start, pulled ?? spot, snapDegrees, e.shiftKey) } : spot;
    // Ctrl+drag: a new shot for this line.
    if (onScript && (e.ctrlKey || e.metaKey)) void commands.scriptHeadings().then((found) => finishLine(start, end, found));
    else finishLine(start, end);
    return false;
  };

  /** Ends the drag. True when it was only a click with a drawing tool, which draws nothing. */
  const up = (pu: NormalizedPoint, e: ReactPointerEvent): boolean => {
    const drag = dragRef.current;
    if (!drag) return false;
    if (drag.type === "draw") return finishDraw(e, pu);
    cancel();
    // Lines run past the margin only on the script.
    const trim = (id: string | null, from: MarginTrimHint) => {
      if (id && onScript) applyMarginContinuationTrim(id, pageHeightPt, from);
    };
    let changed: string | null = null;
    let from: MarginTrimHint = "center";
    if (drag.type === "alt-clone") {
      const copy = cloneLine(drag.origin, pageNum);
      copy.points = clonedLinePoints(drag.origin.points, pu);
      addLine(copy);
      changed = copy.id;
    } else if (drag.type === "handle") {
      changed = drag.origin.id;
      from = trimmedFrom(drag);
    }
    trim(changed, from);
    return false;
  };
  const cancel = () => {
    if (dragRef.current?.type === "draw") useLineDraft.setState({ line: null });
    across.current?.stop();
    across.current = null;
    dragRef.current = null;
  };

  const mounted = useRef(true);
  const latest = useRef({ drawTo, finishDraw, cancel });
  useEffect(() => {
    latest.current = { drawTo, finishDraw, cancel };
  });
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  /** This page's piece of the line being drawn. */
  const piece = useMemo(() => {
    if (!drawn) return undefined;
    if (drawn.start.page === drawn.end.page) return [drawn.start, drawn.end];
    return linePieces(drawn.start, drawn.end, () => pageHeightPt).find(({ page }) => page === pageNum)?.points;
  }, [drawn, pageHeightPt, pageNum]);
  const [a, b] = piece ? piece.map((point) => normalizedToPx(point, width, height)) : [];
  /** The number of the shot it will be, over its top end. */
  const number = useMemo(() => {
    if (!drawn || !onScript || topEnd(drawn.start, drawn.end).page !== pageNum) return "";
    if (drawn.newShot) return headings ? commands.nextShotLabel(lineStart(drawn.start, drawn.end, headings)) : "";
    const { project: whole } = useProjectStore.getState();
    const found = edits.findShot(whole, linkedShotId);
    return found ? shotIdLabel(whole, found.sceneIndex, found.shotIndex) : "";
  }, [drawn, headings, linkedShotId, pageNum]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = a && b && (a.y <= b.y ? a : b);
  /** The line being drawn. */
  const layer: ReactNode = a && b && (
    <g pointerEvents="none">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#4a9eff" strokeWidth={2 * labelScale} strokeDasharray={`${4 * labelScale} ${4 * labelScale}`} />
      {number && (
        <text x={top!.x} y={top!.y - 4 * labelScale} fill="#4a9eff" fontSize={project.defaultLine.fontSizePt * labelScale} fontFamily={project.defaultLine.fontFamily} fontWeight={700} textAnchor="middle">
          {number}
        </text>
      )}
    </g>
  );
  return { begin, move, up, cancel, layer };
}
