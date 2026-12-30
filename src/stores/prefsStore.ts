/**
 * Preferences saved in this browser: theme, panel sizes, zoom, shortcuts.
 * Never part of a project file.
 */
import { isRulerUnit, type RulerUnit } from "../lib/ruler";
import { cleanFieldsOff } from "../model/shotFields";
import { cleanProfiles } from "../io/readProfiles";
import { FIRST_PROFILE, isBuiltIn, olderDefaults, profileNamed, type Profile } from "../model/profiles";
import type { SuggestionLists } from "../model/suggestions";
import { cleanPatterns, type CoveragePattern } from "../model/coveragePatterns";
import { isLengthUnit, type LengthUnit } from "../lib/units";
import { DEFAULT_PDF_OPTIONS, type PdfExportOptions } from "../model/pdfOptions";
import { DEFAULT_SHOT_LIST_PDF, type ShotListPdfOptions } from "../model/shotListPdf";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import {
  applyColorTheme,
  applyUiScale,
  clampLineHitTolerancePx,
  clampMaxMountedPdfPages,
  clampViewerZoomPercent,
  normalizeColorTheme,
  normalizeUiScale,
} from "../lib/appPreferences";
import {
  clampPanelWidthPx,
  clampShare,
  readShares,
  DEFAULT_PANEL_WIDTH_PX,
  DEFAULT_SHARE,
  defaultPanelPrefs,
  type PanelPrefs,
  type Shared,
  type SidePanel,
} from "../lib/panelLayout";
import { sanitizeToolKeybinds } from "../lib/toolKeybinds";
import { COMMAND_BY_ID, currentBindings, freeKeys, sanitizeOverrides, type CommandId, toolShortcutId, validateShortcut, type ShortcutId, type ShortcutOverrides } from "../lib/shortcuts";
import type { ScriptTool } from "../types/annotations";
import {
  DEFAULT_COLOR_THEME,
  DEFAULT_LINE_HIT_TOLERANCE_PX,
  DEFAULT_MAX_MOUNTED_PDF_PAGES,
  DEFAULT_UI_SCALE,
  DEFAULT_VIEWER_ZOOM_PERCENT,
  type ColorTheme,
  type UiScale,
} from "../types/appPreferences";
import { DEFAULT_TOOL_KEYBINDS, type ToolKeybinds } from "../types/toolKeybinds";
import { VIEWER_LAYOUT_MODES, type ViewerLayoutMode } from "../types/viewerLayout";
import { ALL_LEVELS, cleanLevels, type Level } from "../model/levels";
import type { TableOf } from "./sessionStore";

/** The lists that show scenes, setups or shots. */
export type LevelList = "outliner" | "schedule";

const PREFS_STORAGE_KEY = "shooting-script-liner-prefs";

export type PrefsValues = {
  colorTheme: ColorTheme;
  uiScale: UiScale;
  /** Ask before deleting a scene or shot that has lines. */
  confirmDeletes: boolean;
  viewerLayoutMode: ViewerLayoutMode;
  toolKeybinds: ToolKeybinds;
  /** Perpendicular click slop for selecting lines (px). */
  lineHitTolerancePx: number;
  /** Max page stacks mounted in scroll view. */
  maxMountedPdfPages: number;
  /** 100 fits the current view (one page, or the open spread) in the script area. */
  viewerZoomPercent: number;
  /** Bar beside the selected mark: Duplicate, Link, Delete. */
  showActionBar: boolean;
  /** Lines that appear while dragging when marks line up, with a gentle pull. */
  alignmentGuides: boolean;
  /** Rulers beside the script, and the guide lines dragged out of them. */
  rulers: boolean;
  /** One line under the script on what the tool in use can do. */
  toolHints: boolean;
  /** Scene and setup rows have a tint of their color in the lists. */
  rowColors: boolean;
  /** What the rulers measure in (forms use `lengthUnit`). */
  rulerUnit: RulerUnit;
  /** Side panel widths, collapse state and order. */
  panels: PanelPrefs;
  /** Groups folded in the Properties forms, by group name. */
  foldedGroups: Record<string, true>;
  /** Shot list table columns turned off, by column id. */
  hiddenTableColumns: string[];
  /** Shot list table column order, by column id (empty: the built-in order). */
  tableColumnOrder: string[];
  /** Shot list table column widths the user dragged, in rem, by column id. */
  tableColumnWidths: Record<string, number>;
  /** The same for the setups table and the schedule. */
  columnOrders: Partial<Record<Exclude<TableOf, "shots">, string[]>>;
  /** What the Outliner and the schedule list: scenes, setups, shots. */
  levels: Record<LevelList, Level[]>;
  /** Setups table columns switched from how they start: shown or hidden. */
  setupColumnsShown: Record<string, boolean>;
  /** The same for the schedule. */
  scheduleColumnsShown: Record<string, boolean>;
  /** Shot list table zoom, 1 = 100%. */
  tableZoom: number;
  /** Export shot list PDF choices. */
  shotListPdf: ShotListPdfOptions;
  /** "Save as my defaults" for the lined PDF: new projects start from these. */
  linedPdf: PdfExportOptions;
  /** Keep unsaved work in this browser between visits. */
  autosave: boolean;
  /** How often unsaved work is copied to the browser, in seconds. */
  autosaveSeconds: number;
  /** How many earlier copies autosave keeps (0 keeps none). */
  restorePoints: number;
  /** Where the action bar's preset swatches open. */
  actionBarSwatches: "above" | "below";
  /** One finger on the script: draws, scrolls, or scrolls once a pen has been used. */
  touchFingers: "auto" | "draw" | "pan";
  /** Unit lengths are shown in (stored in points either way). */
  lengthUnit: LengthUnit;
  /** Your own settings profiles. */
  profiles: Profile[];
  /** The profile new projects start with, by name: one of yours or a built-in one. */
  newProfile: string;
  /** Coverage patterns, or null for the ones the app comes with. */
  coveragePatterns: CoveragePattern[] | null;
  /** Command keys changed from their defaults (Settings > Shortcuts). */
  shortcuts: ShortcutOverrides;
};

