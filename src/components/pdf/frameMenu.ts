import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import { findFrame, pictureOf } from "../../model/frames";
import { listScenes } from "../../model/shotList";
import type { Project } from "../../model/types";
import { frameLinks } from "../boardMenus";
import type { ContextMenuItem } from "../ContextMenu";

/** What can be done with a storyboard frame, on right-click or a long press. */
export function frameMenu(project: Project, frameId: string): ContextMenuItem[] {
  const found = findFrame(project, frameId);
  if (!found) return [];
  const { scene, frame, frameIndex } = found;
  const shots = listScenes(project).find((listed) => listed.scene === scene)?.shots ?? [];
  const last = scene.frames!.length - 1;
  return [
    { label: "Draw on this frame", shortcut: "Enter", onSelect: () => commands.openFrame(frameId) },
    { label: pictureOf(frame.marks) ? "Replace picture…" : "Add picture…", onSelect: () => void commands.pickFramePicture(frameId) },
    { label: "Present from here", onSelect: () => commands.present(frameId) },
    "separator",
    {
      label: "Shot",
      sub: [
        { label: "Not linked", checked: !frame.shotId, onSelect: () => commands.setFrameShot(frameId, undefined) },
        ...shots.map(({ shot, id }) => ({
          label: [id, shot.type, shot.subject].filter(Boolean).join("  ·  "),
          checked: frame.shotId === shot.id,
          onSelect: () => commands.setFrameShot(frameId, shot.id),
        })),
        "separator" as const,
        { label: "Make a new shot", disabled: !!frame.shotId, onSelect: () => commands.makeShotForFrame(frameId) },
      ],
    },
    ...(frame.shotId ? frameLinks(project, frame.shotId) : []),
    "separator",
    { label: "Add frame before", onSelect: () => commands.newFrameBeside(frameId, "before") },
    { label: "Add frame after", onSelect: () => commands.newFrameBeside(frameId, "after") },
    { label: "Move earlier", disabled: frameIndex === 0, onSelect: () => commands.shiftFrame(frameId, -1) },
    { label: "Move later", disabled: frameIndex === last, onSelect: () => commands.shiftFrame(frameId, 1) },
    { label: "Copy frame", shortcut: keysFor("copy"), onSelect: commands.copy },
    { label: "Duplicate frame", shortcut: keysFor("duplicate"), onSelect: () => commands.copyFrame(frameId) },
    "separator",
    { label: "Delete frame", shortcut: "Del", danger: true, onSelect: () => void commands.removeFrame(frameId) },
  ];
}
