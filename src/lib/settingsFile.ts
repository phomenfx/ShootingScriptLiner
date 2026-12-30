/*
 * The settings file: this browser's preferences as a commented JSON file
 * (JSON with // notes, like many editors use), one setting per line with its
 * possible values above it. Export writes every setting; import reads it back,
 * checking each value. A missing setting keeps what this browser has; a wrong
 * one is skipped and listed.
 */
import { BUILT_IN_PATTERNS, patternText, readPattern } from "../model/coveragePatterns";
import type { ExportChoices } from "../model/exports";
import { PAPERS } from "../model/printLayout";
import { gridOfOld, MOST_FRAMES, SHEET_KINDS } from "../model/sheetPdf";
import type { PrefsValues } from "../stores/prefsStore";
import {
  COLOR_THEMES,
  MAX_LINE_HIT_TOLERANCE_PX,
  MAX_MAX_MOUNTED_PDF_PAGES,
  MAX_VIEWER_ZOOM_PERCENT,
  MIN_LINE_HIT_TOLERANCE_PX,
  MIN_MAX_MOUNTED_PDF_PAGES,
  MIN_VIEWER_ZOOM_PERCENT,
  UI_SCALES,
} from "../types/appPreferences";
import { DEFAULT_TOOL_KEYBINDS, TOOL_KEYBIND_ORDER } from "../types/toolKeybinds";
import { VIEWER_LAYOUT_MODES } from "../types/viewerLayout";
import { inline, isProfileKey, PRIORITIES, quote, readProfiles, STATUSES, writeProfiles } from "./settingsFileProfiles";
import { COMMAND_GROUPS, COMMANDS, currentBindings, normalizeCombo, sanitizeOverrides, toolShortcutId } from "./shortcuts";
import { sanitizeToolKeybinds } from "./toolKeybinds";

const SETTINGS_FILE_VERSION = 1;
export const SETTINGS_FILE_NAME = "shooting-script-liner-settings.jsonc";

/** The settings the file carries (layout leftovers like panel widths stay out). */
export type FileSettings = Pick<
  PrefsValues,
  | "colorTheme" | "uiScale" | "lengthUnit" | "viewerLayoutMode" | "viewerZoomPercent" | "showActionBar" | "actionBarSwatches"
  | "alignmentGuides" | "rulers" | "rulerUnit" | "toolHints" | "rowColors"
  | "confirmDeletes" | "lineHitTolerancePx" | "touchFingers" | "autosave" | "autosaveSeconds" | "restorePoints"
  | "maxMountedPdfPages" | "tableZoom" | "toolKeybinds" | "shortcuts" | "coveragePatterns" | "profiles" | "newProfile" | "exports"
>;

/** A setting's check: the value to store, or undefined when it can't be used. */
type Check = (value: unknown) => unknown;

type Setting = {
  key: string;
  note: string;
  read: (s: FileSettings) => unknown;
  write: (s: FileSettings, value: unknown) => void;
  check: Check;
};

type Entry = Setting | { section: string; notes?: string[] };

const oneOf = (values: readonly (string | number)[]): Check => (v) => (values.includes(v as string | number) ? v : undefined);
const bool: Check = (v) => (typeof v === "boolean" ? v : undefined);
const text: Check = (v) => (typeof v === "string" ? v : undefined);
const range = (min: number, max: number, round = true): Check => (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? (round ? Math.round(v) : v) : undefined;
const listOf = (allowed?: readonly string[]): Check => (v) =>
  Array.isArray(v) && v.every((x) => typeof x === "string" && (!allowed || allowed.includes(x))) ? [...new Set(v as string[])] : undefined;

/** A plain setting stored directly on the preferences. */
function plain<K extends keyof FileSettings>(key: string, field: K, note: string, check: Check): Setting {
  return { key, note, check, read: (s) => s[field], write: (s, v) => void ((s as Record<string, unknown>)[field] = v) };
}

const ADDED_PAGES = [...SHEET_KINDS.map(({ id }) => id), "shotList", "schedule"];
const PAPER: [string, Check] = [`Paper: ${PAPERS.map((p) => quote(p.id)).join(", ")}`, oneOf(PAPERS.map((p) => p.id))];

/** A setting inside one of the groups of export choices. */
function inside(group: keyof ExportChoices, key: string, path: string[], note: string, check: Check): Setting {
  return {
    key: `${group}.${key}`,
    note,
    check,
    read: (s) => path.reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], s.exports[group]),
    write: (s, v) => {
      const copy = structuredClone(s.exports[group]) as Record<string, unknown>;
      let o = copy;
      for (const p of path.slice(0, -1)) o = o[p] as Record<string, unknown>;
      o[path[path.length - 1]!] = v;
      s.exports = { ...s.exports, [group]: copy };
    },
  };
}