type PrefsState = PrefsValues & {
  setColorTheme: (theme: ColorTheme) => void;
  setUiScale: (scale: UiScale) => void;
  setConfirmDeletes: (ask: boolean) => void;
  resetPanelWidths: () => void;
  setViewerLayoutMode: (mode: ViewerLayoutMode) => void;
  /** Returns an error message, or null when the key was set. */
  setToolKeybind: (tool: ScriptTool, key: string) => string | null;
  resetToolKeybinds: () => void;
  /** Gives a shortcut a new key; returns why not, or null when done. */
  setShortcut: (id: ShortcutId, combo: string | null) => string | null;
  resetShortcut: (id: ShortcutId) => void;
  /** Every shortcut, tools included, back to its default key. */
  resetShortcuts: () => void;
  setLineHitTolerancePx: (px: number) => void;
  setMaxMountedPdfPages: (count: number) => void;
  setViewerZoomPercent: (percent: number) => void;
  setShowActionBar: (show: boolean) => void;
  setAlignmentGuides: (on: boolean) => void;
  setRulers: (on: boolean) => void;
  setToolHints: (on: boolean) => void;
  setRowColors: (on: boolean) => void;
  setRulerUnit: (unit: RulerUnit) => void;
  setPanelWidth: (panel: SidePanel, px: number) => void;
  resetPanelWidth: (panel: SidePanel) => void;
  setPanelCollapsed: (panel: SidePanel, collapsed: boolean) => void;
  setSwapSides: (swap: boolean) => void;
  setPageOnTop: (onTop: boolean) => void;
  /** Without a value, as much as at first. */
  setShare: (part: Shared, share?: number) => void;
  setGroupFolded: (group: string, folded: boolean) => void;
  setTableColumnHidden: (column: string, hidden: boolean) => void;
  showAllTableColumns: () => void;
  setTableColumnOrder: (table: TableOf, order: string[]) => void;
  /** A width in rem, or null for the column's normal width. */
  setTableColumnWidth: (column: string, width: number | null) => void;
  setLevels: (list: LevelList, levels: Level[]) => void;
  setColumnShown: (table: "setups" | "schedule", column: string, shown: boolean) => void;
  setTableZoom: (zoom: number) => void;
  setShotListPdf: (options: ShotListPdfOptions) => void;
  setLinedPdf: (options: PdfExportOptions) => void;
  setAutosave: (on: boolean) => void;
  setAutosaveSeconds: (seconds: number) => void;
  setRestorePoints: (count: number) => void;
  setActionBarSwatches: (where: "above" | "below") => void;
  setTouchFingers: (mode: "auto" | "draw" | "pan") => void;
  setLengthUnit: (unit: LengthUnit) => void;
  /** Keeps a profile, in place of the one with its name. */
  saveProfile: (profile: Profile) => void;
  deleteProfile: (name: string) => void;
  setNewProfile: (name: string) => void;
  setCoveragePatterns: (patterns: CoveragePattern[] | null) => void;
  /** Puts in settings read from a settings file. */
  importSettings: (values: Partial<PrefsValues>) => void;
};

