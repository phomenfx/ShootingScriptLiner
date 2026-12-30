import type { TableFilter, TableSort } from "../model/shotTable";
import type { SheetKind } from "../model/sheetPdf";
import type { ProjectSettings } from "../model/types";
/**
 * What is going on in this window right now: selection, tool, page, open
 * dialogs, clipboard, the loaded script PDF. None of it is saved.
 */
import type { FindMatch, TextLine } from "../model/findText";
import type { MarkToCheck } from "../model/followText";
import type { OutlineClip } from "../model/outlineClipboard";
import { DEFAULT_PDF_OPTIONS, type PdfExportOptions } from "../model/pdfOptions";
import { create } from "zustand";
import type { Mark, PlanScale } from "../model/types";
import type { ActiveTool } from "../types/annotations";
import type { PlanTool } from "../lib/planItems";
import type { RoomShape } from "../lib/planWalls";
import { clampViewerZoomPercent } from "../lib/appPreferences";
import { usePrefsStore } from "./prefsStore";

/** One or more things of one kind. A single ID until multi-select exists. */
type SelectionKind = "scene" | "shot" | "setup" | "frame" | "mark" | "day" | "block";
type Selection = { kind: SelectionKind; ids: string[] } | null;

/** The tabs above the page. */
export type SetupTab = "setup" | "plan" | "values";
export type StageTab = "script" | "setups" | "storyboards" | "table" | "onset";

/** What the table on the Table tab lists. */
export type TableOf = "shots" | "setups" | "schedule";

/** What frames are drawn with: a shade is wide, light, and lies behind the lines. */
export type Ink = { color: string; widthPt: number; shade?: boolean };

/** A message in the page, with a button when there is something to do about it. */
export type Notice =
  | string
  | {
      text: string;
      action?: { label: string; run: () => void };
      /** Shown over the drawing, one at a time, so the page under the pointer stays where it is. */
      over?: boolean;
      /** A short word that needs nothing done. It lies over the top of the window for a moment, so nothing moves. */
      brief?: boolean;
    };

/** Whether the schedule is what is seen. */
export const onSchedule = (s: { tab: StageTab; tableOf: TableOf }): boolean => s.tab === "table" && s.tableOf === "schedule";

/** Whether the On set tab is what is seen. */
export const isOnSet = (s: { tab: StageTab }): boolean => s.tab === "onset";

/** Whether the Outliner is beside the page. The tables of shots and setups list the same, and On set has its own. */
export const hasOutliner = (s: { tab: StageTab; tableOf: TableOf }): boolean => !isOnSet(s) && (s.tab !== "table" || onSchedule(s));

const isOver = (notice: Notice): boolean => typeof notice !== "string" && !!notice.over;

export type ConfirmOption = { label: string; checked: boolean };

export type ConfirmRequest = {
  message: string;
  /** Gets the state of each checkbox in `options`. */
  onYes: (checked: boolean[]) => void;
  /** Checkboxes shown under the message. */
  options?: ConfirmOption[];
  /** Names the action on the confirm button, such as "Delete" or "Replace project". */
  confirmLabel?: string;
  /** The action destroys something. */
  danger?: boolean;
  /** A second answer, when declining is not the same as closing the question. */
  other?: { label: string; onPick: () => void };
};

