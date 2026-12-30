/*
 * Keyboard shortcuts: every command that has a key, its default keys, and
 * the rules for changing them. A key is written like "Ctrl+Shift+H", "Alt+T",
 * "S" or "?". "Ctrl" also means Cmd on a Mac.
 *
 * Tool keys (single letters) are stored with the tools; the other commands
 * store only the keys changed from their defaults.
 */
import type { ScriptTool } from "../types/annotations";
import { TOOL_KEYBIND_LABELS, TOOL_KEYBIND_ORDER, type ToolKeybinds } from "../types/toolKeybinds";

export type CommandId =
  | "save" | "open" | "exportPdf" | "settings" | "find" | "search" | "shortcuts"
  | "undo" | "redo" | "cut" | "copy" | "paste" | "pasteInPlace" | "duplicate" | "lock" | "selectAll" | "bringToFront" | "sendToBack"
  | "tabScript" | "tabSetups" | "tabStoryboards" | "tabTable" | "tabSchedule" | "tabOnSet" | "newTake" | "rateBest" | "rateGood" | "rateOkay" | "rateBad" | "takeTimer" | "filmedNext"
  | "hideShot" | "hideScene" | "showAll" | "scenesView" | "zoomIn" | "zoomOut" | "zoomFit" | "snap" | "guides" | "rulers" | "coverage" | "projectCheck";

export type ShortcutId = CommandId | `tool.${ScriptTool}`;

/** The headings commands are listed under. Those of "On set" act only on that tab. */
export const COMMAND_GROUPS = ["File", "Edit", "View", "Tabs", "On set"] as const;

export type CommandInfo = {
  id: CommandId;
  label: string;
  group: (typeof COMMAND_GROUPS)[number];
  keys: string[];
  /** Also works while typing in a field (only keys with Ctrl do). */
  typing?: boolean;
};

export const COMMANDS: CommandInfo[] = [
  { id: "save", label: "Save", group: "File", keys: ["Ctrl+S"], typing: true },
  { id: "open", label: "Open", group: "File", keys: ["Ctrl+O"], typing: true },
  { id: "exportPdf", label: "Export lined PDF", group: "File", keys: ["Ctrl+E"], typing: true },
  { id: "settings", label: "Settings", group: "File", keys: ["Ctrl+,"], typing: true },
  { id: "shortcuts", label: "This list of shortcuts", group: "File", keys: ["?"] },
  { id: "undo", label: "Undo", group: "Edit", keys: ["Ctrl+Z"] },
  { id: "redo", label: "Redo", group: "Edit", keys: ["Ctrl+Shift+Z", "Ctrl+Y"] },
  { id: "cut", label: "Cut", group: "Edit", keys: ["Ctrl+X"] },
  { id: "copy", label: "Copy", group: "Edit", keys: ["Ctrl+C"] },
  { id: "paste", label: "Paste", group: "Edit", keys: ["Ctrl+V"] },
  { id: "pasteInPlace", label: "Paste in place", group: "Edit", keys: ["Ctrl+Shift+V"] },
  { id: "duplicate", label: "Duplicate", group: "Edit", keys: ["Ctrl+D"] },
  { id: "selectAll", label: "Select all on page", group: "Edit", keys: ["Ctrl+A"] },
  { id: "lock", label: "Lock in place / unlock", group: "Edit", keys: ["Ctrl+L"] },
  { id: "bringToFront", label: "Bring to front", group: "Edit", keys: ["]"] },
  { id: "sendToBack", label: "Send to back", group: "Edit", keys: ["["] },
  { id: "find", label: "Find on script", group: "Edit", keys: ["Ctrl+F"], typing: true },
  { id: "search", label: "Search everything", group: "Edit", keys: ["Ctrl+Shift+F"], typing: true },
  { id: "hideShot", label: "Hide shot", group: "View", keys: ["Ctrl+H"] },
  { id: "hideScene", label: "Hide scene", group: "View", keys: ["Ctrl+Shift+H"] },
  { id: "showAll", label: "Show everything hidden", group: "View", keys: ["Alt+H"] },
  { id: "scenesView", label: "Open the table, or go back", group: "View", keys: ["Alt+T"] },
  { id: "zoomIn", label: "Zoom in", group: "View", keys: ["Ctrl+=", "Ctrl++"], typing: true },
  { id: "zoomOut", label: "Zoom out", group: "View", keys: ["Ctrl+-"], typing: true },
  { id: "zoomFit", label: "Fit page", group: "View", keys: ["Ctrl+0"], typing: true },
  { id: "snap", label: "Toggle snap", group: "View", keys: ["S"] },
  { id: "guides", label: "Alignment guides on / off", group: "View", keys: ["Alt+G"] },
  { id: "rulers", label: "Show or hide rulers and guide lines", group: "View", keys: ["Alt+R"] },
  { id: "coverage", label: "Coverage check on / off", group: "View", keys: ["Alt+C"] },
  { id: "projectCheck", label: "Project check on / off", group: "View", keys: ["Alt+P"] },
  { id: "tabScript", label: "Script", group: "Tabs", keys: ["Alt+1"] },
  { id: "tabSetups", label: "Setups", group: "Tabs", keys: ["Alt+2"] },
  { id: "tabStoryboards", label: "Storyboards", group: "Tabs", keys: ["Alt+3"] },
  { id: "tabTable", label: "Table", group: "Tabs", keys: ["Alt+4"] },
  { id: "tabSchedule", label: "Schedule", group: "Tabs", keys: ["Alt+5"] },
  { id: "tabOnSet", label: "On set", group: "Tabs", keys: ["Alt+6"] },
  { id: "newTake", label: "New take", group: "On set", keys: ["N"] },
  { id: "rateBest", label: "Rate the take Best", group: "On set", keys: ["1"] },
  { id: "rateGood", label: "Rate the take Good", group: "On set", keys: ["2"] },
  { id: "rateOkay", label: "Rate the take Okay", group: "On set", keys: ["3"] },
  { id: "rateBad", label: "Rate the take Bad", group: "On set", keys: ["4"] },
  { id: "takeTimer", label: "Start or stop timing the take", group: "On set", keys: ["Space"] },
  { id: "filmedNext", label: "Filmed, next shot", group: "On set", keys: ["Alt+Enter"] },
];

