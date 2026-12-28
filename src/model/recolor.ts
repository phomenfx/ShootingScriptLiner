/*
 * Recoloring gives what is recolored its own color, and passes it down to what
 * follows it. A mark whose color is locked to its shot recolors the shot, like
 * any other locked field; an unlocked mark, or one with no shot, only itself.
 */
import { keepColors, sceneColor } from "./colors";
import * as edits from "./edits";
import { findSetup, setupOf } from "./setups";
import type { Project, Scene, Setup } from "./types";

export type RecolorTarget = { kind: "scene" | "setup" | "shot" | "mark"; ids: string[] };

const changeSetups = (project: Project, ids: Set<string>, change: (setup: Setup, scene: Scene) => Setup): Project => ({
  ...project,
  scenes: project.scenes.map((scene) => (scene.setups?.some((setup) => ids.has(setup.id)) ? { ...scene, setups: scene.setups.map((setup) => (ids.has(setup.id) ? change(setup, scene) : setup)) } : scene)),
});

export function recolor(project: Project, target: RecolorTarget, color: string): Project {
  const ids = new Set(target.ids);
  if (target.kind === "shot") {
    let next = project;
    for (const id of ids) next = edits.updateShot(id, ({ followsColor: _own, ...shot }) => ({ ...shot, color }))(next);
    return next;
  }
  if (target.kind === "setup") return keepColors(project, changeSetups(project, ids, (setup) => ({ ...setup, color })));
  if (target.kind === "scene") return keepColors(project, { ...project, scenes: project.scenes.map((scene) => (ids.has(scene.id) ? { ...scene, color } : scene)) });
  const shotIds = new Set<string>();
  const markIds = new Set<string>();
  for (const mark of project.marks) {
    if (!ids.has(mark.id) || mark.kind === "image") continue;
    if (mark.color === undefined && edits.findShot(project, mark.shotId)) shotIds.add(mark.shotId!);
    else markIds.add(mark.id);
  }
  let next = recolor(project, { kind: "shot", ids: [...shotIds] }, color);
  for (const id of markIds) next = edits.updateMark(id, (mark) => (mark.kind === "image" ? mark : { ...mark, color }))(next);
  return next;
}

/** Locks setups to their scene's color or shots to their setup's, or gives each its own, starting from the one it has. */
export function followColor(project: Project, target: { kind: "setup" | "shot"; ids: string[] }, follow: boolean): Project {
  const ids = new Set(target.ids);
  if (target.kind === "setup")
    return keepColors(
      project,
      changeSetups(project, ids, ({ color, ...setup }, scene) => (follow ? setup : { ...setup, color: color ?? sceneColor(project, scene) }))
    );
  let next = project;
  for (const id of ids) next = edits.updateShot(id, ({ followsColor: _was, ...shot }) => (follow ? { ...shot, followsColor: true } : shot))(next);
  return keepColors(project, next);
}

/** What a setup or shot takes its color from. Undefined when it is gone. */
export function colorSource(project: Project, kind: "setup" | "shot", id: string): "scene" | "setup" | undefined {
  if (kind === "setup") return findSetup(project, id) ? "scene" : undefined;
  const found = edits.findShot(project, id);
  if (!found) return undefined;
  return setupOf(found.scene, found.shot) ? "setup" : "scene";
}
