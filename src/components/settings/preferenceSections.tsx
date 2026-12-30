/** Settings saved in this browser. */
import { RULER_UNITS, type RulerUnit } from "../../lib/ruler";
import { APP_VERSION, LICENSE_URL, REPO_URL } from "../../lib/about";
import { type LengthUnit } from "../../lib/units";
import { FileCog, History, Info, Keyboard, MousePointer2, Palette, Ruler } from "lucide-react";
import {
  MAX_LINE_HIT_TOLERANCE_PX,
  MAX_MAX_MOUNTED_PDF_PAGES,
  MIN_LINE_HIT_TOLERANCE_PX,
  MIN_MAX_MOUNTED_PDF_PAGES,
  UI_SCALES,
  type ColorTheme,
  type UiScale,
} from "../../types/appPreferences";
import { COMMANDS, currentBindings, formatCombo, shortcutLabel, type ShortcutId } from "../../lib/shortcuts";
import { ShortcutSettings } from "../ShortcutSettings";
import { has } from "./search";
import { SettingsFileControls } from "./SettingsFileControls";
import { FIXED_SHORTCUTS, GESTURES } from "./texts";
import { Segmented, NumberField, Tick, type Section } from "./fields";
import { clearAutosave } from "../../io/autosave";
import { useSessionStore } from "../../stores/sessionStore";
import type { SettingsParts } from "./useSettingsParts";

const icon = { size: 15, strokeWidth: 1.75 } as const;

export const appearanceSection = ({ prefs }: SettingsParts): Section => ({
  id: "appearance",
  group: "Preferences",
  title: "Appearance",
  icon: <Palette {...icon} />,
  rows: [
    {
      label: "Theme",
      words: ["Dark", "Light", "System", "night", "mode"],
      control: () => (
        <Segmented<ColorTheme>
          value={prefs.colorTheme}
          options={[
            { value: "dark", label: "Dark" },
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
          ]}
          onChange={prefs.setColorTheme}
        />
      ),
    },
    {
      label: "UI scale",
      hint: "Size of menus, panels and forms. Pages have their own zoom.",
      words: ["zoom", "bigger", "smaller", "text size", ...UI_SCALES.map((scale) => `${scale}%`)],
      control: () => (
        <Segmented<UiScale>
          value={prefs.uiScale}
          options={UI_SCALES.map((scale) => ({ value: scale, label: `${scale}%` }))}
          onChange={prefs.setUiScale}
        />
      ),
    },
    {
      label: "Side panels",
      words: ["swap", "sides", "order", "Properties left", "Outliner left", "right", "switch"],
      control: () => (
        <Segmented
          value={prefs.panels.swapSides ? "scenes" : "properties"}
          options={[
            { value: "properties", label: "Properties left" },
            { value: "scenes", label: "Outliner left" },
          ]}
          onChange={(left) => prefs.setSwapSides(left === "scenes")}
        />
      ),
    },
    {
      label: "In an upright window",
      hint: "When the window is taller than wide.",
      words: ["swap", "tablet", "phone", "portrait", "Panels on top", "Page on top", "top", "bottom"],
      control: () => (
        <Segmented
          value={prefs.panels.pageOnTop ? "top" : "bottom"}
          options={[
            { value: "bottom", label: "Panels on top" },
            { value: "top", label: "Page on top" },
          ]}
          onChange={(at) => prefs.setPageOnTop(at === "top")}
        />
      ),
    },
    {
      label: "Outliner color highlights",
      hint: "Tints scenes and setups in the lists.",
      words: ["row colors", "schedule", "on set", "colour"],
      control: (id) => <Tick id={id} checked={prefs.rowColors} onChange={prefs.setRowColors} />,
    },
    {
      label: "Floating action bar",
      hint: "The buttons beside a selected mark.",
      words: ["toolbar", "copy", "paste", "link", "duplicate", "split", "lock", "delete"],
      control: (id) => <Tick id={id} checked={prefs.showActionBar} onChange={prefs.setShowActionBar} />,
    },
    {
      label: "Tool hints",
      hint: "The line of help under the page.",
      words: ["tips"],
      control: (id) => <Tick id={id} checked={prefs.toolHints} onChange={prefs.setToolHints} />,
    },
    {
      label: "Action bar swatches",
      hint: "Where its colors open. Below suits a Mac, whose color picker opens above.",
      words: ["Above the bar", "Below the bar", "colour", "mac"],
      control: (id) => (
        <select id={id} value={prefs.actionBarSwatches} onChange={(e) => prefs.setActionBarSwatches(e.target.value as "above" | "below")}>
          <option value="above">Above the bar</option>
          <option value="below">Below the bar</option>
        </select>
      ),
    },
    {
      label: "Panel sizes",
      words: ["width", "layout", "reset"],
      control: () => (
        <button type="button" className="dialog-btn" onClick={prefs.resetPanelWidths}>
          Reset panel sizes
        </button>
      ),
    },
  ],
});