const memory = new Map<string, string>();
const memoryStorage: StateStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, value),
  removeItem: (key) => void memory.delete(key),
};

/** The browser's storage, or an in-memory stand-in where there is none (tests, blocked storage). */
function storage(): StateStorage {
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      return localStorage;
    }
  } catch {
    /* fall through */
  }
  return memoryStorage;
}

/**
 * Before this store existed each preference had its own storage key. They are
 * read once as starting values, so nobody loses their settings on update.
 */
function readOldKeys(): Partial<PrefsValues> {
  const out: Partial<PrefsValues> = {};
  const read = (suffix: string): string | null => {
    try {
      return storage().getItem(`shooting-script-liner-${suffix}`) as string | null;
    } catch {
      return null;
    }
  };
  const number = (suffix: string) => {
    const raw = read(suffix);
    return raw == null || raw === "" || !Number.isFinite(Number(raw)) ? undefined : Number(raw);
  };
  const theme = read("color-theme");
  if (theme) out.colorTheme = normalizeColorTheme(theme);
  const layout = read("viewer-layout");
  if (layout && VIEWER_LAYOUT_MODES.includes(layout as ViewerLayoutMode)) {
    out.viewerLayoutMode = layout as ViewerLayoutMode;
  }
  try {
    const binds = read("tool-keybinds");
    if (binds) out.toolKeybinds = sanitizeToolKeybinds({ ...DEFAULT_TOOL_KEYBINDS, ...JSON.parse(binds) });
  } catch {
    /* keep defaults */
  }
  const hit = number("line-hit-tolerance");
  const mounted = number("max-mounted-pdf-pages");
  const zoom = number("viewer-zoom-percent");
  if (hit !== undefined) out.lineHitTolerancePx = clampLineHitTolerancePx(hit);
  if (mounted !== undefined) out.maxMountedPdfPages = clampMaxMountedPdfPages(mounted);
  if (zoom !== undefined) out.viewerZoomPercent = clampViewerZoomPercent(zoom);
  return out;
}

function viewportWidth(): number | undefined {
  return typeof window !== "undefined" && Number.isFinite(window.innerWidth)
    ? window.innerWidth
    : undefined;
}

/** Table zoom runs from 50% to 200%. */
export const TABLE_ZOOM_MIN = 0.5;
export const TABLE_ZOOM_MAX = 2;
function clampTableZoom(zoom: number): number {
  return Math.min(TABLE_ZOOM_MAX, Math.max(TABLE_ZOOM_MIN, Math.round(zoom * 10) / 10));
}

/** The name of a profile that is there, else of the one new projects start with at first. */
const known = (profiles: Profile[], name: unknown): string => (typeof name === "string" && (isBuiltIn(name) || profileNamed(profiles, name)) ? name : FIRST_PROFILE);

/** The saved profiles. Default columns and lists from before there were profiles become one, and new projects go on starting with them. */
function readSavedProfiles(saved: Partial<PrefsValues> & { fieldsOffDefaults?: unknown; suggestionDefaults?: unknown }): Pick<PrefsValues, "profiles" | "newProfile"> {
  if (!Array.isArray(saved.profiles)) {
    const off = cleanFieldsOff(saved.fieldsOffDefaults);
    const lists = saved.suggestionDefaults && typeof saved.suggestionDefaults === "object" ? (saved.suggestionDefaults as SuggestionLists) : {};
    if (off.length > 0 || Object.keys(lists).length > 0) {
      const mine = olderDefaults(off, lists);
      return { profiles: [mine], newProfile: mine.name };
    }
  }
  const profiles = cleanProfiles(saved.profiles);
  return { profiles, newProfile: known(profiles, saved.newProfile) };
}

