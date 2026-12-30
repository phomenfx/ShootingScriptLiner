/** Moving around: jumping, zoom, layouts, the table and undo. */
import { findShot, updateSettings } from "../model/edits";
import { findFrame } from "../model/frames";
import { placeOf } from "../model/schedule";
import { findSetup } from "../model/setups";
import { findHeadings, scenePage, type FoundHeading } from "../model/sceneDetect";
import {
  breakUndoGroup,
  redoProject,
  undoProject,
  useProjectStore,
} from "../stores/projectStore";
import { currentSheet, drawing, setStageZoom, showsScript, stageZoom } from "../stores/drawing";
import { usePrefsStore } from "../stores/prefsStore";
import { isOnSet, useSessionStore } from "../stores/sessionStore";
import { isFrameSheet } from "../model/sheets";
import type { ViewerLayoutMode } from "../types/viewerLayout";
import { scriptFileForExport } from "./exporting";
import { scriptLayout } from "./find";
import { notify, project, session } from "./shared";
import { forgetSharedChange } from "./rooms";
import { closeFrame, drawnFrameId, keepCutFrames } from "./frames";
import { followChange, showTab } from "./sheets";

/** Shows a page of the script. */
export function turnToPage(page: number): void {
  session().setViewerPage(page);
  session().setActivePage(page);
}

/** Turns the script to a shot's first line. Undefined when it has none. */
export function turnToShot(shotId: string) {
  const marks = project().marks.filter((m) => m.kind !== "image" && m.shotId === shotId);
  const mark = marks.find((m) => m.kind === "line") ?? marks[0];
  if (!mark) return undefined;
  turnToPage(mark.page);
  return mark;
}

/** Opens the page of a shot's first line and keeps the shot selected. Returns false when it has none. */
export function jumpToShot(shotId: string): boolean {
  if (!turnToShot(shotId)) return false;
  session().setTab("script");
  session().select("shot", shotId);
  return true;
}

/** Headings in the script's own text, with where they are. None when it can't be read. */
export async function scriptHeadings(): Promise<FoundHeading[]> {
  try {
    const file = await scriptFileForExport();
    return file ? findHeadings((await scriptLayout(file)).map(({ lines }) => lines)) : [];
  } catch {
    return [];
  }
}

/**
 * Shows the page a scene starts on: its heading found in the script text, or
 * else the first page with one of its shots' marks.
 */
export async function jumpToScene(sceneId: string): Promise<boolean> {
  const p = project();
  const index = p.scenes.findIndex((s) => s.id === sceneId);
  const scene = p.scenes[index];
  if (!scene) return false;
  let page = scenePage(p, index, await scriptHeadings());
  if (!page) {
    const shotIds = new Set(scene.shots.map((s) => s.id));
    const pages = p.marks.filter((m) => m.kind !== "image" && m.shotId && shotIds.has(m.shotId)).map((m) => m.page);
    if (pages.length) page = Math.min(...pages);
  }
  session().select("scene", sceneId);
  if (!page) {
    notify(`Scene ${index + 1} wasn't found in the script text and has no marks yet.`);
    return false;
  }
  session().setTab("script");
  session().setViewerPage(page);
  session().setActivePage(page);
  return true;
}

/** The table of the shots or setups, whichever was used last. */
export function openTable(): void {
  if (session().tableOf === "schedule") session().setTableOf("shots");
  showTab("table");
}

export function openSchedule(): void {
  session().setTableOf("schedule");
  showTab("table");
}

/** Alt+T: opens the table with the table used last, or goes back to the tab before it. */
export function toggleTableView(): void {
  const { tab, tabBefore } = session();
  showTab(tab === "table" ? tabBefore : "table");
}

export function deselect(): void {
  const s = session();
  if (isOnSet(s)) return; // a shot is always up
  keepCutFrames();
  if (s.selection || s.pathDrawing > 0) return s.clearSelection();
  // With nothing picked, Escape puts the tool down, then goes back to all frames.
  if (drawnFrameId()) {
    if (s.activeTool !== "select") s.setActiveTool("select");
    else closeFrame();
  }
}

const ZOOM_STEP_PERCENT = 10;

/** With all storyboard frames showing, zooming changes how many go across. */
function zoomFrames(by: 1 | -1): boolean {
  if (!isFrameSheet(currentSheet()) || drawing().script) return false;
  const { boardView, frameColumns, setFrameColumns } = session();
  if (boardView !== "pages") setFrameColumns(boardView, frameColumns[boardView] - by);
  return true;
}

export function zoomIn(): void {
  if (zoomFrames(1)) return;
  setStageZoom(stageZoom() + ZOOM_STEP_PERCENT);
}

export function zoomOut(): void {
  if (zoomFrames(-1)) return;
  setStageZoom(stageZoom() - ZOOM_STEP_PERCENT);
}

/** 100% fits the current view in the script area. */
export function zoomToFit(): void {
  setStageZoom(100);
  if (showsScript(session().tab)) useSessionStore.setState((s) => ({ fits: s.fits + 1 }));
}

export function setViewMode(mode: ViewerLayoutMode): void {
  usePrefsStore.getState().setViewerLayoutMode(mode);
  if (mode === "single") session().setActivePage(session().viewerPage);
}

/** Book spread: page 1 sits alone, like a title page. Saved with the project. */
export function setFirstPageAlone(firstPageAlone: boolean): void {
  breakUndoGroup();
  useProjectStore.getState().apply(
    updateSettings((settings) => ({ ...settings, drawing: { ...settings.drawing, firstPageAlone } }))
  );
}

export function toggleSnap(): void {
  const current = session();
  current.setSnapEnabled(!current.snapEnabled);
}

/** Drops a selection that points at something an undo or redo removed. */
function dropStaleSelection(): void {
  const selection = session().selection;
  if (!selection) return;
  const p = project();
  const exists = (id: string) =>
    selection.kind === "mark"
      ? drawing().marks.some((m) => m.id === id)
      : selection.kind === "shot"
        ? !!findShot(p, id)
        : selection.kind === "setup"
          ? !!findSetup(p, id)
          : selection.kind === "frame"
            ? !!findFrame(p, id)
          : selection.kind === "day"
            ? !!p.days?.some((day) => day.id === id)
          : selection.kind === "block"
            ? !!placeOf(p, id)
          : p.scenes.some((s) => s.id === id);
  if (!selection.ids.every(exists)) session().clearSelection();
}

export function undo(): void {
  const before = project();
  forgetSharedChange();
  undoProject();
  followChange(before);
  dropStaleSelection();
}

export function redo(): void {
  const before = project();
  forgetSharedChange();
  redoProject();
  followChange(before);
  dropStaleSelection();
}
