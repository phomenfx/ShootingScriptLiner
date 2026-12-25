/*
 * Setups: one camera and lighting position that several shots of a scene share.
 * A shot takes what it doesn't set itself from its setup, then from its scene.
 * A setup only stores the values it sets; an empty one follows the scene.
 */
import { newId } from "../lib/ids";
import { copySheet, findShot, updateScene, updateShot, type Edit } from "./edits";
import { sceneNumber } from "./numbering";
import type { CameraRow, Project, Scene, Setup, SetupDefaults, Shot } from "./types";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/* ---------- lookups ---------- */

/** The shot's setup. A link to a setup of another scene (the shot was moved) counts as none. */
export const setupOf = (scene: Scene, shot: Shot): Setup | undefined => (shot.setupId ? scene.setups?.find((s) => s.id === shot.setupId) : undefined);

export const setupNamed = (scene: Scene, name: string): Setup | undefined => scene.setups?.find((s) => same(s.name, name));

export const shotsOf = (scene: Scene, setupId: string): Shot[] => scene.shots.filter((shot) => shot.setupId === setupId);

export type FoundSetup = { scene: Scene; sceneIndex: number; setup: Setup };

export function findSetup(project: Project, setupId: string | undefined): FoundSetup | null {
  if (!setupId) return null;
  for (const [sceneIndex, scene] of project.scenes.entries()) {
    const setup = scene.setups?.find((s) => s.id === setupId);
    if (setup) return { scene, sceneIndex, setup };
  }
  return null;
}

/** The shot without a link to a setup, or to a camera, that isn't there. */
export function linkedShot(shot: Shot, setups: Setup[]): Shot {
  if (shot.setupId === undefined && shot.setupCamera === undefined) return shot;
  const { setupId, setupCamera, ...rest } = shot;
  const setup = setups.find((s) => s.id === setupId);
  if (!setup) return rest;
  return { ...rest, setupId: setup.id, ...(setupCamera !== undefined && setup.defaults.cameras?.[setupCamera] ? { setupCamera } : {}) };
}

/** The cameras a shot films with in its setup: the one it picked, or all of them. */
export function setupCameras(setup: Setup, shot: Shot): CameraRow[] | undefined {
  const cameras = setup.defaults.cameras;
  const picked = shot.setupCamera === undefined ? undefined : cameras?.[shot.setupCamera];
  return picked ? [picked] : cameras;
}

export const cameraLabel = (camera: CameraRow, index: number) => camera.name || `Camera ${index + 1}`;

/** Which of these cameras is the one called this on a plan, or -1. When both have only one camera, an unnamed row is it. */
export function cameraRowOf(rows: CameraRow[], label: string, onlyOne: boolean): number {
  const at = rows.findIndex((row, i) => same(cameraLabel(row, i), label) || same(row.name, label));
  return at < 0 && onlyOne && rows.length === 1 && !rows[0]!.name.trim() ? 0 : at;
}

/* ---------- editing ---------- */

export const updateSetup =
  (setupId: string, recipe: (setup: Setup) => Setup): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found) return project;
    const next = recipe(found.setup);
    if (next === found.setup) return project;
    return updateScene(found.scene.id, (scene) => ({ ...scene, setups: scene.setups!.map((s) => (s.id === setupId ? next : s)) }))(project);
  };

/** Links a shot to a setup of its scene, or to none. */
export const linkShot = (shotId: string, setupId: string | undefined): Edit =>
  updateShot(shotId, (shot) => {
    if (shot.setupId === setupId) return shot;
    const { setupId: _setup, setupCamera: _camera, ...rest } = shot;
    return setupId ? { ...rest, setupId } : rest;
  });

/** Which of the setup's cameras the shot is on, or all of them. */
export const pickCamera = (shotId: string, camera: number | undefined): Edit =>
  updateShot(shotId, (shot) => {
    if (shot.setupCamera === camera) return shot;
    const { setupCamera: _before, ...rest } = shot;
    return camera === undefined ? rest : { ...rest, setupCamera: camera };
  });

/** Where a camera went after the rows changed: one taken out moves those after it up. */
function cameraAfter(before: CameraRow[], after: CameraRow[], index: number): number | undefined {
  if (after.length >= before.length) return index;
  const gone = before.findIndex((row, i) => JSON.stringify(row) !== JSON.stringify(after[i]));
  if (index === gone) return undefined;
  const next = index > gone ? index - 1 : index;
  return next < after.length ? next : undefined;
}

