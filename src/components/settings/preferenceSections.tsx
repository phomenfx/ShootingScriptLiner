/** Settings saved in this browser. */
import { RULER_UNITS, type RulerUnit } from "../../lib/ruler";
import { APP_VERSION, LICENSE_URL, REPO_URL } from "../../lib/about";
import { type LengthUnit } from "../../lib/units";
import {
  FileCog,
  Gauge,
  History,
  Info,
  Keyboard,
  MousePointer2,
  Palette,
} from "lucide-react";
import {
  MAX_LINE_HIT_TOLERANCE_PX,
  MAX_MAX_MOUNTED_PDF_PAGES,
  MIN_LINE_HIT_TOLERANCE_PX,
  MIN_MAX_MOUNTED_PDF_PAGES,
  UI_SCALES,
  type ColorTheme,
  type UiScale,
} from "../../types/appPreferences";
import { ShortcutSettings } from "../ShortcutSettings";
import { SettingsFileControls } from "./SettingsFileControls";
import { FIXED_SHORTCUTS, GESTURES } from "./texts";
import { Segmented, NumberField, type Section } from "./fields";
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
      control: (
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
      label: "Units for sizes",
      hint: "Thickness, outlines, offsets and shape and image sizes. Font sizes stay in points.",
      control: (
        <select value={prefs.lengthUnit} onChange={(e) => prefs.setLengthUnit(e.target.value as LengthUnit)}>
          <option value="pt">Points (pt)</option>
          <option value="in">Inches (in)</option>
          <option value="mm">Millimeters (mm)</option>
        </select>
      ),
    },
    {
      label: "UI scale",
      hint: "Size of menus, panels and forms. The script page has its own zoom.",
      control: (
        <Segmented<UiScale>
          value={prefs.uiScale}
          options={UI_SCALES.map((scale) => ({ value: scale, label: `${scale}%` }))}
          onChange={prefs.setUiScale}
        />
      ),
    },
    {
      label: "Side panel order",
      control: (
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
      hint: "Whether the page is under or over the side panels when the window is taller than wide.",
      control: (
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
      hint: "Tints scenes and setups with their color in the Outliner, the schedule and On set.",
      control: <input type="checkbox" checked={prefs.rowColors} onChange={(e) => prefs.setRowColors(e.target.checked)} />,
    },
    {
      label: "Floating action bar",
      hint: "Color, copy, paste, link, duplicate, split, lock and delete beside the selected mark.",
      control: (
        <input
          type="checkbox"
          checked={prefs.showActionBar}
          onChange={(e) => prefs.setShowActionBar(e.target.checked)}
        />
      ),
    },
    {
      label: "Tool hints",
      hint: "A line under the script on what the tool in use can do.",
      control: <input type="checkbox" checked={prefs.toolHints} onChange={(e) => prefs.setToolHints(e.target.checked)} />,
    },
    {
      label: "Alignment guides",
      hint: "While you drag a mark, lines show where it meets other marks or the middle of the page, and it is gently pulled into place.",
      control: <input type="checkbox" checked={prefs.alignmentGuides} onChange={(e) => prefs.setAlignmentGuides(e.target.checked)} />,
    },
    {
      label: "Rulers and guide lines",
      hint: "Rulers beside the script. Drag out of one to add a guide line, which marks line up with. Guide lines are saved with the project and never printed.",
      control: <input type="checkbox" checked={prefs.rulers} onChange={(e) => prefs.setRulers(e.target.checked)} />,
    },
    {
      label: "Ruler unit",
      hint: "Measures the real size of the paper. You can also click the unit where the rulers meet.",
      control: (
        <select value={prefs.rulerUnit} onChange={(e) => prefs.setRulerUnit(e.target.value as RulerUnit)}>
          {RULER_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      label: "Action bar swatches",
      hint: "Where the preset colors open when you click the bar's color. Below suits systems (such as macOS) whose color picker opens above.",
      control: (
        <select value={prefs.actionBarSwatches} onChange={(e) => prefs.setActionBarSwatches(e.target.value as "above" | "below")}>
          <option value="above">Above the bar</option>
          <option value="below">Below the bar</option>
        </select>
      ),
    },
    {
      label: "Panel sizes",
      control: (
        <button type="button" className="dialog-btn" onClick={prefs.resetPanelWidths}>
          Reset panel sizes
        </button>
      ),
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
      hint: "Keeps unsaved work in this browser and offers it back on the next start. Saving to a file is still how you keep a project.",
      control: (
        <span className="set-inline">
          <label className="set-check">
            <input type="checkbox" checked={prefs.autosave} onChange={(e) => prefs.setAutosave(e.target.checked)} />
            Keep unsaved work in this browser
          </label>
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
      hint: "Earlier copies of your work, about every 5 minutes, kept in this browser even after you save. Open one if you need to go back.",
      control: (
        <span className="set-inline">
          <select aria-label="Restore points to keep" value={prefs.restorePoints} onChange={(e) => prefs.setRestorePoints(Number(e.target.value))}>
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

export const interactionSection = ({ prefs }: SettingsParts): Section => ({
  id: "interaction",
  group: "Preferences",
  title: "Interaction",
  icon: <MousePointer2 {...icon} />,
  rows: [
    {
      label: "Fingers on the script",
      hint: "With a touch screen. Auto: fingers draw until you use a pen, then they scroll and the pen draws. Two fingers always pinch to zoom and scroll; holding a finger still opens the right-click menu.",
      control: (
        <select value={prefs.touchFingers} onChange={(e) => prefs.setTouchFingers(e.target.value as "auto" | "draw" | "pan")}>
          <option value="auto">Auto (scroll once a pen is used)</option>
          <option value="draw">Draw and select</option>
          <option value="pan">Scroll (tap to select)</option>
        </select>
      ),
    },
    {
      label: "Click distance",
      hint: "How close a click has to be to a line, shape or pen stroke to select it.",
      control: (
        <NumberField value={prefs.lineHitTolerancePx} min={MIN_LINE_HIT_TOLERANCE_PX} max={MAX_LINE_HIT_TOLERANCE_PX} unit="px" onChange={prefs.setLineHitTolerancePx} />
      ),
    },
    {
      label: "Delete asks first",
      hint: "Ask before deleting scenes, shots and a shot's lines. Undo brings them back either way.",
      control: <input type="checkbox" checked={prefs.confirmDeletes} onChange={(e) => prefs.setConfirmDeletes(e.target.checked)} />,
    },
  ],
});

export const performanceSection = ({ prefs }: SettingsParts): Section => ({
  id: "performance",
  group: "Preferences",
  title: "Performance",
  icon: <Gauge {...icon} />,
  rows: [
    {
      label: "Pages kept loaded",
      hint: "In Continuous scroll. More pages scroll more smoothly but use more memory.",
      control: (
        <NumberField value={prefs.maxMountedPdfPages} min={MIN_MAX_MOUNTED_PDF_PAGES} max={MAX_MAX_MOUNTED_PDF_PAGES} onChange={prefs.setMaxMountedPdfPages} />
      ),
    },
  ],
});

export const shortcutsSection = (): Section => ({
  id: "shortcuts",
  group: "Preferences",
  title: "Shortcuts",
  icon: <Keyboard {...icon} />,
  rows: [
    { label: "Keys", stacked: true, control: <ShortcutSettings /> },
    {
      label: "Mouse and drawing",
      stacked: true,
      control: (
        <dl className="set-shortcuts">
          {GESTURES.map(([name, keys]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
      ),
    },
    {
      label: "Fixed shortcuts",
      stacked: true,
      control: (
        <dl className="set-shortcuts">
          {FIXED_SHORTCUTS.map(([name, keys]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
      ),
    },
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
      hint: "Export saves this browser's settings as a file you can read and edit: every setting on its own line, with its choices in a note above it. Import reads one back; settings missing from the file stay as they are, and any that can't be used are listed. Project settings stay in the project file.",
      stacked: true,
      control: <SettingsFileControls />,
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
      control: (
        <span className="set-about">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={40} height={40} />
          <span>Version {APP_VERSION}</span>
        </span>
      ),
    },
    {
      label: "License",
      hint: "Use it, share it and change it freely, as the MIT license says.",
      control: (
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
      control: (
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          github.com/phomenfx/ShootingScriptLiner
        </a>
      ),
    },
    {
      label: "Icons and drawings",
      control: (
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
