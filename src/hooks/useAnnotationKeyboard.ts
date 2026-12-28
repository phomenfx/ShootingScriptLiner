import { useEffect } from "react";
import { toolForKey } from "../lib/toolKeybinds";
import { currentSheet } from "../stores/drawing";
import { usePrefsStore } from "../stores/prefsStore";
import { useSessionStore } from "../stores/sessionStore";

export function useAnnotationKeyboard(_pageNum: number) {
  const toolKeybinds = usePrefsStore((s) => s.toolKeybinds);
  const setActiveTool = useSessionStore((s) => s.setActiveTool);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable
      ) {
        return;
      }

      if (["schedule", "onset"].includes(useSessionStore.getState().tab)) return; // nothing to draw on
      const tool = toolForKey(e.key, toolKeybinds);
      // The script has no eraser.
      if (tool === "eraser" && !currentSheet()) return;
      if (tool && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) setActiveTool(tool);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    toolKeybinds,
    setActiveTool,
  ]);
}
