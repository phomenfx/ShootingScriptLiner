import type { ScriptTool } from "../types/annotations";
import {
  DEFAULT_TOOL_KEYBINDS,
  TOOL_KEYBIND_ORDER,
  type ToolKeybinds,
} from "../types/toolKeybinds";

/** Normalize a captured key to a single lowercase letter (a–z). */
export function normalizeToolKey(key: string): string | null {
  if (key.length !== 1) return null;
  const lower = key.toLowerCase();
  if (lower >= "a" && lower <= "z") return lower;
  return null;
}

export function formatToolKeyDisplay(key: string): string {
  return key.length === 1 ? key.toUpperCase() : key;
}

/** Ensure single letters; fall back to defaults on invalid or duplicate keys. */
export function sanitizeToolKeybinds(binds: ToolKeybinds): ToolKeybinds {
  const out: ToolKeybinds = { ...DEFAULT_TOOL_KEYBINDS };
  const used = new Set<string>();

  for (const tool of TOOL_KEYBIND_ORDER) {
    const norm = normalizeToolKey(binds[tool] ?? "");
    // A tool with no key of its own takes its default, or a free letter when another tool has that.
    const key = [norm, DEFAULT_TOOL_KEYBINDS[tool], ..."abcdefghijklmnopqrstuvwxyz"].find((k): k is string => !!k && !used.has(k))!;
    out[tool] = key;
    used.add(key);
  }
  return out;
}

export function toolForKey(key: string, binds: ToolKeybinds): ScriptTool | null {
  const norm = normalizeToolKey(key);
  if (!norm) return null;
  for (const tool of TOOL_KEYBIND_ORDER) {
    if (binds[tool] === norm) return tool;
  }
  return null;
}