const SHORTCUT_GUIDE = [
  "How to write a key:",
  '  A letter, number or symbol on its own:   "S", "4", "?"',
  '  With modifiers, joined by +:              "Ctrl+S", "Alt+T", "Ctrl+Shift+Z"',
  "  Modifiers go in this order:               Ctrl, Alt, Shift",
  '  Ctrl also means Cmd on a Mac ("Cmd+S" works too)',
  '  F keys:                                   "F2" to "F10"',
  '  Named keys:                               "Space", "Alt+Enter"',
  '  Two keys for one command:                 ["Ctrl+Shift+Z", "Ctrl+Y"]',
  "  No key:                                   []",
  "Tools take a single letter only. Each key can belong to one command.",
  "The browser keeps Ctrl+T, Ctrl+W, Ctrl+N, Ctrl+Q, F5, F11 and F12 for itself.",
];

const toolSetting = (tool: (typeof TOOL_KEYBIND_ORDER)[number]): Setting => ({
  key: `shortcut.${toolShortcutId(tool)}`,
  note: "",
  read: (s) => s.toolKeybinds[tool].toUpperCase(),
  write: (s, v) => void (s.toolKeybinds = { ...s.toolKeybinds, [tool]: (v as string).toLowerCase() }),
  check: (v) => (typeof v === "string" && /^[a-z]$/i.test(v.trim()) ? v.trim().toUpperCase() : undefined),
});

const commandSetting = (id: (typeof COMMANDS)[number]["id"]): Setting => ({
  key: `shortcut.${id}`,
  note: "",
  read: (s) => {
    const keys = currentBindings(s.toolKeybinds, s.shortcuts)[id];
    return keys.length === 1 ? keys[0] : keys;
  },
  write: (s, v) => void (s.shortcuts = { ...s.shortcuts, [id]: v as string[] }),
  check: (v) => {
    const list = typeof v === "string" ? [v] : Array.isArray(v) ? v : null;
    if (!list || !list.every((k) => typeof k === "string")) return undefined;
    const keys = list.map((k) => normalizeCombo(k as string));
    return keys.every(Boolean) ? keys : undefined;
  },
});