/** Sets one value a setup gives its shots. An empty value follows the scene again. */
export const setSetupValue =
  <K extends keyof SetupDefaults>(setupId: string, field: K, value: SetupDefaults[K] | undefined): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found) return project;
    const defaults = { ...found.setup.defaults };
    if (value === undefined || value.length === 0) delete defaults[field];
    else defaults[field] = value;
    const next = updateSetup(setupId, (setup) => ({ ...setup, defaults }))(project);
    if (field !== "cameras") return next;
    const [before, after] = [found.setup.defaults.cameras ?? [], defaults.cameras ?? []];
    return shotsOf(found.scene, setupId).reduce((p, shot) => (shot.setupCamera === undefined ? p : pickCamera(shot.id, cameraAfter(before, after, shot.setupCamera))(p)), next);
  };

/** Gives a camera on the setup's plan its lenses. The setup lists it from then on, beside the ones it had from the scene. */
export const setCameraLenses =
  (setupId: string, label: string, onlyOne: boolean, lenses: string[]): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found) return project;
    const own = found.setup.defaults.cameras ?? [];
    const rows = own.length > 0 ? own : found.scene.defaults.cameras;
    const at = cameraRowOf(rows, label, onlyOne);
    const next = at < 0 ? [...rows, { name: label.trim(), lenses }] : rows.map((row, i) => (i === at ? { ...row, lenses } : row));
    return setSetupValue(setupId, "cameras", next)(project);
  };

/** Changes the cameras a shot follows: only the one it picked, or all of the setup's. */
export const setFollowedCameras =
  (shotId: string, rows: CameraRow[]): Edit =>
  (project) => {
    const found = findShot(project, shotId);
    const setup = found && setupOf(found.scene, found.shot);
    if (!setup) return project;
    const all = setup.defaults.cameras ?? [];
    const at = found.shot.setupCamera;
    if (at === undefined || !all[at]) return setSetupValue(setup.id, "cameras", rows)(project);
    const next = setSetupValue(setup.id, "cameras", [...all.slice(0, at), ...rows.slice(0, 1), ...all.slice(at + 1), ...rows.slice(1)])(project);
    // A camera added here is for this shot too, so it's on all of them.
    return rows.length > 1 ? pickCamera(shotId, undefined)(next) : next;
  };

/* ---------- adding and removing ---------- */

