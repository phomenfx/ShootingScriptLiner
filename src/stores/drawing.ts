/*
 * What the drawing tools read and change: the script, or the sheet of the tab
 * in front. On the script everything goes straight to the project.
 */
import { createContext, useContext, useRef } from "react";
import type { Edit } from "../model/edits";
import { findSetup } from "../model/setups";
import { findFrame } from "../model/frames";
import { boardSheet, frameSheet, onSheet, setupSheet, sheetView, type SheetRef } from "../model/sheets";
import { fieldOn } from "../model/shotFields";
import type { Project } from "../model/types";
import { applyIntoLastStep, useProjectStore } from "./projectStore";
import { usePrefsStore } from "./prefsStore";
import { useSessionStore, type StageTab, type TableOf } from "./sessionStore";

type Where = { tab: StageTab; planId: string | null; boardId: string | null; boardView: "frames" | "pages"; frameId: string | null };

/** The tab in front. Setups turned off in Settings have no tab. */
export const shownTab = (project: Project, tab: StageTab): StageTab => (tab === "setups" && !fieldOn(project, "setup") ? "script" : tab);

/** The table on the Shot list tab. Without setups there is no table of them. */
export const shownTable = (project: Project, tableOf: TableOf): TableOf => (tableOf === "setups" && !fieldOn(project, "setup") ? "shots" : tableOf);

/** The script shows on a tab of its own, and beside the takes. */
export const showsScript = (tab: StageTab): boolean => tab === "script" || tab === "onset";

/** The setup whose plan is open: the last one used, or the first there is. */
export const openSetupId = (project: Project, planId: string | null): string | undefined =>
  findSetup(project, planId ?? undefined)?.setup.id ?? project.scenes.flatMap((scene) => scene.setups ?? [])[0]?.id;

/** The storyboard page that is open: the last one used, or the first there is. */
export const openBoardId = (project: Project, boardId: string | null): string | undefined =>
  (project.boards?.find((board) => board.id === boardId) ?? project.boards?.[0])?.id;

/** The frame being drawn on, if it is still there. */
export const openFrameId = (project: Project, { boardView, frameId }: Pick<Where, "boardView" | "frameId">): string | undefined =>
  boardView === "frames" ? findFrame(project, frameId)?.frame.id : undefined;

function refFor(project: Project, { tab, planId, boardId, ...board }: Where): SheetRef {
  const shown = shownTab(project, tab);
  if (shown === "setups") return setupSheet(openSetupId(project, planId) ?? "");
  if (shown === "storyboards") {
    if (board.boardView === "pages") return boardSheet(openBoardId(project, boardId) ?? "");
    // With all frames showing there is no page to draw on, and nothing is drawn.
    return frameSheet(openFrameId(project, board) ?? "");
  }
  // A table has no page to draw on.
  if (shown === "shotlist") return boardSheet("");
  return null;
}

/** The page the tab in front draws on. */
export const currentSheet = (): SheetRef => refFor(useProjectStore.getState().project, useSessionStore.getState());

/** The project as the drawing tools see it. */
export const drawing = (): Project => sheetView(useProjectStore.getState().project, currentSheet());

let watcher: ((before: Project, after: Project) => void) | null = null;

/** Hears about every drawing made with the tools, but not about undo and redo. */
export const watchDrawing = (heard: (before: Project, after: Project) => void): void => void (watcher = heard);

export function applyDrawing(edit: Edit): void {
  const before = useProjectStore.getState().project;
  useProjectStore.getState().apply(onSheet(currentSheet(), edit));
  const after = useProjectStore.getState().project;
  if (after !== before) watcher?.(before, after);
}

export const applyDrawingIntoLastStep = (edit: Edit): void => applyIntoLastStep(onSheet(currentSheet(), edit));

/** Set around a page, so what is drawn on it stays that page's. Outside one, the tab in front counts. */
export const SheetContext = createContext<SheetRef | undefined>(undefined);

export function useSheetRef(): SheetRef {
  const around = useContext(SheetContext);
  const tab = useSessionStore((s) => s.tab);
  const planId = useSessionStore((s) => s.planId);
  const boardId = useSessionStore((s) => s.boardId);
  const boardView = useSessionStore((s) => s.boardView);
  const frameId = useSessionStore((s) => s.frameId);
  const front = useProjectStore((s) => refFor(s.project, { tab, planId, boardId, boardView, frameId }));
  return around === undefined ? front : around;
}

/** The project as this page sees it. The script waits while another tab is in front, so drawing there doesn't redraw it. */
export function useDrawing(): Project {
  const ref = useSheetRef();
  const waiting = useSessionStore((s) => ref === null && !showsScript(shownTab(useProjectStore.getState().project, s.tab)));
  const last = useRef<Project | null>(null);
  return useProjectStore((s) => {
    if (waiting && last.current) return last.current;
    return (last.current = sheetView(s.project, ref));
  });
}

/** The project, as it was last while this isn't in use: a closed dialog doesn't follow every change. */
export function useProjectWhile(inUse: boolean): Project {
  const last = useRef<Project | null>(null);
  return useProjectStore((s) => (last.current && !inUse ? last.current : (last.current = s.project)));
}

/* ---------- zoom ---------- */

const zoomTab = () => {
  const tab = shownTab(useProjectStore.getState().project, useSessionStore.getState().tab);
  return showsScript(tab) ? null : (tab as Exclude<StageTab, "script" | "onset">);
};

/** Zoom of the tab in front, in percent. Each tab keeps its own. */
export const stageZoom = (): number => {
  const tab = zoomTab();
  if (tab === "shotlist") return usePrefsStore.getState().tableZoom * 100;
  return tab ? useSessionStore.getState().sheetZoom[tab] : usePrefsStore.getState().viewerZoomPercent;
};

export function setStageZoom(percent: number): void {
  const tab = zoomTab();
  if (tab === "shotlist") usePrefsStore.getState().setTableZoom(percent / 100);
  else if (tab) useSessionStore.getState().setSheetZoom(tab, percent);
  else usePrefsStore.getState().setViewerZoomPercent(percent);
}

/** The zoom of the page this is on. */
export function useStageZoom(): number {
  const ref = useSheetRef();
  const script = usePrefsStore((s) => s.viewerZoomPercent);
  const sheets = useSessionStore((s) => s.sheetZoom);
  return !ref ? script : ref.startsWith("setup:") ? sheets.setups : sheets.storyboards;
}
