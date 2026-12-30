/*
 * Colors pass down: scene, setup, shot, line. A setup without its own color has
 * its scene's. A shot always holds the color it is drawn in, and `followsColor`
 * while that comes from its setup or scene. A line without one has its shot's.
 */
import type { Project, Scene, Setup } from "./types";

/** The color bar. Red is the default until another is chosen. */
export const SWATCHES = [
  "#E53935",
  "#FB8C00",
  "#FDD835",
  "#43A047",
  "#00897B",
  "#1E88E5",
  "#3949AB",
  "#8E24AA",
  "#D81B60",
  "#6D4C41",
  "#757575",
  "#212121",
];
export const DEFAULT_COLOR = SWATCHES[0]!;
/** What scenes take in turn: not the gray and black, which look like nothing was picked. */
const SCENE_COLORS = SWATCHES.slice(0, -2);

/** The color of a new scene: the one after the last scene's in the bar, or the default color when one was chosen. */
function nextSceneColor(newShotColor: string, scenes: Scene[]): string {
  if (newShotColor.toLowerCase() !== DEFAULT_COLOR.toLowerCase()) return newShotColor;
  const last = scenes.flatMap((scene) => scene.color ?? []).at(-1)?.toLowerCase();
  if (!last) return DEFAULT_COLOR;
  const at = SCENE_COLORS.findIndex((color) => color.toLowerCase() === last);
  return SCENE_COLORS[(at < 0 ? scenes.length : at + 1) % SCENE_COLORS.length]!;
}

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
  const known = new Set(before.scenes.map((scene) => scene.id));
  const { newShotColor } = after.settings.general;
  const scenes = [...after.scenes];
  after.scenes.forEach((scene, i) => {
    if (same.has(scene)) scenes[i] = recolored ? settleColors(scene, fallback) : scene;
    // A scene from before colors passed down keeps the default it was shown in.
    else scenes[i] = settleColors(scene, known.has(scene.id) ? newShotColor : nextSceneColor(newShotColor, scenes));
  });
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
