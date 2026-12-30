import { useEffect } from "react";
import * as commands from "../commands";
import { isProjectUnsaved, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import { usePrefsStore } from "../stores/prefsStore";
import { fieldOn } from "../model/shotFields";
import { isMac, COMMAND_BY_ID, comboFromEvent, commandForCombo, currentBindings, hasCtrl, type CommandId } from "../lib/shortcuts";

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  return (
    el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
  );
}

/** What each command does. Its keys live in lib/shortcuts and can be changed in Settings. */
const ACTIONS: Record<CommandId, () => void> = {
  save: () => void commands.saveZip(),
  open: () => void commands.requestOpenProject(),
  exportPdf: () => commands.requestExport("lined"),
  settings: () => useSessionStore.getState().setSettingsOpen(true),
  shortcuts: () => useSessionStore.getState().setSettingsOpen(true, "shortcuts"),
  find: () => commands.openFind(),
  search: () => commands.openSearch(),
  undo: () => commands.undo(),
  redo: () => commands.redo(),
  cut: () => commands.cut(),
  copy: () => commands.copy(),
  paste: () => commands.paste(),
  pasteInPlace: () => commands.pasteInPlace(),
  duplicate: () => commands.duplicateSelection(),
  lock: () => commands.toggleLockSelection(),
  hideShot: () => commands.hideSelectedShot(),
  hideScene: () => commands.hideSelectedScene(),
  showAll: () => commands.showAllHidden(),
  scenesView: () => commands.toggleTableView(),
  zoomIn: () => commands.zoomIn(),
  zoomOut: () => commands.zoomOut(),
  zoomFit: () => commands.zoomToFit(),
  snap: () => commands.toggleSnap(),
  selectAll: () => commands.selectAllOnPage(),
  bringToFront: () => commands.restackSelection("front"),
  sendToBack: () => commands.restackSelection("back"),
  guides: () => usePrefsStore.getState().setAlignmentGuides(!usePrefsStore.getState().alignmentGuides),
  rulers: () => usePrefsStore.getState().setRulers(!usePrefsStore.getState().rulers),
  tabScript: () => commands.showTab("script"),
  tabSetups: () => fieldOn(useProjectStore.getState().project, "setup") && commands.showTab("setups"),
  tabStoryboards: () => commands.showTab("storyboards"),
  tabTable: () => commands.openTable(),
  tabSchedule: () => commands.openSchedule(),
  tabOnSet: () => commands.showTab("onset"),
  newTake: () => commands.newTake(),
  rateBest: () => commands.rateTake("best"),
  rateGood: () => commands.rateTake("good"),
  rateOkay: () => commands.rateTake("okay"),
  rateBad: () => commands.rateTake("bad"),
  takeTimer: () => commands.timeTake(),
  filmedNext: () => commands.filmedAndNext(),
  coverage: () => void commands.setCoverageCheck(!useSessionStore.getState().coverage.on),
  projectCheck: () => commands.setProjectCheck(!useSessionStore.getState().projectCheckOpen),
};

const buttonAt = (target: EventTarget | null) => (target instanceof Element ? target.closest("button, [role='button']") : null);
/** The button last pressed with the mouse. It keeps the keyboard, but Space isn't meant for it. */
let pressed: Element | null = null;

/** Whether a key of the On set tab is meant for something else: another tab, a table's cell, or a button reached with Tab. Holding it down counts once. */
function busyElsewhere(e: KeyboardEvent): boolean {
  if (useSessionStore.getState().tab !== "onset" || e.defaultPrevented || e.repeat) return true;
  const button = buttonAt(e.target);
  return e.key === " " && !!button && button !== pressed;
}

/** Arrow keys move the selected marks, unless something else on screen wants them. */
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function nudges(e: KeyboardEvent): boolean {
  const by = ARROWS[e.key];
  if (!by || e.defaultPrevented) return false;
  if ((e.target as Element | null)?.closest?.('[role="grid"], [role="separator"], [role="slider"], [role="radiogroup"], [role="tablist"]')) return false;
  if (document.querySelector('[role="dialog"], [role="menu"]')) return false;
  const step = e.shiftKey ? 10 : 1;
  return commands.nudgeSelection(by[0] * step, by[1] * step);
}

/** App-wide shortcuts, and the warning when leaving with unsaved work. */
export function useGlobalShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typing = isTyping(e.target);
      const combo = comboFromEvent(e);
      const prefs = usePrefsStore.getState();
      const id = combo ? commandForCombo(currentBindings(prefs.toolKeybinds, prefs.shortcuts), combo) : null;

      if (id && !id.startsWith("tool.")) {
        const command = COMMAND_BY_ID[id as CommandId];
        const ctrl = hasCtrl(combo!);
        // On a Mac, Option and a number type a character.
        const toTab = command.group === "Tabs" && e.altKey && !isMac();
        // In a text field only the keys to other tabs and Ctrl keys of commands meant for that act; the rest are typing.
        if (typing && !(command.typing && ctrl) && !toTab) return;
        if (command.group === "On set" && busyElsewhere(e)) return;
        // Keys without Ctrl wait while a dialog or menu is open.
        if (!ctrl && document.querySelector('[role="dialog"], [role="menu"]')) return;
        if (id === "selectAll" && document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
        // Paste with nothing copied inside the app: let the browser paste, so a copied picture arrives.
        if (id === "paste" && !commands.hasAppClipboard()) return;
        e.preventDefault();
        // The box keeps what was typed before it goes.
        if (typing && toTab) (e.target as HTMLElement).blur();
        ACTIONS[id as CommandId]();
        return;
      }

      // Keys that stay fixed.
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (nudges(e)) {
        e.preventDefault();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "delete" || key === "backspace") {
        if (commands.hasDeletableSelection()) {
          e.preventDefault();
          commands.deleteSelection();
        }
      } else if (key === "escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"], [role="menu"]')) {
        // One press, one step: a menu that this press closed has already used it.
        commands.deselect();
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isProjectUnsaved(useProjectStore.getState())) e.preventDefault();
    };

    // A picture pasted from another app goes on the current page.
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type === "image/png" || f.type === "image/jpeg");
      if (!file) return;
      e.preventDefault();
      void commands.addImage(file);
    };
    // A drop-down keeps the keyboard after a choice is clicked, so tool keys would do nothing. By keyboard it stays, to step on.
    let clicked = false;
    const onPress = (e: Event) => {
      clicked = e.type === "pointerdown" && e.target instanceof HTMLSelectElement;
      if (e.type === "pointerdown") pressed = buttonAt(e.target);
      else if ((e as KeyboardEvent).key === "Tab") pressed = null;
    };
    const onChoice = (e: Event) => {
      if (clicked && e.target instanceof HTMLSelectElement && !e.target.closest('[role="dialog"]')) e.target.blur();
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onPress, true);
    window.addEventListener("change", onChoice);
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onPress, true);
      window.removeEventListener("change", onChoice);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);
}