export const COMMAND_BY_ID = Object.fromEntries(COMMANDS.map((c) => [c.id, c])) as Record<CommandId, CommandInfo>;

/** Keys changed from their defaults. An empty list means no key. */
export type ShortcutOverrides = Partial<Record<CommandId, string[]>>;
export type Bindings = Record<ShortcutId, string[]>;

/** Keys the browser keeps for itself, so a page never sees them. */
const BROWSER_KEYS = new Set([
  "Ctrl+T", "Ctrl+W", "Ctrl+N", "Ctrl+Q", "Ctrl+Shift+T", "Ctrl+Shift+N", "Ctrl+Shift+W",
  "Ctrl+Shift+I", "Ctrl+Shift+J", "F5", "F11", "F12",
]);

type Parts = { ctrl: boolean; alt: boolean; shift: boolean; key: string };

/** Enter needs a modifier, since on its own it presses buttons and finishes typing. */
const isBindableKey = ({ ctrl, alt, key }: Parts) => (key.length === 1 && key !== " ") || key === "Space" || (key === "Enter" && (ctrl || alt)) || /^F([1-9]|1[0-2])$/.test(key);

function join({ ctrl, alt, shift, key }: Parts): string {
  return [ctrl && "Ctrl", alt && "Alt", shift && "Shift", key].filter(Boolean).join("+");
}

function parseCombo(combo: string): Parts | null {
  const parts: Parts = { ctrl: false, alt: false, shift: false, key: "" };
  let rest = combo.trim();
  for (;;) {
    const mod = (["Ctrl", "Cmd", "Alt", "Shift"] as const).find((m) => rest.toLowerCase().startsWith(`${m.toLowerCase()}+`) && rest.length > m.length + 1);
    if (!mod) break;
    if (mod === "Cmd" || mod === "Ctrl") parts.ctrl = true;
    else if (mod === "Alt") parts.alt = true;
    else parts.shift = true;
    rest = rest.slice(mod.length + 1);
  }
  const named = ["Space", "Enter"].find((name) => name.toLowerCase() === rest.toLowerCase());
  const whole = { ...parts, key: named ?? (rest.length === 1 ? rest.toUpperCase() : rest) };
  return isBindableKey(whole) ? whole : null;
}

/** The same key written the standard way, or null when it can't be a shortcut. */
export function normalizeCombo(combo: string): string | null {
  const parts = parseCombo(combo);
  return parts ? join(parts) : null;
}

export function hasCtrl(combo: string): boolean {
  return !!parseCombo(combo)?.ctrl;
}

const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"]);

/** Whether the event is only a modifier going down (the rest of the key is still to come). */
export function isModifierOnly(e: Pick<KeyboardEvent, "key">): boolean {
  return MODIFIER_KEYS.has(e.key);
}