const ENTRIES: Entry[] = [
  { section: "Appearance" },
  plain("appearance.theme", "colorTheme", 'App colors: "dark", "light", or "system" (follows your device)', oneOf(COLOR_THEMES)),
  plain("appearance.uiScale", "uiScale", `Size of the menus and panels, in percent: ${UI_SCALES.join(", ")}`, oneOf(UI_SCALES)),
  plain("appearance.lengthUnit", "lengthUnit", 'Unit for lengths and sizes: "pt" (points), "in" (inches) or "mm" (millimetres)', oneOf(["pt", "in", "mm"])),

  { section: "Script view" },
  plain("view.layout", "viewerLayoutMode", 'How pages are laid out: "spread" (book), "single" (one page) or "scroll" (continuous)', oneOf(VIEWER_LAYOUT_MODES)),
  plain("view.zoomPercent", "viewerZoomPercent", `Zoom in percent, ${MIN_VIEWER_ZOOM_PERCENT} to ${MAX_VIEWER_ZOOM_PERCENT}. 100 fits the page (or the spread) in the window`, range(MIN_VIEWER_ZOOM_PERCENT, MAX_VIEWER_ZOOM_PERCENT)),
  plain("view.actionBar", "showActionBar", "Show the bar of actions beside a selected line: true or false", bool),
  plain("view.actionBarSwatches", "actionBarSwatches", 'Where the action bar\'s color swatches open: "above" or "below"', oneOf(["above", "below"])),
  plain("view.alignmentGuides", "alignmentGuides", "Show guides, with a gentle pull, when a dragged mark lines up with another: true or false", bool),
  plain("view.toolHints", "toolHints", "Show a line of help under the script for the tool in use: true or false", bool),
  plain("view.rowColors", "rowColors", "Tint scene and setup rows with their color in the lists: true or false", bool),
  plain("view.rulers", "rulers", "Show rulers beside the script, and the guide lines dragged out of them: true or false", bool),
  plain("view.rulerUnit", "rulerUnit", 'What the rulers measure in: "in" (inches), "cm" (centimeters), "mm" (millimeters) or "pt" (points)', oneOf(["in", "cm", "mm", "pt"])),

  { section: "Editing" },
  plain("editing.confirmDeletes", "confirmDeletes", "Ask before deleting a scene or shot that has lines: true or false", bool),
  plain("editing.lineClickDistance", "lineHitTolerancePx", `How close a click must be to select a line, in screen pixels, ${MIN_LINE_HIT_TOLERANCE_PX} to ${MAX_LINE_HIT_TOLERANCE_PX}`, range(MIN_LINE_HIT_TOLERANCE_PX, MAX_LINE_HIT_TOLERANCE_PX)),
  {
    key: "editing.touchFingers",
    note: 'One finger on the script: "auto" (draws until a pen is used, then scrolls), "draw" or "scroll"',
    read: (s) => (s.touchFingers === "pan" ? "scroll" : s.touchFingers),
    write: (s, v) => void (s.touchFingers = v === "scroll" ? "pan" : (v as "auto" | "draw")),
    check: oneOf(["auto", "draw", "scroll"]),
  },

  { section: "Autosave" },
  plain("autosave.on", "autosave", "Keep unsaved work in this browser between visits: true or false", bool),
  plain("autosave.everySeconds", "autosaveSeconds", "How often unsaved work is copied, in seconds, 1 to 3600", range(1, 3600)),
  plain("autosave.restorePoints", "restorePoints", "How many earlier copies to keep, 0 to 50 (0 keeps none)", range(0, 50)),

  { section: "Performance" },
  plain("performance.pagesKeptLoaded", "maxMountedPdfPages", `Pages kept loaded in Continuous scroll, ${MIN_MAX_MOUNTED_PDF_PAGES} to ${MAX_MAX_MOUNTED_PDF_PAGES}. Fewer uses less memory`, range(MIN_MAX_MOUNTED_PDF_PAGES, MAX_MAX_MOUNTED_PDF_PAGES)),

  { section: "Shot list table" },
  plain("table.zoom", "tableZoom", "Table zoom, 0.5 to 2 (1 is 100%)", (v) => {
    const n = range(0.5, 2, false)(v);
    return n === undefined ? undefined : Math.round((n as number) * 10) / 10;
  }),

  { section: "Shortcuts", notes: SHORTCUT_GUIDE },
  { section: "", notes: ["Tools"] },
  ...TOOL_KEYBIND_ORDER.map(toolSetting),
  ...COMMAND_GROUPS.flatMap((group): Entry[] => [
    { section: "", notes: [group] },
    ...COMMANDS.filter((c) => c.group === group).map((c) => commandSetting(c.id)),
  ]),

  { section: "Coverage patterns" },
  {
    key: "coverage.patterns",
    note: 'Sets of shots for Add coverage. Each is "Name: shot type (who), …", where who is everyone, each person or no one',
    read: (s) => (s.coveragePatterns ?? BUILT_IN_PATTERNS).map(patternText),
    write: (s, v) => void (s.coveragePatterns = (v as string[]).flatMap((one) => readPattern(one) ?? [])),
    check: (v) => (Array.isArray(v) && v.every((one) => typeof one === "string" && readPattern(one)) ? v : undefined),
  },

  { section: "Lined script PDF (my defaults)" },
  inside("linedPdf", "lines", ["include", "lines"], "Print lines: true or false", bool),
  inside("linedPdf", "captions", ["include", "captions"], "Print captions: true or false", bool),
  inside("linedPdf", "notes", ["include", "notes"], "Print notes: true or false", bool),
  inside("linedPdf", "shapes", ["include", "shapes"], "Print shapes: true or false", bool),
  inside("linedPdf", "unlinked", ["include", "unlinked"], "Print marks not linked to a shot: true or false", bool),
  inside("linedPdf", "skipStatus", ["skipStatus"], `Leave out shots with these statuses: any of ${STATUSES.map(quote).join(", ")}`, listOf(STATUSES)),
  inside("linedPdf", "skipPriority", ["skipPriority"], `Leave out shots with these priorities: any of ${PRIORITIES.map(quote).join(", ")}`, listOf(PRIORITIES)),
  inside("linedPdf", "pages", ["pages"], 'Pages to print: "all", "marked" (pages with something printed) or "range"', oneOf(["all", "marked", "range"])),
  inside("linedPdf", "range", ["range"], 'The pages when "range" is chosen, like "2-5, 8"', text),
  inside("linedPdf", "add", ["add"], `Other pages to put with the script: any of ${ADDED_PAGES.map(quote).join(", ")}`, listOf(ADDED_PAGES)),
  inside("linedPdf", "addAt", ["addAt"], 'Where those pages go: "end" or "start"', oneOf(["end", "start"])),

  { section: "Shot list PDF (my defaults)" },
  inside("shotListPdf", "format", ["format"], 'Export it as "pdf" or as a spreadsheet, "csv"', oneOf(["pdf", "csv"])),
  inside("shotListPdf", "paper", ["paper"], ...PAPER),
  inside("shotListPdf", "landscape", ["landscape"], "Turn the page sideways: true or false", bool),
  inside("shotListPdf", "fit", ["fit"], "Shrink the columns to fit the page width: true or false (false uses scalePercent)", bool),
  inside("shotListPdf", "scalePercent", ["scalePct"], "Size when not fitting, in percent, 25 to 200", range(25, 200)),
  inside("shotListPdf", "fontSize", ["fontSizePt"], "Text size in points, 5 to 24", range(5, 24, false)),
  inside("shotListPdf", "font", ["font"], "Font name", text),
  inside("shotListPdf", "groupBy", ["groupBy"], 'Group shots by "scene" or by shooting day ("date")', oneOf(["scene", "date"])),
  inside("shotListPdf", "newPagePerGroup", ["newPagePerGroup"], "Start each group on a new page: true or false", bool),
  inside("shotListPdf", "checkbox", ["checkbox"], "A box per shot to tick off on set: true or false", bool),
  inside("shotListPdf", "colorDot", ["colorDot"], "A dot in each shot's color: true or false", bool),
  inside("shotListPdf", "wrap", ["wrap"], 'Long text wraps onto more lines (false cuts it short with "…"): true or false', bool),
  inside("shotListPdf", "titles", ["titles"], "Project name and date at the top, page numbers at the bottom: true or false", bool),
  inside("shotListPdf", "includeHidden", ["includeHidden"], "Include shots hidden on the script: true or false", bool),
  inside("shotListPdf", "skipStatus", ["skipStatus"], `Leave out shots with these statuses: any of ${STATUSES.map(quote).join(", ")}`, listOf(STATUSES)),
  inside("shotListPdf", "skipPriority", ["skipPriority"], `Leave out shots with these priorities: any of ${PRIORITIES.map(quote).join(", ")}`, listOf(PRIORITIES)),

  { section: "Schedule PDF (my defaults)" },
  inside("schedulePdf", "paper", ["paper"], ...PAPER),
  inside("schedulePdf", "landscape", ["landscape"], "Turn the page sideways: true or false", bool),
  inside("schedulePdf", "shots", ["shots"], "Print each setup's shots under it: true or false", bool),
  inside("schedulePdf", "timeBlocks", ["blocks"], "Print time blocks, such as lunch: true or false", bool),
  inside("schedulePdf", "colors", ["colors"], "Print scene colors: true or false", bool),

  { section: "Storyboard, setups and gear PDF (my defaults)" },
  inside("sheetPdf", "paper", ["paper"], ...PAPER),
  inside("sheetPdf", "frameColumns", ["frameColumns"], `Storyboard: frames side by side on a page, 1 to ${MOST_FRAMES}`, range(1, MOST_FRAMES)),
  inside("sheetPdf", "frameRows", ["frameRows"], `Storyboard: frames one below the other on a page, 1 to ${MOST_FRAMES}`, range(1, MOST_FRAMES)),
  inside("sheetPdf", "sceneOnNewPage", ["sceneOnNewPage"], "Storyboard: a new page for each scene: true or false", bool),
  inside("sheetPdf", "setupsAs", ["setupsAs"], 'Setups: "sheets", "table" or "csv"', oneOf(["sheets", "table", "csv"])),
  inside("sheetPdf", "setupOrder", ["setupOrder"], 'Setups in "script" or "shooting" order', oneOf(["script", "shooting"])),
  inside("sheetPdf", "rooms", ["rooms"], "Setups: a page for each room, with every camera: true or false", bool),
  inside("sheetPdf", "sizes", ["sizes"], "Setups: lengths of walls: true or false", bool),
  ...SHEET_KINDS.map(({ id, label }) => {
    const ways = id === "storyboard" ? ["auto", "landscape", "portrait"] : ["landscape", "portrait"];
    return inside("sheetPdf", `direction.${id}`, ["direction", id], `${label}, which way the page is turned: ${ways.map(quote).join(", ")}`, oneOf(ways));
  }),
];

