import { describe, expect, it } from "vitest";
import { DEFAULT_EXPORTS } from "../model/exports";
import { DEFAULT_TOOL_KEYBINDS } from "../types/toolKeybinds";
import { defaultSettings } from "../model/defaults";
import { profileSettings, type Profile } from "../model/profiles";
import { readSettingsFile, stripJsonComments, writeSettingsFile, type FileSettings } from "./settingsFile";

const base: FileSettings = {
  colorTheme: "dark", uiScale: 100, lengthUnit: "pt", viewerLayoutMode: "spread", viewerZoomPercent: 100,
  showActionBar: true, actionBarSwatches: "above", alignmentGuides: false, rulers: false, rulerUnit: "in", toolHints: true, rowColors: true, confirmDeletes: true, lineHitTolerancePx: 12, touchFingers: "auto",
  autosave: true, autosaveSeconds: 3, restorePoints: 5, maxMountedPdfPages: 10, tableZoom: 1,
  toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS }, shortcuts: {}, coveragePatterns: null, profiles: [], newProfile: "Basics",
  exports: DEFAULT_EXPORTS,
};

/** A profile with something of every kind changed. */
const mine: Profile = (() => {
  const s = defaultSettings();
  s.general = { ...s.general, shotIdStyle: "decimal", clock: "24", newShotStatus: "shot" };
  s.captions.defaultDivider = "comma";
  s.captions.fields = [
    { id: "movement", print: true, divider: "custom", dividerText: ": (…) " },
    { id: "shotNumber", print: true, divider: "space" },
  ];
  s.lists.tags = [{ key: "custom:crane", label: "Crane" }];
  s.fieldsOff = ["lut", "stunts"];
  s.days = { call: "06:30", lunchAt: "13:00", lunchMinutes: 45, ratings: { best: "Circle" } };
  return { name: "Film style", settings: profileSettings(s, { movement: ["Pan", "Tilt"], lut: [] }) };
})();

describe("settings file", () => {
  it("puts every setting on its own line with a note above, and the key guide above the shortcuts", () => {
    const text = writeSettingsFile(base);
    expect(text).toContain('// App colors: "dark", "light", or "system" (follows your device)\n  "appearance.theme": "dark",');
    expect(text).toContain('"shortcut.redo": ["Ctrl+Shift+Z", "Ctrl+Y"],');
    expect(text.indexOf("How to write a key")).toBeLessThan(text.indexOf('"shortcut.tool.select"'));
    expect(text).toMatch(/"profiles.newProjects": "Basics"\n\}/);
  });

  it("reads back what it writes", () => {
    const changed: FileSettings = {
      ...base,
      colorTheme: "light",
      touchFingers: "pan",
      tableZoom: 1.3,
      toolKeybinds: { ...DEFAULT_TOOL_KEYBINDS, line: "l" },
      shortcuts: { scenesView: ["Ctrl+K"] },
      profiles: [mine, { ...mine, name: "Second \"unit\"" }], newProfile: "Film style", coveragePatterns: [{ name: "Mine", shots: [{ type: "WS", who: "all" }, { type: "CU", who: "each" }] }],
      exports: { ...DEFAULT_EXPORTS, linedPdf: { ...DEFAULT_EXPORTS.linedPdf, include: { ...DEFAULT_EXPORTS.linedPdf.include, notes: false } }, sheetPdf: { ...DEFAULT_EXPORTS.sheetPdf, direction: { ...DEFAULT_EXPORTS.sheetPdf.direction, gear: "landscape" as const } }, schedulePdf: { ...DEFAULT_EXPORTS.schedulePdf, shots: false } },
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

  it("writes a profile's settings one to a line, and lists the ones it can't use", () => {
    const text = writeSettingsFile({ ...base, profiles: [mine] });
    expect(text).toContain('"profile.1.captions.fields": ["movement: custom: : (…) ", "shotNumber: space"],');
    expect(text).toContain('// When new days start, as 07:30\n  "profile.1.days.call": "06:30",');
    const { settings, skipped } = readSettingsFile(text.replace('"06:30"', '"half six"').replace('"profile.1.name": "Film style"', '"profile.1.name": "Other"'), { ...base, profiles: [mine] });
    expect(settings.profiles.map(({ name }) => name)).toEqual(["Film style", "Other"]);
    expect(settings.profiles[1]!.settings.days?.call).toBeUndefined();
    expect(skipped).toEqual([expect.stringContaining("profile.1.days.call: \"half six\" isn't an allowed value")]);
  });

  it("puts a profile in place of the one with its name, and refuses a built-in name", () => {
    const file = '{ "profile.1.name": "film STYLE", "profile.1.fieldsOff": ["iso"], "profile.2.name": "Basics", "profile.2.fieldsOff": [] }';
    const { settings, skipped } = readSettingsFile(file, { ...base, profiles: [mine] });
    expect(settings.profiles).toHaveLength(1);
    expect(settings.profiles[0]!.settings.fieldsOff).toEqual(["iso"]);
    expect(skipped).toEqual([expect.stringContaining("profile.2.name")]);
  });

  it("makes a profile of the default columns and lists in an older file", () => {
    const { settings, skipped } = readSettingsFile('{ "columns.turnedOff": ["iso"], "suggestions.movement": ["Pan"], "suggestions.angle": [] }', base);
    expect(skipped).toEqual([]);
    expect(settings.newProfile).toBe("My defaults");
    expect(settings.profiles[0]!.settings).toMatchObject({ fieldsOff: ["iso"], suggestions: { movement: ["Pan"], angle: [] } });
  });

  it("refuses files it can't read", () => {
    expect(() => readSettingsFile("not json", base)).toThrow(/can be read/);
    expect(() => readSettingsFile("[]", base)).toThrow(/start with/);
    expect(() => readSettingsFile('{"version": 99}', base)).toThrow(/newer/);
  });
});
