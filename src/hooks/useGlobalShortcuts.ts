import { useEffect } from "react";
import * as commands from "../commands";
import { isProjectUnsaved, useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import { usePrefsStore } from "../stores/prefsStore";
import { COMMAND_BY_ID, comboFromEvent, commandForCombo, currentBindings, hasCtrl, type CommandId } from "../lib/shortcuts";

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
  exportPdf: () => commands.requestExportLinedPdf(),
  settings: () => useSessionStore.getState().setSettingsOpen(true),
  shortcuts: () => useSessionStore.getState().setSettingsOpen(true, "shortcuts"),
  find: () => commands.openFind(),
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
  scenesView: () => commands.toggleScenesView(),
  zoomIn: () => commands.zoomIn(),
  zoomOut: () => commands.zoomOut(),
  zoomFit: () => commands.zoomToFit(),
  snap: () => commands.toggleSnap(),
};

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
        // In a text field only Ctrl keys of commands meant for that act; the rest are typing.
        if (typing && !(command.typing && ctrl)) return;
        // Keys without Ctrl or Alt wait while a dialog or menu is open.
        const plain = !ctrl && !e.altKey;
        if (plain && document.querySelector('[role="dialog"], [role="menu"]')) return;
        // Paste with nothing copied inside the app: let the browser paste, so a copied picture arrives.
        if (id === "paste" && !commands.hasAppClipboard()) return;
        e.preventDefault();
        ACTIONS[id as CommandId]();
        return;
      }

      // Keys that stay fixed.
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "delete" || key === "backspace") {
        if (commands.hasDeletableSelection()) {
          e.preventDefault();
          commands.deleteSelection();
        }
      } else if (key === "escape" && !document.querySelector('[role="dialog"], [role="menu"]')) {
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
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);
}