const SETTINGS = ENTRIES.filter((e): e is Setting => "key" in e);

/** The settings file for these preferences. */
export function writeSettingsFile(s: FileSettings): string {
  const out: string[] = [
    "// Shooting Script Liner settings",
    "// Import this file in Settings > Settings file to use these settings in another browser.",
    "// Lines starting with // are notes and are ignored. A setting you delete keeps what that browser has.",
    "// Project settings are saved in the project file. The ones kept as your own profiles are at the end of this one.",
    "{",
    `  "version": ${SETTINGS_FILE_VERSION},`,
  ];
  const lines: string[] = [];
  for (const entry of ENTRIES) {
    if ("section" in entry) {
      if (entry.section) lines.push("", `// ---------- ${entry.section} ----------`);
      if (entry.section && entry.notes) lines.push("//");
      if (entry.notes) lines.push(...(entry.section ? entry.notes : ["", ...entry.notes]).map((n) => (n ? `// ${n}` : "")));
      if (entry.section) lines.push("");
      continue;
    }
    if (entry.note) lines.push(`// ${entry.note}`);
    lines.push(`${JSON.stringify(entry.key)}: ${inline(entry.read(s))},`);
  }
  lines.push(...writeProfiles(s));
  // No comma after the last setting.
  let last = lines.length - 1;
  while (last > 0 && !lines[last]!.endsWith(",")) last--;
  lines[last] = lines[last]!.slice(0, -1);
  out.push(...lines.map((l) => (l ? `  ${l}` : "")), "}", "");
  return out.join("\n");
}