/** The key pressed, written as a shortcut, or null for keys that can't be one. */
export function comboFromEvent(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string | null {
  if (isModifierOnly(e)) return null;
  let key = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  // Alt on a Mac types a symbol (Alt+T is "†"): use the key's place instead.
  if ((e.altKey || ctrl) && /^Key[A-Z]$/.test(e.code) && !/^[a-z]$/i.test(key)) key = e.code.slice(3);
  if (e.altKey && /^Digit\d$/.test(e.code) && !/^\d$/.test(key)) key = e.code.slice(5);
  if (key === " ") key = "Space";
  if (key.length === 1) key = key.toUpperCase();
  // Shift only counts with letters and named keys; elsewhere it already changed the key ("?" is Shift+/).
  const shift = e.shiftKey && (/^[A-Z]$/.test(key) || key.length > 1);
  const parts = { ctrl, alt: e.altKey, shift, key };
  return isBindableKey(parts) ? join(parts) : null;
}

export const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** How a key reads on screen: Cmd instead of Ctrl on a Mac. */
export function formatCombo(combo: string, mac = isMac()): string {
  return mac ? combo.replace(/^Ctrl\+/, "Cmd+") : combo;
}

export function shortcutLabel(id: ShortcutId): string {
  if (id.startsWith("tool.")) return TOOL_KEYBIND_LABELS[id.slice(5) as ScriptTool];
  return COMMAND_BY_ID[id as CommandId].label;
}

export const toolShortcutId = (tool: ScriptTool): ShortcutId => `tool.${tool}`;

/** Every shortcut's current keys. */
export function currentBindings(tools: ToolKeybinds, overrides: ShortcutOverrides): Bindings {
  const out = {} as Bindings;
  for (const tool of TOOL_KEYBIND_ORDER) out[toolShortcutId(tool)] = [tools[tool].toUpperCase()];
  for (const c of COMMANDS) out[c.id] = overrides[c.id] ?? c.keys;
  return out;
}

export function commandForCombo(bindings: Bindings, combo: string): ShortcutId | null {
  for (const [id, keys] of Object.entries(bindings)) if (keys.includes(combo)) return id as ShortcutId;
  return null;
}

/** Checks a new key for a shortcut. */
export function validateShortcut(
  bindings: Bindings,
  id: ShortcutId,
  combo: string | null
): { ok: true; combo: string } | { ok: false; reason: string } {
  const key = combo && normalizeCombo(combo);
  if (!key) return { ok: false, reason: "That key can't be a shortcut. Use a letter, number, symbol, Space or F key, with Ctrl or Alt if you like." };
  if (id.startsWith("tool.") && !/^[A-Z]$/.test(key)) return { ok: false, reason: "Tools use a single letter (A–Z)." };
  if (BROWSER_KEYS.has(key)) return { ok: false, reason: `The browser keeps ${formatCombo(key)} for itself.` };
  const owner = commandForCombo(bindings, key);
  if (owner && owner !== id) return { ok: false, reason: `${formatCombo(key)} is already used for ${shortcutLabel(owner)}.` };
  return { ok: true, combo: key };
}

/**
 * The keys to store for a command given the keys wanted: only the ones no
 * other shortcut has. Returns undefined when that is just the defaults.
 */
export function freeKeys(bindings: Bindings, id: CommandId, wanted: string[]): string[] | undefined {
  const keys = wanted.filter((k) => {
    const owner = commandForCombo(bindings, k);
    return !owner || owner === id;
  });
  return keys.join() === COMMAND_BY_ID[id].keys.join() ? undefined : keys;
}

/**
 * Saved keys made safe, so no key ever belongs to two shortcuts. A key that
 * can't be read, is kept by the browser, or is already taken is dropped; a
 * command whose saved keys are all unusable gets whichever defaults are free.
 */
export function sanitizeOverrides(tools: ToolKeybinds, raw: unknown): ShortcutOverrides {
  const saved = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const used = new Set(TOOL_KEYBIND_ORDER.map((t) => tools[t].toUpperCase()));
  const usable = (k: string | null): k is string => !!k && !BROWSER_KEYS.has(k) && !used.has(k);
  const out: ShortcutOverrides = {};
  for (const c of COMMANDS) {
    const value = saved[c.id];
    const wanted = Array.isArray(value) ? value.map((k) => (typeof k === "string" ? normalizeCombo(k) : null)) : null;
    // The saved keys when every one is usable (an empty list means no key), else the free defaults.
    const keys = wanted && wanted.every(usable) ? (wanted as string[]) : c.keys.filter(usable);
    keys.forEach((k) => used.add(k));
    if (keys.join() !== c.keys.join()) out[c.id] = keys;
  }
  return out;
}
