/*
 * Copying, pasting and duplicating shots and scenes in the Outliner.
 * Copies take the shot or scene settings only. Lines and notes stay where they
 * are on the script, linked to the original.
 */
import { newId } from "../lib/ids";
import { copyMarks, findShot } from "./edits";
import { copyOfSetup } from "./setups";
import type { Frame, Project, Scene, Shot } from "./types";

export type ListClip = { kind: "shots"; shots: Shot[] } | { kind: "scenes"; scenes: Scene[] };
export type OutlineClip = ListClip | { kind: "frames"; frames: Frame[]; /** They stay where they are until they are pasted, and then move. */ cut?: boolean };

/** Where a paste lands: after the selected shot or scene, or at the end. */
export type OutlineAnchor = { kind: "shot" | "scene"; id: string } | null;

/** What was filmed stays with the shot it was filmed for. */
function cloneShot({ onSet: _filmed, unplanned: _added, ...shot }: Shot): Shot {
  return { ...structuredClone(shot), id: newId() };
}

/** A copied scene has its own copies of the setups and frames, linked among themselves as before. */
function cloneScene(scene: Scene): Scene {
  const ids = new Map((scene.setups ?? []).map((setup) => [setup.id, newId()]));
  const shots = scene.shots.map(cloneShot).map((shot) => (shot.setupId && ids.has(shot.setupId) ? { ...shot, setupId: ids.get(shot.setupId)! } : shot));
  const shotIds = new Map(scene.shots.map((shot, i) => [shot.id, shots[i]!.id]));
  const frames = structuredClone(scene.frames ?? []).map(({ shotId, ...frame }) => {
    const copied = shotId && shotIds.get(shotId);
    return { ...frame, id: newId(), marks: copyMarks(frame.marks), ...(copied ? { shotId: copied } : {}) };
  });
  return {
    ...structuredClone(scene),
    id: newId(),
    ...(scene.setups ? { setups: scene.setups.map((setup) => ({ ...copyOfSetup(setup), id: ids.get(setup.id)! })) } : {}),
    ...(frames.length > 0 ? { frames } : {}),
    shots,
  };
}

/** The clip for the selected shots or scenes, in list order. */
export function outlineClipOf(project: Project, kind: "shot" | "scene", ids: string[]): ListClip | null {
  if (kind === "scene") {
    const scenes = project.scenes.filter((scene) => ids.includes(scene.id));
    return scenes.length > 0 ? { kind: "scenes", scenes: structuredClone(scenes) } : null;
  }
  const shots = project.scenes.flatMap((scene) => scene.shots).filter((shot) => ids.includes(shot.id));
  return shots.length > 0 ? { kind: "shots", shots: structuredClone(shots) } : null;
}

/**
 * Inserts fresh copies of the clip. Shots go after the anchor shot, or at the
 * end of the anchor scene, or at the end of the last scene. Scenes go after the
 * anchor's scene, or at the end. Returns the new ids, or none when there is
 * nowhere to put shots.
 */
export function insertOutline(project: Project, clip: ListClip, anchor: OutlineAnchor): { project: Project; ids: string[] } {
  if (clip.kind === "scenes") {
    const copies = clip.scenes.map(cloneScene);
    const sceneId = anchor?.kind === "scene" ? anchor.id : anchor ? findShot(project, anchor.id)?.scene.id : undefined;
    const at = sceneId ? project.scenes.findIndex((scene) => scene.id === sceneId) + 1 : project.scenes.length;
    const scenes = [...project.scenes];
    scenes.splice(at > 0 ? at : scenes.length, 0, ...copies);
    return { project: { ...project, scenes }, ids: copies.map((scene) => scene.id) };
  }

  const copies = clip.shots.map(cloneShot);
  let sceneIndex = project.scenes.length - 1;
  let at: number | undefined;
  if (anchor?.kind === "shot") {
    const found = findShot(project, anchor.id);
    if (found) {
      sceneIndex = found.sceneIndex;
      at = found.shotIndex + 1;
    }
  } else if (anchor?.kind === "scene") {
    const index = project.scenes.findIndex((scene) => scene.id === anchor.id);
    if (index >= 0) sceneIndex = index;
  }
  const target = project.scenes[sceneIndex];
  if (!target) return { project, ids: [] };
  const shots = [...target.shots];
  shots.splice(at ?? shots.length, 0, ...copies);
  const scenes = project.scenes.map((scene, index) => (index === sceneIndex ? { ...scene, shots } : scene));
  return { project: { ...project, scenes }, ids: copies.map((shot) => shot.id) };
}