type SessionState = {
  selection: Selection;
  /** The tab in front, and what each of the drawing tabs has open. */
  tab: StageTab;
  setTab: (tab: StageTab) => void;
  planId: string | null;
  setPlanId: (setupId: string) => void;
  boardId: string | null;
  setBoardId: (boardId: string) => void;
  /** Zoom on the drawing tabs. The script's is a preference. */
  sheetZoom: { setups: number; storyboards: number };
  setSheetZoom: (tab: "setups" | "storyboards", percent: number) => void;
  /** Which tab a linked mark shows in Properties: its own form or its shot's. */
  markTab: "own" | "shot";
  /** Which part of a setup Properties shows. It stays while going from setup to setup. */
  setupTab: SetupTab;
  setSetupTab: (tab: SetupTab) => void;
  /** The Storyboards tab: frames in order, or the pages for free drawing. */
  boardView: "frames" | "pages";
  setBoardView: (view: "frames" | "pages") => void;
  /** The frame being drawn on. Null: all of them show. */
  frameId: string | null;
  setFrameId: (id: string | null) => void;
  /** How many frames go across. */
  frameColumns: number;
  setFrameColumns: (columns: number) => void;
  /** Shows the frame before faintly under the one being drawn. */
  traceFrame: boolean;
  setTraceFrame: (on: boolean) => void;
  ink: Ink;
  setInk: (ink: Ink) => void;
  /** The frame shown full screen. */
  presenting: string | null;
  setPresenting: (frameId: string | null) => void;
  /** One segment of the selected line. Cleared with the selection. Not saved. */
  lineSegment: { lineId: string; index: number } | null;
  /** One point of the selected pen path. Cleared with the selection. Not saved. */
  pathPoint: { markId: string; index: number } | null;
  /** Points placed on the Pen path being drawn (0: none). */
  pathDrawing: number;
  setPathDrawing: (points: number) => void;
  /** The shot table's search and filters, kept while it is out of sight. */
  tableSearch: string;
  setTableSearch: (search: string) => void;
  tableFilters: TableFilter[];
  setTableFilters: (filters: TableFilter[]) => void;
  /** What the table on the Table tab lists, and the order setups are in. */
  tableOf: TableOf;
  setTableOf: (tableOf: TableOf) => void;
  /** The tab that was in front before the table, to go back to. */
  tabBefore: StageTab;
  setupOrder: "script" | "shooting";
  setSetupOrder: (setupOrder: "script" | "shooting") => void;
  /** The column the table is sorted by. */
  tableSort: TableSort | null;
  setTableSort: (sort: TableSort | null) => void;
  setPathPoint: (point: { markId: string; index: number } | null) => void;
  /** Where along a wall it was last clicked, as a share of its length: a new corner goes there. */
  wallSpot: { id: string; share: number } | null;
  setWallSpot: (spot: { id: string; share: number } | null) => void;
  /** Scenes folded in the Outliner. */
  collapsedSceneIds: Record<string, true>;
  activeTool: ActiveTool;
  /** What the plan tool places. */
  planKind: PlanTool;
  /** The plan tool stays on after it places something. */
  placeSeveral: boolean;
  /** Who the next actor placed is, when picked from the cast. */
  nextActor: string | null;
  setPlanKind: (kind: PlanTool, how?: { several?: boolean; actor?: string | null }) => void;
  /** Scenes whose frames are folded away on the storyboard. */
  foldedFrames: string[];
  setFoldedFrames: (sceneIds: string[]) => void;
  /** Days folded on the schedule. */
  foldedDays: string[];
  setFoldedDays: (dayIds: string[]) => void;
  /** What is in setups open on the schedule, by item, so each part of a split setup opens by itself. */
  openSetups: string[];
  setOpenSetups: (itemIds: string[]) => void;
  /** What is in scenes folded on the schedule, by item. Its list folds its own. */
  foldedScenes: string[];
  setFoldedScenes: (itemIds: string[]) => void;
  /** The day the On set tab is on when no shot says so: "" is what is on no day, and null not chosen yet. */
  onSetDay: string | null;
  /** The shot that was up last. It is up again on coming back to the tab, or when undo takes a new one away. */
  shotBefore: string | null;
  /** On set shows the sound recorded with no shot. */
  soundOnly: boolean;
  /** The take that was picked. Null: the last one. */
  takeId: string | null;
  /** The take being timed, and since when. Not saved. */
  takeTimer: { id: string; from: number } | null;
  /** A line on the script to bring into view beside the takes, once. */
  lookAt: string | null;
  setOnSet: (patch: Partial<Pick<SessionState, "onSetDay" | "shotBefore" | "soundOnly" | "takeId" | "takeTimer" | "lookAt">>) => void;
  /** The schedule's row that was clicked: a setup can have several. Cleared with the selection. */
  dayRow: string | null;
  /** Selects what a row of the schedule is of. */
  selectDayRow: (rowId: string, kind: SelectionKind, id: string) => void;
  /** Which shape the Room tool puts down. */
  roomShape: RoomShape;
  setRoomShape: (shape: RoomShape) => void;
  /** Writes the length of every wall on plans drawn to scale. */
  showSizes: boolean;
  setShowSizes: (on: boolean) => void;
  /** Waiting for a choice of feet, meters or neither: what to do with the answer. */
  scaleQuestion: ((unit: PlanScale["unit"] | null) => void) | null;
  askScale: (answer: SessionState["scaleQuestion"]) => void;
  /** Pictures or PDFs of storyboards being cut into frames. */
  boardFiles: File[] | null;
  setBoardFiles: (files: File[] | null) => void;
  /** Setups whose blank plan is to stay without a scale. */
  sketches: string[];
  setSketches: (setupIds: string[]) => void;
  /** Shows what other setups have in the same room, faintly. */
  showOthers: boolean;
  setShowOthers: (on: boolean) => void;
  /** Which shape the Shape tool draws. */
  shapeKind: string;
  /** The Import shot list dialog, and a file's text handed to it (a drop on the table). */
  importOpen: boolean;
  /** The Export lined PDF dialog and its choices (kept for the session). */
  pdfExportOpen: boolean;
  pdfOptions: PdfExportOptions;
  shotListPdfOpen: boolean;
  /** The export dialog for storyboards, setups and gear, with the kinds ticked in it. */
  sheetPdfKinds: SheetKind[] | null;
  importText: { text: string; name: string } | null;
  /** Shots and scenes hidden from the table for now (Alt+H shows them). Not saved. */
  hiddenTableRows: string[];
  /** Snap button. Shift still snaps while this is off. Not saved with the project. */
  snapEnabled: boolean;
  /** How far the action bar has been dragged from its automatic spot, in page pixels. */
  actionBarOffset: { x: number; y: number };
  /** In-app clipboard for marks. */
  clipboard: Mark[] | null;
  /** Copied shots or scenes from the Outliner. Only one of the two clipboards is filled. */
  outlineClipboard: OutlineClip | null;
  /** Find on script (Ctrl+F). */
  find: { open: boolean; query: string; matches: FindMatch[]; index: number; busy: boolean };
  setFind: (patch: Partial<SessionState["find"]>) => void;
  /** Coverage check: marks script text no line covers. `text` is what to check on each page, once it is read. */
  coverage: { on: boolean; text: TextLine[][] | null };
  setCoverage: (patch: Partial<SessionState["coverage"]>) => void;
  /** Marks to look at after a script update, stepped through in a bar over the script. */
  toCheck: { items: MarkToCheck[]; index: number };
  setToCheck: (toCheck: SessionState["toCheck"]) => void;
  /** On a narrow window, the one side panel that is open (null: none). */
  compactPanel: "properties" | "scenes" | null;
  setCompactPanel: (panel: "properties" | "scenes" | null) => void;
  /** Goes up when the script is asked to fit its view, which puts it back in the middle too. */
  fits: number;
  /** A pen has been used here: fingers scroll instead of drawing (Auto setting). */
  stylusSeen: boolean;
  setStylusSeen: (seen: boolean) => void;
  /** The project check under the page (View menu). */
  projectCheckOpen: boolean;
  setProjectCheckOpen: (open: boolean) => void;
  /** Search everything. */
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  /** The scene the Add coverage dialog is open for. */
  coverageFor: string | null;
  setCoverageFor: (sceneId: string | null) => void;
  restorePointsOpen: boolean;
  setRestorePointsOpen: (open: boolean) => void;
  settingsOpen: boolean;
  /** Section to show when Settings opens (then cleared). */
  settingsSection: string | null;
  confirm: ConfirmRequest | null;
  /** Messages shown in the page: skipped records, script warnings, errors. */
  notices: Notice[];
  /** Primary navigation page (1-based); book spread uses the left page. */
  viewerPage: number;
  /** Page that receives paste and the focus outline (1-based). */
  activePage: number;
  pdfPageCount: number;
  /** Height of the active page in points. */
  scriptPageHeightPt: number;
  scriptPdfFile: File | null;

  select: (kind: SelectionKind, id: string) => void;
  /** Several marks at once (a drag box or Shift/Ctrl-click). An empty list clears. */
  selectMarks: (ids: string[]) => void;
  /** Several shots, scenes or storyboard frames (Ctrl- or Shift-click). */
  selectMany: (kind: "scene" | "shot" | "frame", ids: string[]) => void;
  clearSelection: () => void;
  setLineSegment: (lineId: string, index: number) => void;
  clearLineSegment: () => void;
  setMarkTab: (tab: "own" | "shot") => void;
  setSceneCollapsed: (sceneId: string, collapsed: boolean) => void;
  setCollapsedScenes: (sceneIds: string[]) => void;
  setActiveTool: (tool: ActiveTool) => void;
  setShapeKind: (kind: string) => void;
  setImportOpen: (open: boolean) => void;
  setPdfExportOpen: (open: boolean) => void;
  setPdfOptions: (options: PdfExportOptions) => void;
  setShotListPdfOpen: (open: boolean) => void;
  setSheetPdfKinds: (kinds: SheetKind[] | null) => void;
  setImportText: (file: { text: string; name: string } | null) => void;
  hideTableRow: (id: string) => void;
  showAllTableRows: () => void;
  setSnapEnabled: (on: boolean) => void;
  setActionBarOffset: (offset: { x: number; y: number }) => void;
  setClipboard: (marks: Mark[] | null) => void;
  setOutlineClipboard: (clip: OutlineClip | null) => void;
  setSettingsOpen: (open: boolean, section?: string) => void;
  setConfirm: (confirm: ConfirmRequest | null) => void;
  /**
   * The open project's export choices. Kept here, outside undo, and written into
   * the project file when it is saved (and read back when it is opened).
   */
  exportChoices: NonNullable<ProjectSettings["exportChoices"]>;
  setExportChoices: (choices: NonNullable<ProjectSettings["exportChoices"]>) => void;
  addNotices: (notices: string[]) => void;
  /** A short confirmation that clears itself after a few seconds (warnings and errors stay until dismissed). */
  flashNotice: (notice: Notice) => void;
  clearNotice: (notice: Notice) => void;
  dismissNotice: (index: number) => void;
  setViewerPage: (page: number) => void;
  setActivePage: (page: number) => void;
  setPdfPageCount: (count: number) => void;
  setScriptPageHeightPt: (pt: number) => void;
  setScriptPdfFile: (file: File | null) => void;
  /** Back to a fresh window, for New and Open. */
  reset: () => void;
};

