import { useShellMode } from "../../hooks/useShellMode";
import { openRepo } from "../../lib/about";
import { installApp, useCanInstall } from "../../lib/installApp";
import { ChevronDown, FolderOpen, Menu as MenuIcon, Monitor, Moon, Save, Settings, Sun, Upload } from "lucide-react";
import { useStore } from "zustand";
import * as commands from "../../commands";
import { sheetView } from "../../model/sheets";
import { useSheetRef } from "../../stores/drawing";
import { dayTitle } from "../../model/schedule";
import { hasSheets } from "../../model/sheetPdf";
import { fieldOn } from "../../model/shotFields";
import { STAGE_TABS } from "../pdf/Stage";
import { useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { hasOutliner, isOnSet, onSchedule, useSessionStore, type StageTab } from "../../stores/sessionStore";
import { UI_SCALES, type ColorTheme } from "../../types/appPreferences";
import { Menu, type MenuEntry } from "./Menu";
import { ProjectName } from "./ProjectName";
import { arrangeLists } from "../arrangeMenu";
import { keysFor, withKey } from "../../hooks/useShortcutKeys";

const ICON = { size: 15, strokeWidth: 1.75 } as const;
const SEPARATOR: MenuEntry = { kind: "separator" };

const THEMES: { value: ColorTheme; label: string; Icon: typeof Moon }[] = [
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
];

export function TopBar() {
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0);
  const hasSelection = useSessionStore((s) => s.selection !== null);
  const outliner = useSessionStore(hasOutliner);
  const hasClipboard = useSessionStore((s) => !!s.clipboard?.length || !!s.outlineClipboard);
  const hasCopyable = useSessionStore((s) => !!s.selection?.ids.length);
  const markCount = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.length : 0));
  const sheet = useSheetRef();
  const hasGuides = useProjectStore((s) => !!sheetView(s.project, sheet).guides?.length);
  const onScript = sheet === null;
  const stageTab = useSessionStore((s) => (onScript && s.tab !== "onset" ? "script" : s.tab));
  const onSet = useSessionStore(isOnSet);
  const { mode } = useShellMode();
  const scheduleShown = useSessionStore(onSchedule);
  const setupsOn = useProjectStore((s) => fieldOn(s.project, "setup"));
  const hasFrames = useProjectStore((s) => s.project.scenes.some((scene) => !!scene.frames?.length));
  const openSettings = useSessionStore((s) => s.setSettingsOpen);
  const prefs = usePrefsStore();
  const firstPageAlone = useProjectStore((s) => s.project.settings.drawing.firstPageAlone);

  const hasScript = useProjectStore((s) => !!s.project.script);
  const coverageOn = useSessionStore((s) => s.coverage.on);
  const checkOpen = useSessionStore((s) => s.projectCheckOpen);
  const hasPictures = useProjectStore((s) => s.project.assets.length > 0);
  const hasBoards = useProjectStore((s) => hasSheets(s.project, "storyboard"));
  const hasSetups = useProjectStore((s) => hasSheets(s.project, "setups"));
  const takes = useProjectStore((s) => s.project.takes);
  const days = useProjectStore((s) => s.project.days);
  const reportDays = (days ?? []).filter((day) => day.items.length > 0 || takes?.some((take) => take.dayId === day.id));
  const dayless = !!takes?.some((take) => !take.dayId);
  const sheetExports: MenuEntry[] = [
    { label: "Storyboard PDF…", disabled: !hasBoards, onSelect: () => commands.requestExportSheets("storyboard") },
    { label: "Setup sheets PDF…", disabled: !hasSetups, onSelect: () => commands.requestExportSheets("setups") },
    { label: "Setup table PDF…", disabled: !hasSetups, onSelect: () => commands.requestExportSheets("setupTable") },
    { label: "Setup table CSV", disabled: !hasSetups, onSelect: commands.exportSetupsCsv },
    { label: "Gear list PDF…", onSelect: () => commands.requestExportSheets("gear") },
    SEPARATOR,
    { label: "Takes CSV", disabled: !takes?.length, onSelect: commands.exportTakesCsv },
    {
      kind: "sub",
      label: "Day report PDF",
      disabled: reportDays.length === 0 && !dayless,
      entries: [
        ...reportDays.map((day): MenuEntry => ({ label: dayTitle(useProjectStore.getState().project, day), onSelect: () => void commands.exportDayReport(day.id) })),
        ...(dayless ? [{ label: "Not on a day", onSelect: () => void commands.exportDayReport(undefined) }] : []),
      ],
    },
  ];
  const exportEntries: MenuEntry[] = [
    { label: "Lined PDF…", shortcut: keysFor("exportPdf"), onSelect: commands.requestExportLinedPdf },
    { label: "Shot list PDF…", onSelect: commands.requestExportShotListPdf },
    { label: "Shot list CSV", onSelect: () => void commands.exportShotListCsv() },
    { label: "Lined PDF and shot list CSV", onSelect: () => void commands.exportBoth() },
    SEPARATOR,
    ...sheetExports,
  ];

  const canInstall = useCanInstall();
  const fileEntries: MenuEntry[] = [
    { label: "New project", onSelect: () => void commands.requestNewProject() },
    { label: "Open…", shortcut: keysFor("open"), onSelect: () => void commands.requestOpenProject() },
    { label: "Save", shortcut: keysFor("save"), onSelect: () => void commands.saveZip() },
    SEPARATOR,
    { label: "Import script PDF…", onSelect: () => void commands.requestImportPdf() },
    { label: "Update script PDF…", disabled: !hasScript, onSelect: () => void commands.requestUpdateScript() },
    { label: "Detect scenes from script", onSelect: () => void commands.detectScenes() },
    { label: "Import shot list…", onSelect: () => useSessionStore.getState().setImportOpen(true) },
    { label: "Shrink large pictures…", disabled: !hasPictures, hint: hasPictures ? undefined : "This project has no pictures", onSelect: () => void commands.shrinkPictures() },
    SEPARATOR,
    { kind: "sub", label: "Export", entries: exportEntries },
    SEPARATOR,
    { label: "Project settings…", shortcut: keysFor("settings"), onSelect: () => openSettings(true) },
    { label: "Keyboard shortcuts", shortcut: keysFor("shortcuts"), onSelect: () => openSettings(true, "shortcuts") },
    SEPARATOR,
    { label: "About Shooting Script Liner…", onSelect: () => openSettings(true, "about") },
    { label: "View source on GitHub", hint: "Free and open source under the MIT license", onSelect: openRepo },
    ...(canInstall ? [SEPARATOR, { label: "Install app…", hint: "Add it to your desktop or home screen; it then opens in its own window and works offline.", onSelect: () => void installApp() }] : []),
  ];

  const findEntry: MenuEntry = { label: "Find on script…", shortcut: keysFor("find"), onSelect: commands.openFind };
  const editEntries: MenuEntry[] = [
    { label: "Undo", shortcut: keysFor("undo"), disabled: !canUndo, onSelect: commands.undo },
    { label: "Redo", shortcut: keysFor("redo"), disabled: !canRedo, onSelect: commands.redo },
    SEPARATOR,
    { label: "Cut", shortcut: keysFor("cut"), disabled: !hasCopyable, onSelect: commands.cut },
    { label: "Copy", shortcut: keysFor("copy"), disabled: !hasCopyable, onSelect: commands.copy },
    { label: "Paste", shortcut: keysFor("paste"), disabled: !hasClipboard, onSelect: () => commands.paste() },
    { label: "Paste in place", shortcut: keysFor("pasteInPlace"), disabled: !hasClipboard, onSelect: commands.pasteInPlace },
    { label: "Duplicate", shortcut: keysFor("duplicate"), disabled: !hasCopyable, onSelect: commands.duplicateSelection },
    { label: "Delete", shortcut: "Del", disabled: !hasCopyable, onSelect: commands.deleteSelection },
    SEPARATOR,
    ...arrangeLists(markCount).map(({ label, items }): MenuEntry => ({ kind: "sub", label, disabled: markCount === 0, entries: items })),
    SEPARATOR,
    { label: "Select all on page", shortcut: keysFor("selectAll"), disabled: onScript && !hasScript, onSelect: commands.selectAllOnPage },
    { label: "Deselect", shortcut: "Esc", disabled: !hasSelection, onSelect: commands.deselect },
    SEPARATOR,
    findEntry,
    { label: "Search everything…", shortcut: keysFor("search"), hint: "Scenes, shots, setups, storyboards and notes", onSelect: commands.openSearch },
  ];

  // The schedule is on the Table tab, and has a row of its own.
  const tabEntry = (id: StageTab, label: string): MenuEntry =>
    id === "table"
      ? { kind: "radio", label, checked: stageTab === id && !scheduleShown, shortcut: keysFor("scenesView"), onSelect: commands.openTable }
      : { kind: "radio", label, checked: stageTab === id, onSelect: () => commands.showTab(id) };
  const viewEntries: MenuEntry[] = [
    ...STAGE_TABS.filter((t) => t.id !== "setups" || setupsOn).flatMap((t) => [
      tabEntry(t.id, t.label),
      ...(t.id === "table" ? [{ kind: "radio", label: "Schedule", checked: scheduleShown, onSelect: commands.openSchedule } as const] : []),
    ]),
    { label: "Present storyboard", hint: "Shows the frames full screen, one at a time", disabled: !hasFrames, onSelect: () => commands.present() },
    SEPARATOR,
    {
      kind: "sub",
      label: "Page layout",
      entries: [
        { kind: "radio", label: "Single page", checked: prefs.viewerLayoutMode === "single", onSelect: () => commands.setViewMode("single") },
        { kind: "radio", label: "Continuous scroll", checked: prefs.viewerLayoutMode === "scroll", onSelect: () => commands.setViewMode("scroll") },
        { kind: "radio", label: "Book spread", checked: prefs.viewerLayoutMode === "spread", onSelect: () => commands.setViewMode("spread") },
        {
          kind: "check",
          label: "First page alone",
          checked: firstPageAlone,
          disabled: prefs.viewerLayoutMode !== "spread",
          onChange: commands.setFirstPageAlone,
        },
      ],
    },
    { label: "Zoom in", shortcut: keysFor("zoomIn"), onSelect: commands.zoomIn },
    { label: "Zoom out", shortcut: keysFor("zoomOut"), onSelect: commands.zoomOut },
    { label: "Fit page", shortcut: keysFor("zoomFit"), onSelect: commands.zoomToFit },
    {
      kind: "sub",
      label: "Guides",
      entries: [
        { kind: "check", label: "Alignment guides", checked: prefs.alignmentGuides, shortcut: keysFor("guides"), onChange: prefs.setAlignmentGuides },
        { kind: "check", label: "Rulers and guide lines", checked: prefs.rulers, shortcut: keysFor("rulers"), onChange: prefs.setRulers },
        { label: "Clear guide lines", disabled: !hasGuides, onSelect: commands.clearGuides },
      ],
    },
    SEPARATOR,
    {
      kind: "check",
      label: onSet ? "Takes panel" : "Properties panel",
      checked: !prefs.panels.collapsed.properties,
      onChange: (shown) => prefs.setPanelCollapsed("properties", !shown),
    },
    {
      kind: "check",
      label: onSet ? "Shots panel" : "Outliner",
      checked: !prefs.panels.collapsed.scenes && (outliner || onSet),
      disabled: !outliner && !onSet,
      onChange: (shown) => prefs.setPanelCollapsed("scenes", !shown),
    },
    {
      kind: "check",
      label: "Action bar",
      checked: prefs.showActionBar,
      onChange: prefs.setShowActionBar,
    },
    { kind: "check", label: "Swap side panels", checked: prefs.panels.swapSides, onChange: prefs.setSwapSides },
    { kind: "check", label: "Page on top", checked: prefs.panels.pageOnTop, disabled: mode !== "upright", onChange: prefs.setPageOnTop },
    SEPARATOR,
    {
      kind: "check",
      label: "Coverage check",
      shortcut: keysFor("coverage"),
      hint: "Marks text in scenes that no line covers. It never prints.",
      checked: coverageOn,
      disabled: !hasScript,
      onChange: commands.setCoverageCheck,
    },
    {
      kind: "check",
      label: "Project check",
      shortcut: keysFor("projectCheck"),
      hint: "Lists what is still open, such as shots with no line or no setup",
      checked: checkOpen,
      onChange: commands.setProjectCheck,
    },
    SEPARATOR,
    {
      kind: "sub",
      label: "Appearance",
      entries: [
        ...THEMES.map(({ value, label }): MenuEntry => ({ kind: "radio", label, checked: prefs.colorTheme === value, onSelect: () => prefs.setColorTheme(value) })),
        SEPARATOR,
        {
          kind: "sub",
          label: "UI scale",
          entries: UI_SCALES.map(
            (scale): MenuEntry => ({
              kind: "radio",
              label: `${scale}%`,
              checked: prefs.uiScale === scale,
              onSelect: () => prefs.setUiScale(scale),
            })
          ),
        },
        {
          kind: "check",
          label: "Outliner color highlights",
          hint: "Tints scenes and setups with their color in the Outliner, the schedule and On set",
          checked: prefs.rowColors,
          onChange: prefs.setRowColors,
        },
      ],
    },
  ];

  // In a narrow window the buttons on the right fold into this one menu.
  const moreEntries: MenuEntry[] = [
    { label: "Open…", shortcut: keysFor("open"), onSelect: () => void commands.requestOpenProject() },
    { label: "Save", shortcut: keysFor("save"), onSelect: () => void commands.saveZip() },
    SEPARATOR,
    ...exportEntries.map((entry): MenuEntry => ("label" in entry ? { ...entry, label: `Export: ${entry.label}` } : entry)),
    SEPARATOR,
    { label: "Settings…", shortcut: keysFor("settings"), onSelect: () => openSettings(true) },
    { label: "Keyboard shortcuts", shortcut: keysFor("shortcuts"), onSelect: () => openSettings(true, "shortcuts") },
    SEPARATOR,
    { label: "About Shooting Script Liner…", onSelect: () => openSettings(true, "about") },
    { label: "View source on GitHub", hint: "Free and open source under the MIT license", onSelect: openRepo },
    ...(canInstall ? [SEPARATOR, { label: "Install app…", hint: "Add it to your desktop or home screen; it then opens in its own window and works offline.", onSelect: () => void installApp() }] : []),
  ];

  return (
    <header className="topbar">
      <img className="topbar-logo" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={22} height={22} />
      <span className="topbar-brand">Shooting Script Liner</span>
      <nav className="topbar-menus" aria-label="Main menu">
        <Menu trigger="File" entries={fileEntries} />
        <Menu trigger="Edit" entries={editEntries} />
        <Menu trigger="View" entries={viewEntries} />
      </nav>

      <ProjectName />

      <div className="topbar-right">
        <div className="topbar-wide">
          <button type="button" className="topbar-btn" onClick={() => void commands.requestOpenProject()}>
            <FolderOpen {...ICON} />
            Open
          </button>
          <button type="button" className="topbar-btn" title={withKey("Save", "save")} onClick={() => void commands.saveZip()}>
            <Save {...ICON} />
            Save
          </button>
          <Menu
            triggerClassName="topbar-btn"
            align="end"
            trigger={
              <>
                <Upload {...ICON} />
                Export
                <ChevronDown size={13} strokeWidth={1.75} />
              </>
            }
            entries={exportEntries}
          />
          <div className="topbar-theme" role="radiogroup" aria-label="Theme">
            {THEMES.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={prefs.colorTheme === value}
                aria-label={`${label} theme`}
                title={`${label} theme`}
                className={prefs.colorTheme === value ? "on" : undefined}
                onClick={() => prefs.setColorTheme(value)}
              >
                <Icon size={14} strokeWidth={1.75} />
              </button>
            ))}
          </div>
          <button type="button" className="topbar-btn" title={withKey("Settings", "settings")} onClick={() => openSettings(true)}>
            <Settings {...ICON} />
            Settings
          </button>
        </div>
        <div className="topbar-narrow">
          <Menu
            triggerClassName="topbar-btn"
            triggerLabel="More"
            align="end"
            trigger={<MenuIcon {...ICON} />}
            entries={moreEntries}
          />
        </div>
      </div>
    </header>
  );
}