/** The next free name in a scene: 3-1, 3-2… */
export function nextSetupName(project: Project, scene: Scene): string {
  const prefix = sceneNumber(project, project.scenes.findIndex((s) => s.id === scene.id));
  let n = (scene.setups?.length ?? 0) + 1;
  while (setupNamed(scene, `${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

export const createSetup = (name: string): Setup => ({ id: newId(), name, defaults: {} });

export const addSetup = (sceneId: string, setup: Setup): Edit => updateScene(sceneId, (scene) => ({ ...scene, setups: [...(scene.setups ?? []), setup] }));

/** Links shots to a new setup of their scene. Shots of other scenes are left alone. */
export const linkToNewSetup =
  (sceneId: string, shotIds: string[], setup: Setup): Edit =>
  (project) =>
    linkShots(shotIds, setup.id)(addSetup(sceneId, setup)(project));

/** Links several shots to a setup, or to none. Shots of other scenes are left alone. */
export const linkShots =
  (shotIds: string[], setupId: string | undefined): Edit =>
  (project) => {
    const scene = findSetup(project, setupId)?.scene;
    return shotIds.reduce((p, id) => (setupId && !scene?.shots.some((s) => s.id === id) ? p : linkShot(id, setupId)(p)), project);
  };

/** Links a shot to the setup with this name in its scene, making it when there is none. No name unlinks. */
export const linkShotByName =
  (shotId: string, text: string): Edit =>
  (project) => {
    const found = findShot(project, shotId);
    const name = text.trim();
    if (!found || !name) return linkShot(shotId, undefined)(project);
    const known = setupNamed(found.scene, name);
    return known ? linkShot(shotId, known.id)(project) : linkToNewSetup(found.scene.id, [shotId], createSetup(name))(project);
  };

/** Removes a setup. Its shots stay, and take their values from the scene. */
export const deleteSetup =
  (setupId: string): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found) return project;
    const unlinked = linkShots(shotsOf(found.scene, setupId).map((s) => s.id), undefined)(project);
    const next = updateScene(found.scene.id, (scene) => {
      const { setups, ...rest } = scene;
      const kept = setups!.filter((s) => s.id !== setupId);
      return kept.length > 0 ? { ...rest, setups: kept } : rest;
    })(unlinked);
    return withSetupOrder(next, next.setupOrder);
  };

/** A copy in the same room, whose own marks are copies. */
export function copyOfSetup(setup: Setup): Setup {
  const copy = structuredClone(setup);
  if (setup.plan) copy.plan = copySheet(setup.plan);
  return copy;
}

/** A copy right after the original, without its shots. */
export const duplicateSetup =
  (setupId: string, newSetupId: string): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found) return project;
    const copy: Setup = { ...copyOfSetup(found.setup), id: newSetupId, name: nextSetupName(project, found.scene) };
    return updateScene(found.scene.id, (scene) => ({ ...scene, setups: scene.setups!.flatMap((s) => (s.id === setupId ? [s, copy] : [s])) }))(project);
  };

/* ---------- order ---------- */

/** Every setup in script order: by scene, as listed. */
export const setupsInScript = (project: Project): FoundSetup[] =>
  project.scenes.flatMap((scene, sceneIndex) => (scene.setups ?? []).map((setup) => ({ scene, sceneIndex, setup })));

/** Every setup in shooting order. Those not placed yet come last, in script order. */
export function setupsInShooting(project: Project): FoundSetup[] {
  const all = setupsInScript(project);
  const placed = (project.setupOrder ?? []).flatMap((id) => all.find((f) => f.setup.id === id) ?? []);
  return [...placed, ...all.filter((f) => !placed.includes(f))];
}

/** Keeps the order only while it names setups that are there. */
function withSetupOrder(project: Project, order: string[] | undefined): Project {
  if (!order) return project;
  const kept = order.filter((id) => findSetup(project, id));
  const { setupOrder: _before, ...rest } = project;
  return kept.length > 0 ? { ...rest, setupOrder: kept } : rest;
}

/** Moves a setup to a place in the shooting order, counting from 0. */
export const moveInShooting =
  (setupId: string, to: number): Edit =>
  (project) => {
    const order = setupsInShooting(project).map((f) => f.setup.id);
    const from = order.indexOf(setupId);
    const at = Math.max(0, Math.min(order.length - 1, to));
    if (from < 0 || from === at) return project;
    order.splice(from, 1);
    order.splice(at, 0, setupId);
    return { ...project, setupOrder: order };
  };

/** Moves a setup up or down among its scene's setups. */
export const moveInScene =
  (setupId: string, by: -1 | 1): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    const setups = [...(found?.scene.setups ?? [])];
    const from = setups.findIndex((s) => s.id === setupId);
    if (!found || !setups[from + by]) return project;
    [setups[from], setups[from + by]] = [setups[from + by]!, setups[from]!];
    return updateScene(found.scene.id, (scene) => ({ ...scene, setups }))(project);
  };

/* ---------- time ---------- */

/** Minutes for some shots. A setup's own time counts once, in place of its shots' estimates. */
export function shotMinutes(items: { scene: Scene; shot: Shot }[]): number {
  const timed = new Map<string, number>();
  let loose = 0;
  for (const { scene, shot } of items) {
    const setup = setupOf(scene, shot);
    if (setup?.minutes !== undefined) timed.set(setup.id, setup.minutes);
    else loose += shot.estimatedMinutes ?? 0;
  }
  return [...timed.values()].reduce((sum, minutes) => sum + minutes, loose);
}

/** Minutes for a whole scene, setups with no shots yet included. */
export const sceneMinutes = (scene: Scene): number =>
  shotMinutes(scene.shots.map((shot) => ({ scene, shot }))) +
  (scene.setups ?? []).reduce((sum, setup) => sum + (shotsOf(scene, setup.id).length === 0 ? (setup.minutes ?? 0) : 0), 0);

/** A setup's time: its own, or else its shots' estimates added up. */
export const setupMinutes = (scene: Scene, setup: Setup): number | undefined =>
  setup.minutes ?? (shotsOf(scene, setup.id).reduce((sum, shot) => sum + (shot.estimatedMinutes ?? 0), 0) || undefined);

/** When a shooting day starts until the project says otherwise. */
export const DAY_START = "08:00";

/** Whether text is a time of day, as "07:30". */
export const isClockTime = (text: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** Sets when a shooting day starts. Blank goes back to the usual time. */
export const setDayStart =
  (time: string): Edit =>
  (project) => {
    const { dayStart: _before, ...rest } = project;
    return isClockTime(time) && time !== DAY_START ? { ...rest, dayStart: time } : rest;
  };

/**
 * When each setup starts, in minutes after midnight: the day's start plus the
 * setups before it. Setups with different dates are on different days, and each
 * day starts over. A setup without a time takes none.
 */
export function setupStarts(project: Project): Map<string, number> {
  const [hours, minutes] = (project.dayStart ?? DAY_START).split(":").map(Number) as [number, number];
  const clocks = new Map<string, number>();
  const starts = new Map<string, number>();
  for (const { scene, setup } of setupsInShooting(project)) {
    const day = setup.defaults.date || scene.defaults.date || "";
    const at = clocks.get(day) ?? hours * 60 + minutes;
    starts.set(setup.id, at);
    clocks.set(day, at + (setupMinutes(scene, setup) ?? 0));
  }
  return starts;
}