function clampPage(page: number, pageCount: number): number {
  const max = pageCount > 0 ? pageCount : 9999;
  return Math.max(1, Math.min(max, Math.floor(page)));
}

/** Tools only one tab has. */
const isTabTool = (tool: ActiveTool) => tool === "plan" || tool === "arrow" || tool === "push" || tool === "pull" || tool === "crop";

const DEFAULT_INK: Ink = { color: "#212121", widthPt: 2.5 };
const MAX_COLUMNS = 6;

/** Marks picked on one page are let go when another comes up. A setup is too, by leaving its tab. */
/** Whether what is selected is still at hand on another tab. */
const keepsWith = (selection: Selection) => !selection || !["frame", "day", "block"].includes(selection.kind);

const withoutMarks = (s: SessionState): Partial<SessionState> => (s.selection?.kind === "mark" ? { selection: null, lineSegment: null, pathPoint: null } : {});

export const useSessionStore = create<SessionState>((set, get) => ({
  selection: null,
  tab: "script",
  setTab: (tab) => set((s) => (s.tab === tab ? s : { tab, ...(tab === "table" ? { tabBefore: s.tab } : {}), ...(s.tab === "onset" && s.selection?.kind === "shot" ? { shotBefore: s.selection.ids[0]! } : {}), ...withoutMarks(s), ...(keepsWith(s.selection) ? {} : { selection: null }), ...((tab === "script" && s.activeTool === "eraser") || isTabTool(s.activeTool) ? { activeTool: "select" as const } : {}) })),
  planId: null,
  setPlanId: (planId) => set((s) => (s.planId === planId ? s : { planId, ...withoutMarks(s) })),
  boardId: null,
  setBoardId: (boardId) => set((s) => (s.boardId === boardId ? s : { boardId, ...withoutMarks(s) })),
  sheetZoom: { setups: 100, storyboards: 100 },
  setSheetZoom: (tab, percent) => set((s) => ({ sheetZoom: { ...s.sheetZoom, [tab]: clampViewerZoomPercent(percent) } })),
  markTab: "own",
  setupTab: "setup",
  boardView: "frames",
  setBoardView: (boardView) =>
    set((s) => (s.boardView === boardView ? s : { boardView, frameId: null, ...withoutMarks(s), ...(s.selection?.kind === "frame" ? { selection: null } : {}), activeTool: "select" as const })),
  frameId: null,
  // Drawing is on the frame's marks, so the frame itself is let go: Delete must not remove it.
  setFrameId: (frameId) =>
    set((s) => (s.frameId === frameId ? s : { frameId, selection: null, lineSegment: null, pathPoint: null, ...(frameId ? {} : { activeTool: "select" as const }) })),
  frameColumns: 3,
  setFrameColumns: (columns) => set({ frameColumns: Math.max(1, Math.min(MAX_COLUMNS, columns)) }),
  traceFrame: false,
  setTraceFrame: (traceFrame) => set({ traceFrame }),
  ink: DEFAULT_INK,
  setInk: (ink) => set({ ink }),
  presenting: null,
  setPresenting: (presenting) => set({ presenting }),
  lineSegment: null, pathPoint: null, pathDrawing: 0,
  tableSearch: "",
  tableFilters: [],
  tableSort: null,
  tableOf: "shots",
  setTableOf: (tableOf) => set((s) => ({ tableOf, ...(keepsWith(s.selection) ? {} : { selection: null }), dayRow: null })),
  tabBefore: "script",
  setupOrder: "script",
  setSetupOrder: (setupOrder) => set({ setupOrder }),
  collapsedSceneIds: {},
  activeTool: "select",
  planKind: "camera",
  placeSeveral: false,
  nextActor: null,
  foldedFrames: [],
  setFoldedFrames: (foldedFrames) => set({ foldedFrames }),
  foldedDays: [],
  setFoldedDays: (foldedDays) => set({ foldedDays }),
  openSetups: [],
  setOpenSetups: (openSetups) => set({ openSetups }),
  foldedScenes: [],
  setFoldedScenes: (foldedScenes) => set({ foldedScenes }),
  onSetDay: null,
  shotBefore: null,
  soundOnly: false,
  takeId: null,
  takeTimer: null,
  lookAt: null,
  setOnSet: (patch) => set(patch),
  dayRow: null,
  selectDayRow: (dayRow, kind, id) => {
    get().select(kind, id);
    set({ dayRow });
  },
  setPlanKind: (planKind, { several = false, actor = null } = {}) => set({ planKind, activeTool: "plan", placeSeveral: several, nextActor: actor }),
  roomShape: "square",
  setRoomShape: (roomShape) => set({ roomShape }),
  showSizes: false,
  setShowSizes: (showSizes) => set({ showSizes }),
  scaleQuestion: null,
  askScale: (scaleQuestion) => set({ scaleQuestion }),
  boardFiles: null,
  setBoardFiles: (boardFiles) => set({ boardFiles }),
  sketches: [],
  setSketches: (sketches) => set({ sketches }),
  showOthers: false,
  setShowOthers: (showOthers) => set({ showOthers }),
  shapeKind: "rectangle",
  hiddenTableRows: [],
  importOpen: false,
  pdfExportOpen: false,
  pdfOptions: DEFAULT_PDF_OPTIONS,
  shotListPdfOpen: false,
  sheetPdfKinds: null,
  importText: null,
  snapEnabled: true,
  actionBarOffset: { x: 0, y: 0 },
  clipboard: null,
  outlineClipboard: null,
  find: { open: false, query: "", matches: [], index: 0, busy: false },
  setFind: (patch) => set((s) => ({ find: { ...s.find, ...patch } })),
  coverage: { on: false, text: null },
  setCoverage: (patch) => set((s) => ({ coverage: { ...s.coverage, ...patch } })),
  toCheck: { items: [], index: 0 },
  setToCheck: (toCheck) => set({ toCheck }),
  compactPanel: "properties",
  setCompactPanel: (compactPanel) => set({ compactPanel }),
  fits: 0,
  stylusSeen: false,
  setStylusSeen: (stylusSeen) => set({ stylusSeen }),
  projectCheckOpen: false,
  setProjectCheckOpen: (projectCheckOpen) => set({ projectCheckOpen }),
  searchOpen: false,
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  coverageFor: null,
  setCoverageFor: (coverageFor) => set({ coverageFor }),
  restorePointsOpen: false,
  setRestorePointsOpen: (restorePointsOpen) => set({ restorePointsOpen }),
  settingsOpen: false,
  settingsSection: null,
  confirm: null,
  notices: [],
  exportChoices: {},
  setExportChoices: (exportChoices) => set({ exportChoices }),
  viewerPage: 1,
  activePage: 1,
  pdfPageCount: 0,
  scriptPageHeightPt: 792,
  scriptPdfFile: null,

  select: (kind, id) =>
    set({
      selection: { kind, ids: [id] },
      lineSegment: null, pathPoint: null, dayRow: null,
      // A setup also becomes the one whose plan is open.
      ...(kind === "setup" ? { planId: id } : {}),
      // A line or note opens its own form. A shot opens the shot, with no mark tabs.
      ...(kind === "mark" ? { markTab: "own" as const } : {}),
    }),
  selectMany: (kind, ids) => set({ selection: ids.length > 0 ? { kind, ids: [...new Set(ids)] } : null, lineSegment: null, pathPoint: null, dayRow: null }),
  selectMarks: (ids) =>
    set({ selection: ids.length > 0 ? { kind: "mark", ids: [...new Set(ids)] } : null, lineSegment: null, pathPoint: null, dayRow: null, markTab: "own" }),
  clearSelection: () => set({ selection: null, lineSegment: null, pathPoint: null, dayRow: null }),
  setPathPoint: (pathPoint) => set({ pathPoint }),
  wallSpot: null,
  setWallSpot: (wallSpot) => set({ wallSpot }),
  setPathDrawing: (pathDrawing) => set({ pathDrawing }),
  setTableSearch: (tableSearch) => set({ tableSearch }),
  setTableFilters: (tableFilters) => set({ tableFilters }),
  setTableSort: (tableSort) => set({ tableSort }),
  setLineSegment: (lineId, index) => set({ lineSegment: { lineId, index } }),
  clearLineSegment: () => set({ lineSegment: null }),
  setMarkTab: (markTab) => set({ markTab }),
  setSetupTab: (setupTab) => set({ setupTab }),
  setSceneCollapsed: (sceneId, collapsed) =>
    set((s) => {
      if (!!s.collapsedSceneIds[sceneId] === collapsed) return s;
      const next = { ...s.collapsedSceneIds };
      if (collapsed) next[sceneId] = true;
      else delete next[sceneId];
      return { collapsedSceneIds: next };
    }),
  setCollapsedScenes: (sceneIds) =>
    set({ collapsedSceneIds: Object.fromEntries(sceneIds.map((id) => [id, true as const])) }),
  setActiveTool: (activeTool) => set({ activeTool, placeSeveral: false, nextActor: null }),
  setShapeKind: (shapeKind) => set({ shapeKind, activeTool: "shape" }),
  setImportOpen: (importOpen) => set({ importOpen }),
  setPdfExportOpen: (pdfExportOpen) => set({ pdfExportOpen }),
  setPdfOptions: (pdfOptions) => set({ pdfOptions }),
  setShotListPdfOpen: (shotListPdfOpen) => set({ shotListPdfOpen }),
  setSheetPdfKinds: (sheetPdfKinds) => set({ sheetPdfKinds }),
  setImportText: (importText) => set({ importText }),
  hideTableRow: (id) => set((s) => ({ hiddenTableRows: [...new Set([...s.hiddenTableRows, id])] })),
  showAllTableRows: () => set({ hiddenTableRows: [] }),
  setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
  setActionBarOffset: (actionBarOffset) => set({ actionBarOffset }),
  setClipboard: (clipboard) => set({ clipboard, outlineClipboard: null }),
  setOutlineClipboard: (outlineClipboard) => set({ outlineClipboard, clipboard: null }),
  setSettingsOpen: (settingsOpen, section) => set({ settingsOpen, settingsSection: settingsOpen ? (section ?? null) : null }),
  setConfirm: (confirm) => set({ confirm }),
  addNotices: (notices) =>
    set((s) => (notices.length === 0 ? s : { notices: [...s.notices, ...notices] })),
  dismissNotice: (index) => set((s) => ({ notices: s.notices.filter((_, i) => i !== index) })),
  flashNotice: (notice) => {
    set((s) => ({ notices: [...s.notices.filter((n) => n !== notice && !(isOver(notice) && isOver(n))), notice] }));
    setTimeout(() => get().clearNotice(notice), typeof notice === "string" ? 6000 : notice.brief ? 4000 : 12000);
  },
  clearNotice: (notice) => set((s) => (s.notices.includes(notice) ? { notices: s.notices.filter((n) => n !== notice) } : s)),
  setViewerPage: (page) =>
    set((s) => {
      const viewerPage = clampPage(page, s.pdfPageCount);
      // In single-page view the page on screen is also the active one.
      const single = usePrefsStore.getState().viewerLayoutMode === "single";
      return single ? { viewerPage, activePage: viewerPage } : { viewerPage };
    }),
  setActivePage: (page) => set((s) => ({ activePage: clampPage(page, s.pdfPageCount) })),
  setPdfPageCount: (count) =>
    set((s) => {
      const n = Math.max(0, Math.floor(count));
      return {
        pdfPageCount: n,
        viewerPage: n > 0 ? Math.min(s.viewerPage, n) : 1,
        activePage: n > 0 ? Math.min(s.activePage, n) : 1,
      };
    }),
  setScriptPageHeightPt: (pt) => set({ scriptPageHeightPt: Math.max(1, Number(pt) || 792) }),
  setScriptPdfFile: (scriptPdfFile) => set({ scriptPdfFile }),
  reset: () =>
    set({
      toCheck: { items: [], index: 0 },
      selection: null,
      tab: "script",
      planId: null,
      boardId: null,
      boardView: "frames",
      frameId: null,
      presenting: null,
      sheetZoom: { setups: 100, storyboards: 100 },
      lineSegment: null, pathPoint: null,
      pathDrawing: 0,
      tableSearch: "",
      tableFilters: [],
      tableSort: null,
      tableOf: "shots",
      tabBefore: "script",
      setupOrder: "script",
      collapsedSceneIds: {},
      activeTool: "select",
      showOthers: false,
      showSizes: false,
      foldedFrames: [],
      foldedDays: [],
      openSetups: [],
      foldedScenes: [],
      onSetDay: null,
      shotBefore: null,
      soundOnly: false,
      takeId: null,
      takeTimer: null,
      lookAt: null,
      scaleQuestion: null,
      boardFiles: null,
      coverageFor: null,
      sketches: [],
      snapEnabled: true,
      actionBarOffset: { x: 0, y: 0 },
      clipboard: null,
      outlineClipboard: null,
      notices: [],
      exportChoices: {},
      viewerPage: 1,
      activePage: 1,
      pdfPageCount: 0,
      scriptPageHeightPt: 792,
      scriptPdfFile: null,
    }),
}));
