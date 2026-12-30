import { describe, expect, it } from "vitest";
import { usePrefsStore } from "../stores/prefsStore";
import { DEFAULT_TOOL_KEYBINDS } from "../types/toolKeybinds";
import { comboFromEvent, commandForCombo, currentBindings, formatCombo, normalizeCombo, sanitizeOverrides, validateShortcut } from "./shortcuts";

const key = (key: string, code: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) =>
  comboFromEvent({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

const defaults = currentBindings(DEFAULT_TOOL_KEYBINDS, {});

describe("shortcuts", () => {
  it("reads key presses the standard way", () => {
    expect(key("s", "KeyS", { ctrlKey: true })).toBe("Ctrl+S");
    expect(key("s", "KeyS", { metaKey: true })).toBe("Ctrl+S");
    expect(key("Z", "KeyZ", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+Z");
    expect(key("?", "Slash", { shiftKey: true })).toBe("?");
    expect(key("+", "Equal", { ctrlKey: true, shiftKey: true })).toBe("Ctrl++");
    // Alt+T on a Mac types a dagger.
    expect(key("†", "KeyT", { altKey: true })).toBe("Alt+T");
    expect(key("Shift", "ShiftLeft", { shiftKey: true })).toBeNull();
    expect(key("Enter", "Enter")).toBeNull();
    expect(key("Enter", "Enter", { altKey: true })).toBe("Alt+Enter");
    expect(key(" ", "Space")).toBe("Space");
    expect(key("1", "Digit1", { altKey: true })).toBe("Alt+1");
  });

  it("parses keys written by hand, including the plus key", () => {
    expect(normalizeCombo("ctrl+shift+h")).toBe("Ctrl+Shift+H");
    expect(normalizeCombo("Cmd+S")).toBe("Ctrl+S");
    expect(normalizeCombo("Ctrl++")).toBe("Ctrl++");
    expect(normalizeCombo("Ctrl+")).toBeNull();
    expect(["space", "alt+enter", "Enter", "Tab"].map(normalizeCombo)).toEqual(["Space", "Alt+Enter", null, null]);
    expect(formatCombo("Ctrl+S", true)).toBe("Cmd+S");
  });

  it("gives no two commands the same key", () => {
    const keys = Object.values(defaults).flat();
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.map(normalizeCombo)).toEqual(keys);
    // A tool that was given N before New take had it keeps it.
    expect(sanitizeOverrides({ ...DEFAULT_TOOL_KEYBINDS, pen: "n" }, {})).toEqual({ newTake: [] });
  });

  it("finds the command for a key, tools included", () => {
    expect(commandForCombo(defaults, "Ctrl+Y")).toBe("redo");
    expect(commandForCombo(defaults, "F")).toBe("tool.line");
    expect(commandForCombo(defaults, "S")).toBe("snap");
  });

  it("refuses keys in use, browser keys and tool keys with modifiers", () => {
    expect(validateShortcut(defaults, "tool.line", "V")).toMatchObject({ ok: false, reason: expect.stringContaining("Select") });
    expect(validateShortcut(defaults, "tool.line", "S")).toMatchObject({ ok: false, reason: expect.stringContaining("snap") });
    expect(validateShortcut(defaults, "tool.line", "Ctrl+K")).toMatchObject({ ok: false });
    expect(validateShortcut(defaults, "save", "Ctrl+W")).toMatchObject({ ok: false });
    expect(validateShortcut(defaults, "save", null)).toMatchObject({ ok: false });
    expect(validateShortcut(defaults, "save", "Ctrl+Shift+S")).toEqual({ ok: true, combo: "Ctrl+Shift+S" });
    expect(validateShortcut(defaults, "save", "Ctrl+S")).toEqual({ ok: true, combo: "Ctrl+S" });
  });

  it("drops saved keys that can't be read or clash", () => {
    const out = sanitizeOverrides(DEFAULT_TOOL_KEYBINDS, { save: ["Ctrl+K"], open: ["V"], find: "nope", undo: ["Ctrl+T"] });
    expect(out).toEqual({ save: ["Ctrl+K"] });
    // A clash keeps the first; the second falls back to its default only if that's free.
    expect(sanitizeOverrides(DEFAULT_TOOL_KEYBINDS, { save: ["Ctrl+L"], lock: ["Ctrl+L"] })).toEqual({ save: ["Ctrl+L"], lock: [] });
    expect(sanitizeOverrides(DEFAULT_TOOL_KEYBINDS, { hideShot: ["Ctrl+Y"] })).toEqual({});
    expect(sanitizeOverrides(DEFAULT_TOOL_KEYBINDS, { redo: ["Ctrl+Shift+Z"], hideShot: ["Ctrl+Y"] })).toEqual({ redo: ["Ctrl+Shift+Z"], hideShot: ["Ctrl+Y"] });
    expect(sanitizeOverrides(DEFAULT_TOOL_KEYBINDS, null)).toEqual({});
  });

  it("brings back only the default keys that are still free", () => {
    const prefs = usePrefsStore.getState();
    prefs.resetShortcuts();
    expect(prefs.setShortcut("redo", "Ctrl+K")).toBeNull();
    expect(usePrefsStore.getState().setShortcut("hideShot", "Ctrl+Y")).toBeNull();
    usePrefsStore.getState().resetShortcut("redo");
    expect(usePrefsStore.getState().shortcuts.redo).toEqual(["Ctrl+Shift+Z"]);
    usePrefsStore.getState().setShortcut("redo", "Ctrl+K");
    usePrefsStore.getState().setShortcut("redo", "Ctrl+Shift+Z");
    expect(usePrefsStore.getState().shortcuts.redo).toEqual(["Ctrl+Shift+Z"]);
    usePrefsStore.getState().resetShortcuts();
    usePrefsStore.getState().resetShortcut("redo");
    expect(usePrefsStore.getState().shortcuts.redo).toBeUndefined();
  });
});
