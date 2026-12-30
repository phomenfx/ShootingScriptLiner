/* Menu rows that lead between the script, setups and storyboard frames. */
import * as commands from "../commands";
import { findShot } from "../model/edits";
import { findFrame, frameLabel, framesOf, UNORGANIZED } from "../model/frames";
import { setupOf, shotsOf } from "../model/setups";
import { fieldOn } from "../model/shotFields";
import { listScenes } from "../model/shotList";
import type { Project, Scene } from "../model/types";
import { framesOfSetup, type PageBox } from "../commands/frames";
import type { ContextMenuItem } from "./ContextMenu";

/** Frames of a shot, by name, and one more of it. */
function frameItems(project: Project, shotId: string): ContextMenuItem[] {
  const frames = framesOf(project, shotId);
  if (frames.length === 0) return [{ label: "Add a storyboard frame", onSelect: () => commands.newFrameForShot(shotId) }];
  return [
    ...(frames.length === 1
      ? [{ label: "Show in storyboard", onSelect: () => commands.showFrame(frames[0]!.id) }]
      : [{ label: "Show in storyboard", sub: frames.map(({ id }) => ({ label: `Frame ${frameLabel(project, id)}`, onSelect: () => commands.showFrame(id) })) }]),
    { label: "Add another frame", onSelect: () => commands.newFrameForShot(shotId) },
  ];
}

const setupItem = (project: Project, shotId: string): ContextMenuItem[] => {
  const found = findShot(project, shotId);
  const setup = found && fieldOn(project, "setup") ? setupOf(found.scene, found.shot) : undefined;
  return setup ? [{ label: `Show setup ${setup.name}`, onSelect: () => commands.showSetup(setup.id) }] : [];
};

/** From a shot to its setup and frames. */
export const boardLinks = (project: Project, shotId: string): ContextMenuItem[] => [...setupItem(project, shotId), ...frameItems(project, shotId)];

/** From a setup to where its shots are lined, and their frames. */
export function setupLinks(project: Project, scene: Scene, setupId: string): ContextMenuItem[] {
  const lined = shotsOf(scene, setupId).find((shot) => project.marks.some((mark) => mark.kind !== "image" && mark.shotId === shot.id));
  const frames = framesOfSetup(project, scene, setupId);
  return [
    { label: "Show on script", disabled: !lined, onSelect: () => void (lined && commands.jumpToShot(lined.id)) },
    frames.length > 1
      ? { label: "Show in storyboard", sub: frames.map(({ id }) => ({ label: `Frame ${frameLabel(project, id)}`, onSelect: () => commands.showFrame(id) })) }
      : { label: "Show in storyboard", disabled: frames.length === 0, onSelect: () => frames[0] && commands.showFrame(frames[0].id) },
  ];
}

/** From a shot's frame to the script and its setup. */
export const frameLinks = (project: Project, shotId: string): ContextMenuItem[] => {
  const onScript = project.marks.some((mark) => mark.kind !== "image" && mark.shotId === shotId);
  return [
    { label: "Show on script", disabled: !onScript, onSelect: () => void commands.jumpToShot(shotId) },
    ...setupItem(project, shotId),
    { label: "Select its shot", onSelect: () => commands.selectShot(shotId) },
  ];
};

/** Every scene, with its shots to the side, and the scene without one. */
const shotChoices = (project: Project, pick: (to: { shotId: string } | { home: string }) => void, more?: (scene: Scene) => ContextMenuItem[], current?: string): ContextMenuItem[] =>
  listScenes(project).map(({ scene, number, shots }) => ({
    label: ["Scene", number, scene.heading.location].filter(Boolean).join(" "),
    sub: [
      ...shots.map(({ shot, id }) => ({
        label: [id, shot.type, shot.subject].filter(Boolean).join("  ·  "),
        ...(shot.id === current ? { checked: true } : {}),
        onSelect: () => pick({ shotId: shot.id }),
      })),
      ...(shots.length > 0 ? ["separator" as const] : []),
      ...(more?.(scene) ?? []),
      { label: "Not linked to a shot", onSelect: () => pick({ home: scene.id }) },
    ],
  }));

/** Which shot the box drawn on a storyboard page is of. */
export function cropMenu(project: Project, box: PageBox): ContextMenuItem[] {
  if (project.scenes.length === 0) return [{ heading: "Add a scene first, then box its frames." }];
  return [{ heading: "Which shot is this?" }, ...shotChoices(project, (to) => void commands.frameFromPage(box, to))];
}

/** Everywhere frames can go: along their scene, to Unorganized, or to a scene and a shot of it. */
export function moveMenu(project: Project, frameIds: string[]): ContextMenuItem[] {
  const found = findFrame(project, frameIds[0]);
  if (!found) return [];
  const { home, frames, frameIndex, frame } = found;
  const only = frameIds.length === 1;
  const linked = frameIds.some((id) => findFrame(project, id)?.frame.shotId);
  return [
    ...(only
      ? [
          { label: "Earlier", disabled: frameIndex === 0, onSelect: () => commands.shiftFrame(frame.id, -1) },
          { label: "Later", disabled: frameIndex === frames.length - 1, onSelect: () => commands.shiftFrame(frame.id, 1) },
          "separator" as const,
        ]
      : []),
    { label: "Unorganized", disabled: frameIds.every((id) => findFrame(project, id)?.home === UNORGANIZED), onSelect: () => commands.moveFramesTo(frameIds, { home: UNORGANIZED }, true) },
    ...shotChoices(
      project,
      // In its own scene "Not linked" takes the shot away, and leaves the frame in its place.
      (to) => ("home" in to && only && to.home === home ? linked && commands.setFrameShot(frame.id, undefined) : commands.moveFramesTo(frameIds, to, true)),
      (scene) => [{ label: "New shot", onSelect: () => commands.moveFramesTo(frameIds, { newShotIn: scene.id }, true) }],
      only ? frame.shotId : undefined
    ),
  ];
}
