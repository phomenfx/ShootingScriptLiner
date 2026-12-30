import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import { findFrame, pictureOf } from "../../model/frames";
import type { Project } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import { frameLinks, moveMenu } from "../boardMenus";
import type { ContextMenuItem } from "../ContextMenu";

/** What can be done with storyboard frames, on right-click or a long press. */
export function frameMenu(project: Project, frameIds: string[]): ContextMenuItem[] {
  const frame = findFrame(project, frameIds[0])?.frame;
  if (!frame) return [];
  const only = frameIds.length === 1;
  const isScene = !!findFrame(project, frame.id)!.scene;
  const what = only ? "frame" : `${frameIds.length} frames`;
  const canPaste = useSessionStore.getState().outlineClipboard?.kind === "frames";
  return [
    ...(only
      ? [
          { label: "Draw on this frame", shortcut: "Enter", onSelect: () => commands.openFrame(frame.id) },
          { label: pictureOf(frame.marks) ? "Replace picture…" : "Add picture…", onSelect: () => void commands.pickFramePicture(frame.id) },
          ...(isScene ? [{ label: "Present from here", onSelect: () => commands.present(frame.id) }] : []),
          "separator" as const,
        ]
      : []),
    { label: "Move to", sub: moveMenu(project, frameIds) },
    ...(only && frame.shotId ? frameLinks(project, frame.shotId) : []),
    "separator",
    ...(only
      ? [
          { label: "Add frame before", onSelect: () => commands.newFrameBeside(frame.id, "before") },
          { label: "Add frame after", onSelect: () => commands.newFrameBeside(frame.id, "after") },
        ]
      : []),
    { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
    { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
    { label: "Paste", shortcut: keysFor("paste"), disabled: !canPaste, onSelect: () => commands.paste() },
    { label: `Duplicate ${what}`, shortcut: keysFor("duplicate"), onSelect: () => commands.copyFrames(frameIds) },
    "separator",
    { label: `Delete ${what}`, shortcut: "Del", danger: true, onSelect: () => void commands.removeFrames(frameIds) },
  ];
}