/** Removes // and /* *\/ notes and trailing commas, leaving text inside quotes alone. */
export function stripJsonComments(textIn: string): string {
  let out = "";
  let i = 0;
  while (i < textIn.length) {
    const c = textIn[i]!;
    if (c === '"') {
      let j = i + 1;
      while (j < textIn.length && textIn[j] !== '"') j += textIn[j] === "\\" ? 2 : 1;
      out += textIn.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && textIn[i + 1] === "/") {
      while (i < textIn.length && textIn[i] !== "\n") i++;
    } else if (c === "/" && textIn[i + 1] === "*") {
      const end = textIn.indexOf("*/", i + 2);
      i = end < 0 ? textIn.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

export type SettingsImport = {
  settings: FileSettings;
  /** How many settings were read. */
  applied: number;
  /** Settings left as they were, and why. */
  skipped: string[];
};

/** Settings of older versions that are gone. A file that still has them is fine. */
const GONE = ["sheetPdf.boards", "sheetPdf.framesPerPage"];

/** Reads a settings file over the current preferences. Throws when the file isn't readable at all. */
export function readSettingsFile(textIn: string, current: FileSettings): SettingsImport {
  let data: unknown;
  try {
    data = JSON.parse(stripJsonComments(textIn.replace(/^﻿/, "")));
  } catch (e) {
    throw new Error(`This isn't a settings file that can be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("This isn't a settings file: it should start with {.");
  const values = data as Record<string, unknown>;
  if (typeof values.version === "number" && values.version > SETTINGS_FILE_VERSION) {
    throw new Error("This settings file is from a newer version of the app.");
  }

  const s: FileSettings = structuredClone(current);
  const skipped: string[] = [];
  let applied = 0;
  if ("sheetPdf.framesPerPage" in values) Object.assign(s.exports.sheetPdf, gridOfOld(values["sheetPdf.framesPerPage"], values["sheetPdf.direction.storyboard"]));
  const byKey = new Map(SETTINGS.map((x) => [x.key, x]));
  applied += readProfiles(values, s, skipped);
  for (const [key, raw] of Object.entries(values)) {
    if (key === "version" || isProfileKey(key) || GONE.includes(key)) continue;
    const setting = byKey.get(key);
    if (!setting) {
      skipped.push(`${key}: not a setting this app knows`);
      continue;
    }
    const value = setting.check(raw);
    if (value === undefined) {
      skipped.push(`${key}: ${JSON.stringify(raw)} isn't an allowed value${setting.note ? ` (${setting.note.replace(/^[^:]*:\s*/, "")})` : ""}`);
      continue;
    }
    setting.write(s, value);
    applied++;
  }

  // Keys are checked together: a clash or a browser key goes back to its default.
  const wantedTools = s.toolKeybinds;
  s.toolKeybinds = sanitizeToolKeybinds({ ...DEFAULT_TOOL_KEYBINDS, ...wantedTools });
  for (const tool of TOOL_KEYBIND_ORDER) {
    if (s.toolKeybinds[tool] !== wantedTools[tool]) skipped.push(`shortcut.tool.${tool}: "${wantedTools[tool].toUpperCase()}" is used by another tool`);
  }
  // Tools are settled first; a command whose key a tool (or an earlier command) has loses it.
  const wanted = s.shortcuts;
  s.shortcuts = sanitizeOverrides(s.toolKeybinds, wanted);
  for (const c of COMMANDS) {
    const asked = wanted[c.id] ?? c.keys;
    const got = s.shortcuts[c.id] ?? c.keys;
    if (asked.join() === got.join()) continue;
    const now = got.length ? `it keeps ${inline(got.length === 1 ? got[0] : got)}` : "it has no key now";
    skipped.push(`shortcut.${c.id}: ${inline(asked.length === 1 ? asked[0] : asked)} is taken by another key or kept by the browser; ${now}`);
  }
  if (s.coveragePatterns?.map(patternText).join("\n") === BUILT_IN_PATTERNS.map(patternText).join("\n")) s.coveragePatterns = null;
  return { settings: s, applied, skipped };
}

/** The file settings out of the full preferences. */
export function fileSettingsOf(p: PrefsValues): FileSettings {
  return {
    colorTheme: p.colorTheme, uiScale: p.uiScale, lengthUnit: p.lengthUnit, viewerLayoutMode: p.viewerLayoutMode,
    viewerZoomPercent: p.viewerZoomPercent, showActionBar: p.showActionBar, actionBarSwatches: p.actionBarSwatches,
    alignmentGuides: p.alignmentGuides, rulers: p.rulers, rulerUnit: p.rulerUnit, toolHints: p.toolHints, rowColors: p.rowColors,
    confirmDeletes: p.confirmDeletes, lineHitTolerancePx: p.lineHitTolerancePx, touchFingers: p.touchFingers,
    autosave: p.autosave, autosaveSeconds: p.autosaveSeconds, restorePoints: p.restorePoints, maxMountedPdfPages: p.maxMountedPdfPages,
    tableZoom: p.tableZoom, toolKeybinds: p.toolKeybinds, shortcuts: p.shortcuts,
    coveragePatterns: p.coveragePatterns, profiles: p.profiles, newProfile: p.newProfile, exports: p.exports,
  };
}
