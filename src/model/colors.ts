/*
 * Colors pass down: scene, setup, shot, line. A setup without its own color has
 * its scene's. A shot always holds the color it is drawn in, and `followsColor`
 * while that comes from its setup or scene. A line without one has its shot's.
 */
import type { Project, Scene, Setup } from "./types";

export const sceneColor = (project: Project, scene: Scene): string => scene.color ?? project.settings.general.newShotColor;

export const setupColor = (project: Project, scene: Scene, setup: Setup): string => setup.color ?? sceneColor(project, scene);

/** A scene with a color, and that color or a setup's on the shots that follow it. The same scene when nothing changes. */
export function settleColors(scene: Scene, fallback: string): Scene {
  const color = scene.color ?? fallback;
  const setups = new Map(scene.setups?.map((setup) => [setup.id, setup.color]));
  const shots = scene.shots.map((shot) => {
    const from = (shot.setupId && setups.get(shot.setupId)) || color;
    return shot.followsColor && shot.color !== from ? { ...shot, color: from } : shot;
  });
  return scene.color === color && shots.every((shot, i) => shot === scene.shots[i]) ? scene : { ...scene, color, shots };
}

/** Passes colors down after an edit, in the scenes it changed. */
export function keepColors(before: Project, after: Project): Project {
  const fallback = before.settings.general.newShotColor;
  const recolored = fallback !== after.settings.general.newShotColor;
  if (after.scenes === before.scenes && !recolored) return after;
  const same = new Set(before.scenes);
  // A scene from before colors passed down keeps the default it was shown in.
  const scenes = after.scenes.map((scene) => (same.has(scene) ? (recolored ? settleColors(scene, fallback) : scene) : settleColors(scene, after.settings.general.newShotColor)));
  return scenes.every((scene, i) => scene === after.scenes[i]) ? after : { ...after, scenes };
}

/** Gives a scene from a project without scene colors the color of its first shot, and its setups theirs. */
export function colorsFromShots(scene: Scene, fallback: string): Scene {
  const color = scene.shots[0]?.color ?? fallback;
  const setups = scene.setups?.map((setup) => {
    const own = scene.shots.find((shot) => shot.setupId === setup.id)?.color;
    return own && own !== color ? { ...setup, color: own } : setup;
  });
  return { ...scene, color, ...(setups ? { setups } : {}) };
}
