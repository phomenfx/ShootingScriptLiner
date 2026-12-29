/*
 * What the Outliner shows: each scene with its setups, their shots in them,
 * and then its loose shots. And what dropping a shot or setup there does.
 */
import { findShot, moveShot, updateScene, type Edit } from "./edits";
import { placeOf, sceneItems, setupItems } from "./schedule";
import { findSetup, linkShot, setupOf, shotsOf } from "./setups";
import { headingMatches, listScenes, textMatches, type ListedScene, type ListedShot } from "./shotList";
import type { Project, Setup } from "./types";

/** A setup with the shots of it that are listed. `items` stand for it on the schedule. */
export type ListedSetup = { setup: Setup; shots: ListedShot[]; items: string[] };

/** A scene as listed. `shots` are all of its listed shots, in the order they show. */
export type Outline = ListedScene & { setups: ListedSetup[]; loose: ListedShot[]; items: string[] };

type OutlineOptions = {
  /** Shots are in their setups. Without this they are in shot order. */
  grouped?: boolean;
  /** Only what is on no day. */
  unplaced?: boolean;
};

/** Every scene, or those with something that matches a search. */
export function listOutline(project: Project, search = "", { grouped = true, unplaced = false }: OutlineOptions = {}): Outline[] {
  const needle = search.trim().toLowerCase();
  const found = new Map(listScenes(project, search).map((listed) => [listed.scene.id, new Set(listed.shots.map(({ shot }) => shot.id))]));
  const isLeft = (id: string) => !unplaced || !placeOf(project, id);
  return listScenes(project).flatMap((listed): Outline[] => {
    const { scene, number } = listed;
    const whole = !needle || headingMatches(scene, number, needle);
    const isFound = ({ shot }: ListedShot) => !!found.get(scene.id)?.has(shot.id);
    // A setup is listed when it matches, with all its shots, or else for those of its shots that do.
    const setups = (grouped ? (scene.setups ?? []) : []).flatMap((setup): ListedSetup[] => {
      const own = listed.shots.filter(({ shot }) => shot.setupId === setup.id);
      const matching = whole || textMatches(setup.name, needle) || textMatches(setup.description, needle);
      const shots = (matching ? own : own.filter(isFound)).filter(({ shot }) => isLeft(shot.id));
      const items = setupItems(scene, setup).filter(isLeft);
      return items.length > 0 && (shots.length > 0 || (matching && own.length === 0)) ? [{ setup, shots, items }] : [];
    });
    const loose = listed.shots.filter((item) => (!grouped || !setupOf(scene, item.shot)) && isFound(item) && isLeft(item.shot.id));
    if (setups.length + loose.length === 0 && (unplaced || !whole)) return [];
    const items = unplaced ? [...setups.flatMap((one) => one.items), ...loose.map(({ shot }) => shot.id)] : sceneItems(scene);
    return [{ ...listed, shots: [...setups.flatMap((one) => one.shots), ...loose], setups, loose, items }];
  });
}

/** Where a shot is dropped: on a shot, on a setup, or in a scene. */
export type ShotDrop = { sceneId: string; /** The setup dropped on, or that of the shot dropped on. */ setupId?: string; shotId?: string };

/**
 * Moves a shot to where it was dropped. With setups shown as folders it goes in
 * the one it was dropped in, or out of its own, and keeps its number unless it
 * was dropped on another shot or in another scene.
 */
export const dropShot =
  (shotId: string, to: ShotDrop, grouped: boolean): Edit =>
  (project) => {
    const found = findShot(project, shotId);
    const scene = project.scenes.find((one) => one.id === to.sceneId);
    if (!found || !scene) return project;
    const from = setupOf(found.scene, found.shot)?.id;
    const stays = !grouped || from === to.setupId;
    const link: Edit = stays ? (p) => p : linkShot(shotId, to.setupId);
    const here = found.scene === scene;
    if (here && !to.shotId && !stays) return link(project);
    const others = scene.shots.filter((shot) => shot.id !== shotId);
    const last = to.setupId && shotsOf(scene, to.setupId).at(-1);
    // Among its own it takes the place of the one it was dropped on. Coming from elsewhere it goes in front of it.
    const index = to.shotId ? (here && stays ? scene.shots : others).findIndex((shot) => shot.id === to.shotId) : last ? others.indexOf(last) + 1 : others.length;
    return index < 0 ? project : link(moveShot(shotId, scene.id, index)(project));
  };

/** Puts a setup in the place of another one of its scene. */
export const dropSetup =
  (setupId: string, onSetupId: string): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    const setups = found?.scene.setups ?? [];
    const to = setups.findIndex((setup) => setup.id === onSetupId);
    if (!found || to < 0 || setupId === onSetupId) return project;
    const next = setups.filter((setup) => setup.id !== setupId);
    next.splice(to, 0, found.setup);
    return updateScene(found.scene.id, (scene) => ({ ...scene, setups: next }))(project);
  };