export const pageSection = ({ prefs, s, setDrawing }: SettingsParts): Section => ({
  id: "page",
  group: "Preferences",
  title: "Page and rulers",
  icon: <Ruler {...icon} />,
  rows: [
    {
      label: "Units for sizes",
      hint: "Lines, outlines, shapes and pictures. Fonts stay in points.",
      words: ["metric", "Points", "Inches", "Millimeters", "thickness", "mm", "pt"],
      control: (id) => (
        <select id={id} value={prefs.lengthUnit} onChange={(e) => prefs.setLengthUnit(e.target.value as LengthUnit)}>
          <option value="pt">Points (pt)</option>
          <option value="in">Inches (in)</option>
          <option value="mm">Millimeters (mm)</option>
        </select>
      ),
    },
    {
      label: "Rulers and guide lines",
      hint: "Drag out of a ruler to add a guide line. They never print.",
      words: ["measure"],
      control: (id) => <Tick id={id} checked={prefs.rulers} onChange={prefs.setRulers} />,
    },
    {
      label: "Ruler unit",
      hint: "Measures the paper itself.",
      words: RULER_UNITS.map((u) => u.label),
      control: (id) => (
        <select id={id} value={prefs.rulerUnit} onChange={(e) => prefs.setRulerUnit(e.target.value as RulerUnit)}>
          {RULER_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      label: "Alignment guides",
      hint: "Lines that show when things line up while you drag, with a gentle pull.",
      words: ["align", "magnet", "smart guides"],
      control: (id) => <Tick id={id} checked={prefs.alignmentGuides} onChange={prefs.setAlignmentGuides} />,
    },
    {
      label: "Snap angle step",
      hint: "What lines, edges and turning snap to. 0 turns Snap off. Saved with the project.",
      words: ["degrees", "rotate"],
      control: (id) => <NumberField id={id} value={s.drawing.angleSnapDegrees} min={0} max={90} unit="°" onChange={(angleSnapDegrees) => setDrawing({ angleSnapDegrees })} />,
    },
    {
      label: "First page alone",
      hint: "In a book spread, like a title page. Saved with the project.",
      words: ["book spread", "layout"],
      control: (id) => <Tick id={id} checked={s.drawing.firstPageAlone} onChange={(firstPageAlone) => setDrawing({ firstPageAlone })} />,
    },
    {
      label: "Pages kept loaded",
      hint: "In Continuous scroll. More is smoother, and uses more memory.",
      words: ["performance", "speed", "slow", "lag"],
      control: (id) => <NumberField id={id} value={prefs.maxMountedPdfPages} min={MIN_MAX_MOUNTED_PDF_PAGES} max={MAX_MAX_MOUNTED_PDF_PAGES} onChange={prefs.setMaxMountedPdfPages} />,
    },
  ],
});

export const autosaveSection = ({ prefs }: SettingsParts): Section => ({
  id: "autosave",
  group: "Preferences",
  title: "Autosave",
  icon: <History {...icon} />,
  rows: [
    {
      label: "Autosave",
      hint: "Offers unsaved work back next time. Saving to a file is still how you keep a project.",
      words: ["backup", "crash", "recover"],
      control: (id) => (
        <span className="set-inline">
          <Tick id={id} checked={prefs.autosave} onChange={prefs.setAutosave} />
          <select
            aria-label="How often"
            value={prefs.autosaveSeconds}
            disabled={!prefs.autosave}
            onChange={(e) => prefs.setAutosaveSeconds(Number(e.target.value))}
          >
            <option value={3}>A few seconds after a change</option>
            <option value={30}>At most every 30 seconds</option>
            <option value={60}>At most every minute</option>
            <option value={300}>At most every 5 minutes</option>
          </select>
          <button type="button" className="dialog-btn" onClick={clearAutosave}>
            Discard saved copy
          </button>
        </span>
      ),
    },
    {
      label: "Restore points",
      hint: "Earlier copies, about every 5 minutes, kept in this browser even after you save.",
      words: ["backup", "history", "versions", "undo"],
      control: (id) => (
        <span className="set-inline">
          <select id={id} aria-label="Restore points to keep" value={prefs.restorePoints} onChange={(e) => prefs.setRestorePoints(Number(e.target.value))}>
            <option value={0}>Keep none</option>
            <option value={3}>Keep 3</option>
            <option value={5}>Keep 5</option>
            <option value={10}>Keep 10</option>
          </select>
          <button type="button" className="dialog-btn" onClick={() => useSessionStore.getState().setRestorePointsOpen(true)}>
            Restore an earlier copy…
          </button>
        </span>
      ),
    },
  ],
});

export const mouseSection = ({ prefs }: SettingsParts): Section => ({
  id: "mouse",
  group: "Preferences",
  title: "Mouse and touch",
  icon: <MousePointer2 {...icon} />,
  rows: [
    {
      label: "How close a click must be",
      hint: "To pick a line, shape or pen stroke.",
      words: ["click distance", "select", "tolerance"],
      control: (id) => (
        <NumberField id={id} value={prefs.lineHitTolerancePx} min={MIN_LINE_HIT_TOLERANCE_PX} max={MAX_LINE_HIT_TOLERANCE_PX} unit="px" onChange={prefs.setLineHitTolerancePx} />
      ),
    },
    {
      label: "Fingers on the script",
      hint: "What one finger does on a touch screen.",
      help: "Auto: fingers draw until you use a pen, then they scroll and the pen draws. Two fingers always pinch to zoom and scroll. Holding a finger still opens the right-click menu.",
      words: ["touch", "tablet", "pen", "stylus", "Auto", "Draw and select", "Scroll"],
      control: (id) => (
        <select id={id} value={prefs.touchFingers} onChange={(e) => prefs.setTouchFingers(e.target.value as "auto" | "draw" | "pan")}>
          <option value="auto">Auto (scroll once a pen is used)</option>
          <option value="draw">Draw and select</option>
          <option value="pan">Scroll (tap to select)</option>
        </select>
      ),
    },
    {
      label: "Ask before deleting",
      hint: "Scenes, shots and a shot's lines. Undo brings them back either way.",
      words: ["confirm", "delete asks first", "warning"],
      control: (id) => <Tick id={id} checked={prefs.confirmDeletes} onChange={prefs.setConfirmDeletes} />,
    },
  ],
});

/** Names and their keys. A search leaves those it finds, or all when it found the list itself. */
function KeyList({ list, find }: { list: [string, string][]; find: string[] }) {
  const some = list.filter(([name, keys]) => has(find, name, keys));
  return (
    <dl className="set-shortcuts">
      {(some.length > 0 ? some : list).map(([name, keys]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{keys}</dd>
        </div>
      ))}
    </dl>
  );
}

export const shortcutsSection = ({ prefs }: SettingsParts): Section => ({
  id: "shortcuts",
  group: "Preferences",
  title: "Shortcuts",
  icon: <Keyboard {...icon} />,
  rows: [
    {
      label: "Keys",
      hint: "Click Change, then press the new key. Esc cancels.",
      help: "Tools use a single letter. Other commands can add Ctrl, Alt or Shift.",
      words: ["keyboard", "hotkey", "binding", ...Object.entries(currentBindings(prefs.toolKeybinds, prefs.shortcuts)).flatMap(([id, keys]) => [shortcutLabel(id as ShortcutId), ...keys.map((key) => formatCombo(key))]), ...COMMANDS.map((command) => command.group)],
      stacked: true,
      control: (_id, find) => <ShortcutSettings find={find} />,
    },
    { label: "Mouse and drawing", words: GESTURES.flat(), stacked: true, control: (_id, find) => <KeyList list={GESTURES} find={find} /> },
    { label: "Fixed shortcuts", hint: "These can't be changed.", words: FIXED_SHORTCUTS.flat(), stacked: true, control: (_id, find) => <KeyList list={FIXED_SHORTCUTS} find={find} /> },
  ],
});

export const settingsFileSection = (): Section => ({
  id: "settings-file",
  group: "Preferences",
  title: "Settings file",
  icon: <FileCog {...icon} />,
  rows: [
    {
      label: "Export or import",
      hint: "To use these settings in another browser. Holds your profiles too.",
      help: "Export saves a file you can read and edit: every setting on its own line, with its choices in a note above it. Import reads one back. Settings missing from the file stay as they are, and any that can't be used are listed.",
      words: ["backup", "save", "load", "move", "computer"],
      control: () => <SettingsFileControls />,
    },
  ],
});

export const aboutSection = (): Section => ({
  id: "about",
  group: "Preferences",
  title: "About",
  icon: <Info {...icon} />,
  rows: [
    {
      label: "Shooting Script Liner",
      control: () => (
        <span className="set-about">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={40} height={40} />
          <span>Version {APP_VERSION}</span>
        </span>
      ),
    },
    {
      label: "License",
      hint: "Use it, share it and change it freely, as the MIT license says.",
      control: () => (
        <span>
          Free and open source under the{" "}
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            MIT license
          </a>
          .
        </span>
      ),
    },
    {
      label: "Source code",
      hint: "Report problems, suggest features or read the code.",
      control: () => (
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          github.com/phomenfx/ShootingScriptLiner
        </a>
      ),
    },
    {
      label: "Icons and drawings",
      control: () => (
        <span>
          From{" "}
          <a href="https://lucide.dev" target="_blank" rel="noopener noreferrer">
            Lucide
          </a>{" "}
          (ISC license), including the app icon. Floor plan drawings adapted from{" "}
          <a href="https://pixls.us" target="_blank" rel="noopener noreferrer">
            PIXLS.US
          </a>{" "}
          by Pat David and Lee Lumpkin (
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">
            CC BY-SA 4.0
          </a>
          ), and the lantern from Fluent Emoji by Microsoft (MIT license).
        </span>
      ),
    },
  ],
});
