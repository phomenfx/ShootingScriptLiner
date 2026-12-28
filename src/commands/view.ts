/** Moving around: jumping, zoom, layouts, Scenes views and undo. */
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
import { currentSheet, drawing, setStageZoom, stageZoom } from "../stores/drawing";
import { usePrefsStore } from "../stores/prefsStore";
import { isOnSet, useSessionStore } from "../stores/sessionStore";
import { isFrameSheet } from "../model/sheets";
import type { ViewerLayoutMode } from "../types/viewerLayout";
import { scriptFileForExport } from "./exporting";
import { notify, project, session } from "./shared";
import { forgetSharedChange } from "./rooms";
import { closeFrame, drawnFrameId } from "./frames";
import { followChange } from "./sheets";

/** Turns the script to a shot's first line. Undefined when it has none. */
export function turnToShot(shotId: string) {
  const marks = project().marks.filter((m) => m.kind !== "image" && m.shotId === shotId);
  const mark = marks.find((m) => m.kind === "line") ?? marks[0];
  if (!mark) return undefined;
  session().setViewerPage(mark.page);
  session().setActivePage(mark.page);
  return mark;
}

/** Opens the page of a shot's first line and keeps the shot selected. Returns false when it has none. */
export function jumpToShot(shotId: string): boolean {
  if (!turnToShot(shotId)) return false;
  session().setTab("script");
  session().select("shot", shotId);
  return true;
}

/** Headings read from the script text, kept while the same script stays open. */
let headingCache: { key: string; found: FoundHeading[] } | null = null;

async function scriptHeadings(): Promise<FoundHeading[]> {
  const file = await scriptFileForExport();
  if (!file) return [];
  const key = `${file.name}:${file.size}`;
  if (headingCache?.key === key) return headingCache.found;
  try {
    const { readScriptLines } = await import("../io/scriptText");
    const found = findHeadings(await readScriptLines(file));
    headingCache = { key, found };
    return found;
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

/** Shows the scenes as a list or a table, opening the Scenes panel if it was closed (or behind Properties in a small window). */
export function showScenesView(view: "list" | "table"): void {
  const session = useSessionStore.getState();
  usePrefsStore.getState().setPanelCollapsed("scenes", false);
  // The table opens on what the tab is about.
  if (view === "table" && session.scenesView !== "table" && currentSheet()?.startsWith("setup:")) session.setTableOf("setups");
  session.setScenesView(view);
  session.setCompactPanel("scenes");
}

/** Alt+T: switches the Scenes panel between list and table. */
export function toggleScenesView(): void {
  showScenesView(useSessionStore.getState().scenesView === "table" ? "list" : "table");
}

export function deselect(): void {
  const s = session();
  if (isOnSet(s)) return; // a shot is always up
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
  session().setFrameColumns(session().frameColumns - by);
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
