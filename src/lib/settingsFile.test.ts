import { describe, expect, it } from "vitest";
import { DEFAULT_PDF_OPTIONS } from "../model/pdfOptions";
import { DEFAULT_SHOT_LIST_PDF } from "../model/shotListPdf";
import { DEFAULT_TOOL_KEYBINDS } from "../types/toolKeybinds";
import { readSettingsFile, stripJsonComments, writeSettingsFile, type FileSettings } from "./settingsFile";

const base: FileSettings = {
  colorTheme: "dark", uiScale: 100, lengthUnit: "pt", viewerLayoutMode: "spread", viewerZoomPercent: 100,
  showActionBar: true, actionBarSwatches: "above", alignmentGuides: false, rulers: false, rulerUnit: "in", toolHints: true, confirmDeletes: true, lineHitTolerancePx: 12, touchFingers: "auto",
  autosave: true, autosaveSeconds: 3, restorePoints: 5, maxMountedPdfPages: 10, tableGroupBy: "scene", tableZoom: 1,
  toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS }, shortcuts: {}, suggestionDefaults: {}, coveragePatterns: null, fieldsOffDefaults: [],
  linedPdf: DEFAULT_PDF_OPTIONS, shotListPdf: DEFAULT_SHOT_LIST_PDF,
};

describe("settings file", () => {
  it("puts every setting on its own line with a note above, and the key guide above the shortcuts", () => {
    const text = writeSettingsFile(base);
    expect(text).toContain('// App colors: "dark", "light", or "system" (follows your device)\n  "appearance.theme": "dark",');
    expect(text).toContain('"shortcut.redo": ["Ctrl+Shift+Z", "Ctrl+Y"],');
    expect(text.indexOf("How to write a key")).toBeLessThan(text.indexOf('"shortcut.tool.select"'));
    expect(text).toMatch(/"shotListPdf.skipPriority": \[\]\n\}/);
  });

  it("reads back what it writes", () => {
    const changed: FileSettings = {
      ...base,
      colorTheme: "light",
      touchFingers: "pan",
      tableZoom: 1.3,
      toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS, line: "l" },
      shortcuts: { scenesView: ["Ctrl+K"] },
      suggestionDefaults: { movement: ["Pan", "Tilt"] }, coveragePatterns: [{ name: "Mine", shots: [{ type: "WS", who: "all" }, { type: "CU", who: "each" }] }], fieldsOffDefaults: ["lut", "stunts"],
      linedPdf: { ...DEFAULT_PDF_OPTIONS, include: { ...DEFAULT_PDF_OPTIONS.include, notes: false } },
    };
    const back = readSettingsFile(writeSettingsFile(changed), base);
    expect(back.skipped).toEqual([]);
    expect(back.settings).toEqual(changed);
  });

  it("ignores notes, even ones that look like keys inside quotes, and trailing commas", () => {
    expect(JSON.parse(stripJsonComments('{\n  // note\n  "a": "x//y", /* more */ "b": [1,],\n}'))).toEqual({ a: "x//y", b: [1] });
  });

  it("keeps what this browser has for missing settings, and lists the ones it can't use", () => {
    const text = `{
      "appearance.theme": "purple",
      "view.zoomPercent": 150,
      "shortcut.save": "Ctrl+W",
      "shortcut.tool.line": "S",
      "nonsense": 1
    }`;
    const { settings, applied, skipped } = readSettingsFile(text, base);
    expect(settings.colorTheme).toBe("dark");
    expect(settings.viewerZoomPercent).toBe(150);
    // The Line tool takes S, so Toggle snap is left with no key (and says so).
    expect(settings.toolKeybinds.line).toBe("s");
    expect(settings.shortcuts).toEqual({ snap: [] });
    expect(applied).toBe(3);
    expect(skipped.map((s) => s.split(":")[0])).toEqual(["appearance.theme", "nonsense", "shortcut.save", "shortcut.snap"]);
    expect(skipped[3]).toContain("no key now");
  });

  it("never leaves two commands on one key", () => {
    const text = writeSettingsFile(base).replace('"shortcut.save": "Ctrl+S"', '"shortcut.save": "Ctrl+L"');
    const { settings, skipped } = readSettingsFile(text, base);
    expect(settings.shortcuts).toEqual({ save: ["Ctrl+L"], lock: [] });
    expect(skipped).toEqual([expect.stringMatching(/^shortcut.lock: "Ctrl\+L" is taken.*no key now$/)]);
  });

  it("refuses files it can't read", () => {
    expect(() => readSettingsFile("not json", base)).toThrow(/can be read/);
    expect(() => readSettingsFile("[]", base)).toThrow(/start with/);
    expect(() => readSettingsFile('{"version": 99}', base)).toThrow(/newer/);
  });
});