export const usePrefsStore = create<PrefsState>()(
  persist(
    (set, get) => ({
      colorTheme: DEFAULT_COLOR_THEME,
      uiScale: DEFAULT_UI_SCALE,
      confirmDeletes: true,
      viewerLayoutMode: "spread",
      toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS },
      lineHitTolerancePx: DEFAULT_LINE_HIT_TOLERANCE_PX,
      maxMountedPdfPages: DEFAULT_MAX_MOUNTED_PDF_PAGES,
      viewerZoomPercent: DEFAULT_VIEWER_ZOOM_PERCENT,
      showActionBar: true,
      alignmentGuides: false,
      rulers: false,
      toolHints: true,
      rowColors: true,
      rulerUnit: "in",
      panels: defaultPanelPrefs(),
      foldedGroups: {},
      hiddenTableColumns: [],
      tableColumnOrder: [],
      columnOrders: {},
      levels: { outliner: ALL_LEVELS, schedule: ALL_LEVELS },
      tableColumnWidths: {},
      setupColumnsShown: {},
      scheduleColumnsShown: {},
      tableZoom: 1,
      shotListPdf: DEFAULT_SHOT_LIST_PDF,
      linedPdf: DEFAULT_PDF_OPTIONS,
      autosave: true,
      autosaveSeconds: 3,
      restorePoints: 5,
      // On a Mac the system color picker opens over the top, so the swatches start below.
      touchFingers: "auto",
      actionBarSwatches: typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent) ? "below" : "above",
      lengthUnit: "pt",
      profiles: [],
      newProfile: FIRST_PROFILE,
      coveragePatterns: null,
      shortcuts: {},
      ...readOldKeys(),

      setColorTheme: (theme) => {
        const colorTheme = normalizeColorTheme(theme);
        applyColorTheme(colorTheme);
        set({ colorTheme });
      },
      setUiScale: (scale) => {
        const uiScale = normalizeUiScale(scale);
        applyUiScale(uiScale);
        set({ uiScale });
      },
      setConfirmDeletes: (confirmDeletes) => set({ confirmDeletes }),
      resetPanelWidths: () =>
        set((s) => ({ panels: { ...s.panels, widthPx: { ...DEFAULT_PANEL_WIDTH_PX }, share: { ...DEFAULT_SHARE } } })),
      setViewerLayoutMode: (viewerLayoutMode) => set({ viewerLayoutMode }),
      setToolKeybind: (tool, key) => get().setShortcut(toolShortcutId(tool), key),
      setShortcut: (id, combo) => {
        const { toolKeybinds, shortcuts } = get();
        const result = validateShortcut(currentBindings(toolKeybinds, shortcuts), id, combo);
        if (!result.ok) return result.reason;
        if (id.startsWith("tool.")) {
          set({ toolKeybinds: { ...toolKeybinds, [id.slice(5)]: result.combo.toLowerCase() } });
          return null;
        }
        const command = id as CommandId;
        const bindings = currentBindings(toolKeybinds, shortcuts);
        const next = { ...shortcuts };
        // Picking the default key brings back the other default keys too, where they're free.
        const wanted = COMMAND_BY_ID[command].keys[0] === result.combo ? COMMAND_BY_ID[command].keys : [result.combo];
        const keys = freeKeys(bindings, command, wanted);
        if (keys) next[command] = keys;
        else delete next[command];
        set({ shortcuts: next });
        return null;
      },
      resetShortcut: (id) => {
        if (id.startsWith("tool.")) {
          const tool = id.slice(5) as ScriptTool;
          get().setShortcut(id, DEFAULT_TOOL_KEYBINDS[tool]);
          return;
        }
        const { toolKeybinds, shortcuts } = get();
        const command = id as CommandId;
        const next = { ...shortcuts };
        const keys = freeKeys(currentBindings(toolKeybinds, shortcuts), command, COMMAND_BY_ID[command].keys);
        if (keys) next[command] = keys;
        else delete next[command];
        set({ shortcuts: next });
      },
      resetShortcuts: () => set({ toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS }, shortcuts: {} }),
      resetToolKeybinds: () => set({ toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS } }),
      setLineHitTolerancePx: (px) => set({ lineHitTolerancePx: clampLineHitTolerancePx(px) }),
      setMaxMountedPdfPages: (count) => set({ maxMountedPdfPages: clampMaxMountedPdfPages(count) }),
      setViewerZoomPercent: (percent) => set({ viewerZoomPercent: clampViewerZoomPercent(percent) }),
      setShowActionBar: (showActionBar) => set({ showActionBar }),
      setAlignmentGuides: (alignmentGuides) => set({ alignmentGuides }),
      setRulers: (rulers) => set({ rulers }),
      setToolHints: (toolHints) => set({ toolHints }),
      setRowColors: (rowColors) => set({ rowColors }),
      setRulerUnit: (rulerUnit) => set({ rulerUnit }),
      setPanelWidth: (panel, px) =>
        set((s) => ({
          panels: {
            ...s.panels,
            widthPx: { ...s.panels.widthPx, [panel]: clampPanelWidthPx(panel, px, viewportWidth()) },
          },
        })),
      resetPanelWidth: (panel) =>
        set((s) => ({
          panels: {
            ...s.panels,
            widthPx: { ...s.panels.widthPx, [panel]: DEFAULT_PANEL_WIDTH_PX[panel] },
          },
        })),
      setPanelCollapsed: (panel, collapsed) =>
        set((s) => ({
          panels: { ...s.panels, collapsed: { ...s.panels.collapsed, [panel]: collapsed } },
        })),
      setSwapSides: (swapSides) => set((s) => ({ panels: { ...s.panels, swapSides } })),
      setPageOnTop: (pageOnTop) => set((s) => ({ panels: { ...s.panels, pageOnTop } })),
      setShare: (part, share) => set((s) => ({ panels: { ...s.panels, share: { ...s.panels.share, [part]: clampShare(part, share) } } })),
      setGroupFolded: (group, folded) =>
        set((s) => {
          const foldedGroups = { ...s.foldedGroups };
          if (folded) foldedGroups[group] = true;
          else delete foldedGroups[group];
          return { foldedGroups };
        }),
      showAllTableColumns: () => set({ hiddenTableColumns: [] }),
      setAutosave: (autosave) => set({ autosave }),
      setAutosaveSeconds: (autosaveSeconds) => set({ autosaveSeconds }),
      setRestorePoints: (restorePoints) => set({ restorePoints }),
      setActionBarSwatches: (actionBarSwatches) => set({ actionBarSwatches }),
      setTouchFingers: (touchFingers) => set({ touchFingers }),
      setLengthUnit: (lengthUnit) => set({ lengthUnit }),
      saveProfile: (profile) =>
        set((s) => {
          const at = s.profiles.indexOf(profileNamed(s.profiles, profile.name)!);
          return { profiles: at < 0 ? [...s.profiles, profile] : s.profiles.map((one, i) => (i === at ? profile : one)) };
        }),
      deleteProfile: (name) =>
        set((s) => {
          const profiles = s.profiles.filter((one) => one.name !== name);
          return { profiles, newProfile: known(profiles, s.newProfile) };
        }),
      setNewProfile: (newProfile) => set({ newProfile }),
      setCoveragePatterns: (coveragePatterns) => set({ coveragePatterns }),
      importSettings: (values) => {
        set(values);
        applyColorTheme(get().colorTheme);
        applyUiScale(get().uiScale);
      },
      setTableColumnOrder: (table, order) => set((s) => (table === "shots" ? { tableColumnOrder: order } : { columnOrders: { ...s.columnOrders, [table]: order } })),
      setTableColumnWidth: (column, width) =>
        set((s) => {
          const tableColumnWidths = { ...s.tableColumnWidths };
          if (width === null) delete tableColumnWidths[column];
          else tableColumnWidths[column] = width;
          return { tableColumnWidths };
        }),
      setLevels: (list, levels) => set((s) => ({ levels: { ...s.levels, [list]: cleanLevels(levels) } })),
      setColumnShown: (table, column, shown) =>
        set((s) => (table === "setups" ? { setupColumnsShown: { ...s.setupColumnsShown, [column]: shown } } : { scheduleColumnsShown: { ...s.scheduleColumnsShown, [column]: shown } })),
      setTableZoom: (zoom) => set({ tableZoom: clampTableZoom(zoom) }),
      setShotListPdf: (shotListPdf) => set({ shotListPdf }),
      setLinedPdf: (linedPdf) => set({ linedPdf }),
      setTableColumnHidden: (column, hidden) =>
        set((s) => ({
          hiddenTableColumns: hidden ? [...new Set([...s.hiddenTableColumns, column])] : s.hiddenTableColumns.filter((c) => c !== column),
        })),
    }),
    {
      name: PREFS_STORAGE_KEY,
      version: 1,
      // Saved panel settings may lack parts added later; fill those from the defaults.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<PrefsValues>;
        const d = current.panels;
        return {
          ...current,
          ...s,
          // Tools added later (Shape) get their default key.
          hiddenTableColumns: Array.isArray(s.hiddenTableColumns) ? s.hiddenTableColumns : [],
          tableColumnOrder: Array.isArray(s.tableColumnOrder) ? s.tableColumnOrder : [],
          levels: { outliner: cleanLevels(s.levels?.outliner), schedule: cleanLevels(s.levels?.schedule) },
          columnOrders: s.columnOrders && typeof s.columnOrders === "object" ? s.columnOrders : {},
          tableColumnWidths: s.tableColumnWidths && typeof s.tableColumnWidths === "object" ? s.tableColumnWidths : {},
          setupColumnsShown: s.setupColumnsShown && typeof s.setupColumnsShown === "object" ? s.setupColumnsShown : {},
          scheduleColumnsShown: s.scheduleColumnsShown && typeof s.scheduleColumnsShown === "object" ? s.scheduleColumnsShown : {},
          tableZoom: typeof s.tableZoom === "number" ? clampTableZoom(s.tableZoom) : 1,
          shotListPdf: { ...DEFAULT_SHOT_LIST_PDF, ...(s.shotListPdf && typeof s.shotListPdf === "object" ? s.shotListPdf : {}) },
          linedPdf: { ...DEFAULT_PDF_OPTIONS, ...(s.linedPdf && typeof s.linedPdf === "object" ? s.linedPdf : {}) },
          alignmentGuides: s.alignmentGuides === true,
          rulers: s.rulers === true,
          toolHints: s.toolHints !== false,
          rowColors: s.rowColors !== false,
          rulerUnit: isRulerUnit(s.rulerUnit) ? s.rulerUnit : "in",
          autosave: s.autosave !== false,
          autosaveSeconds: typeof s.autosaveSeconds === "number" && s.autosaveSeconds > 0 ? s.autosaveSeconds : 3,
          restorePoints: typeof s.restorePoints === "number" && s.restorePoints >= 0 ? s.restorePoints : 5,
          ...(s.actionBarSwatches === "above" || s.actionBarSwatches === "below" ? { actionBarSwatches: s.actionBarSwatches } : {}),
          touchFingers: s.touchFingers === "draw" || s.touchFingers === "pan" ? s.touchFingers : "auto",
          lengthUnit: isLengthUnit(s.lengthUnit) ? s.lengthUnit : "pt",
          ...readSavedProfiles(s),
          coveragePatterns: cleanPatterns(s.coveragePatterns) ?? null,
          toolKeybinds: sanitizeToolKeybinds({ ...DEFAULT_TOOL_KEYBINDS, ...s.toolKeybinds }),
          shortcuts: sanitizeOverrides(sanitizeToolKeybinds({ ...DEFAULT_TOOL_KEYBINDS, ...s.toolKeybinds }), s.shortcuts),
          panels: {
            widthPx: { ...d.widthPx, ...s.panels?.widthPx },
            collapsed: { ...d.collapsed, ...s.panels?.collapsed },
            placement: { ...d.placement, ...s.panels?.placement },
            swapSides: s.panels?.swapSides ?? d.swapSides,
            pageOnTop: s.panels?.pageOnTop === true,
            share: readShares(s.panels?.share),
          },
        };
      },
      storage: createJSONStorage(storage),
      partialize: ({
        colorTheme,
        uiScale,
        confirmDeletes,
        viewerLayoutMode,
        toolKeybinds,
        lineHitTolerancePx,
        maxMountedPdfPages,
        viewerZoomPercent,
        showActionBar,
        alignmentGuides,
        rulers,
        toolHints,
        rowColors,
        rulerUnit,
        panels,
        foldedGroups,
        hiddenTableColumns,
        tableColumnOrder,
        columnOrders,
        levels,
        tableColumnWidths,
        setupColumnsShown,
        scheduleColumnsShown,
        tableZoom,
        shotListPdf,
        linedPdf,
        autosave,
        autosaveSeconds,
        restorePoints,
        actionBarSwatches,
        touchFingers,
        lengthUnit,
        profiles,
        newProfile,
        coveragePatterns,
        shortcuts,
      }): PrefsValues => ({
        colorTheme,
        uiScale,
        confirmDeletes,
        viewerLayoutMode,
        toolKeybinds,
        lineHitTolerancePx,
        maxMountedPdfPages,
        viewerZoomPercent,
        showActionBar,
        alignmentGuides,
        rulers,
        toolHints,
        rowColors,
        rulerUnit,
        panels,
        foldedGroups,
        hiddenTableColumns,
        tableColumnOrder,
        columnOrders,
        levels,
        tableColumnWidths,
        setupColumnsShown,
        scheduleColumnsShown,
        tableZoom,
        shotListPdf,
        linedPdf,
        autosave,
        autosaveSeconds,
        restorePoints,
        actionBarSwatches,
        touchFingers,
        lengthUnit,
        profiles,
        newProfile,
        coveragePatterns,
        shortcuts,
      }),
    }
  )
);
