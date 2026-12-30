/** Reads scenes, shots and cameras of a project file. */
import { newId } from "../lib/ids";
import { colorsFromShots, settleColors } from "../model/colors";
import { linkedShot, setupNamed } from "../model/setups";
import { SCENE_LISTS, SCENE_TEXTS, SHOT_LISTS, SHOT_TEXTS } from "../model/shotFields";
import type {
  CameraRow,
  ListEntry,
  ProjectSettings,
  Scene,
  SceneDefaults,
  Setup,
  SetupDefaults,
  Shot,
  ShotOwn,
} from "../model/types";
import type { Dated } from "./readDays";
import { readOnSet } from "./readTakes";
import { Skip, bool, isRecord, need, nonEmpty, num, optString, stringList, tagList } from "./readValues";

export function readCameras(value: unknown): CameraRow[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter(isRecord).map((row) => ({
    name: optString(row.name) ?? "",
    lenses: stringList(row.lenses) ?? [],
  }));
}

export function readListEntries(value: unknown): ListEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: ListEntry[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    const key = nonEmpty(raw.key);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const entry: ListEntry = { key, label: optString(raw.label) ?? key };
    const icon = nonEmpty(raw.icon);
    const color = nonEmpty(raw.color);
    if (icon) entry.icon = icon;
    if (color) entry.color = color;
    entries.push(entry);
  }
  return entries;
}

/* ---------- scenes and shots ---------- */

function readOwn(raw: unknown): ShotOwn | undefined {
  if (!isRecord(raw)) return undefined;
  const own: ShotOwn & Dated = {};
  for (const key of ["indicator", "location", "time", "fps", "sync", "date", ...SCENE_TEXTS] as const) {
    const value = optString(raw[key]);
    if (value !== undefined) own[key] = value;
  }
  for (const key of ["movement", "system", "audio", ...SCENE_LISTS] as const) {
    const value = tagList(raw[key]);
    if (value !== undefined) own[key] = value;
  }
  const cameras = readCameras(raw.cameras);
  if (cameras !== undefined) own.cameras = cameras;
  return Object.keys(own).length > 0 ? own : undefined;
}

function readShot(raw: unknown, settings: ProjectSettings): Shot {
  if (!isRecord(raw)) throw new Skip("it is not a record");
  const shot: Shot = {
    id: need(nonEmpty(raw.id), "it has no id"),
    color: nonEmpty(raw.color) ?? settings.general.newShotColor,
    ...(raw.followsColor === true ? { followsColor: true as const } : {}),
    visible: bool(raw.visible, true),
    status: nonEmpty(raw.status) ?? "planned",
    priority: nonEmpty(raw.priority) ?? "nice",
    ...(nonEmpty(raw.revision) !== undefined ? { revision: nonEmpty(raw.revision)! } : {}),
    ...(nonEmpty(raw.number) !== undefined ? { number: nonEmpty(raw.number)! } : {}),
  };
  for (const key of ["type", "angle", "subject", "additionalInfo", "notes", ...SHOT_TEXTS] as const) {
    const value = nonEmpty(raw[key]);
    if (value !== undefined) shot[key] = value;
  }
  for (const key of ["cast", "tags", ...SHOT_LISTS] as const) {
    const value = tagList(raw[key]);
    if (value?.length) shot[key] = value;
  }
  const minutes = num(raw.estimatedMinutes);
  if (minutes !== undefined) shot.estimatedMinutes = minutes;
  if (isRecord(raw.print)) {
    const print: Record<string, boolean> = {};
    for (const [id, value] of Object.entries(raw.print)) {
      if (typeof value === "boolean") print[id] = value;
    }
    if (Object.keys(print).length > 0) shot.print = print;
  }
  const setupId = nonEmpty(raw.setupId);
  if (setupId !== undefined) shot.setupId = setupId;
  const camera = num(raw.setupCamera);
  if (camera !== undefined && Number.isInteger(camera) && camera >= 0) shot.setupCamera = camera;
  const own = readOwn(raw.own);
  if (own) shot.own = own;
  const onSet = readOnSet(raw.onSet);
  if (onSet) shot.onSet = onSet;
  if (raw.unplanned === true) shot.unplanned = true;
  if (isRecord(raw.custom)) {
    const custom: Record<string, string> = {};
    for (const { id } of settings.customFields ?? []) {
      const value = nonEmpty(raw.custom[id]);
      if (value !== undefined) custom[id] = value;
    }
    if (Object.keys(custom).length > 0) shot.custom = custom;
  }
  return shot;
}

function readSetup(raw: unknown): Setup {
  if (!isRecord(raw)) throw new Skip("it is not a record");
  const setup: Setup = { id: need(nonEmpty(raw.id), "it has no id"), name: nonEmpty(raw.name) ?? "Setup", defaults: {} };
  const description = nonEmpty(raw.description);
  if (description !== undefined) setup.description = description;
  const color = nonEmpty(raw.color);
  if (color !== undefined) setup.color = color;
  const minutes = num(raw.minutes);
  if (minutes !== undefined && minutes >= 0) setup.minutes = minutes;
  const roomId = nonEmpty(raw.roomId);
  if (roomId) setup.roomId = roomId;
  const hidden = (Array.isArray(raw.hidden) ? raw.hidden : []).filter((id, i, all): id is string => typeof id === "string" && all.indexOf(id) === i);
  if (hidden.length > 0) setup.hidden = hidden;
  // Places stay with the scene; an empty value is the same as none.
  const { indicator: _i, location: _l, time: _t, ...values } = readOwn(raw.defaults) ?? {};
  setup.defaults = Object.fromEntries(Object.entries(values).filter(([, value]) => value.length > 0)) as SetupDefaults;
  return setup;
}

/**
 * The scene's setups, and its shots linked to them. Before setups were their
 * own thing a shot only had a name typed in: each different name becomes one.
 */
function readSetups(raw: Record<string, unknown>, scene: Scene, notices: string[], number: number): void {
  const setups: Setup[] = [];
  (Array.isArray(raw.setups) ? raw.setups : []).forEach((rawSetup, index) => {
    try {
      const setup = readSetup(rawSetup);
      if (setups.some((s) => s.id === setup.id)) throw new Skip("its id is used twice");
      setups.push(setup);
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      notices.push(`Skipped setup ${index + 1} of scene ${number}: ${error.message}.`);
    }
  });
  const typed = new Map((Array.isArray(raw.shots) ? raw.shots : []).filter(isRecord).map((shot) => [shot.id, nonEmpty(shot.setup)?.trim()]));
  scene.shots = scene.shots.map((shot) => {
    const name = typed.get(shot.id);
    if (shot.setupId || !name) return linkedShot(shot, setups);
    let setup = setupNamed({ ...scene, setups }, name);
    if (!setup) setups.push((setup = { id: newId(), name, defaults: {} }));
    return { ...shot, setupId: setup.id };
  });
  if (setups.length > 0) scene.setups = setups;
}

export function readScene(raw: unknown, settings: ProjectSettings, notices: string[], number: number): Scene {
  if (!isRecord(raw)) throw new Skip("it is not a record");
  const heading = isRecord(raw.heading) ? raw.heading : {};
  const defaults = isRecord(raw.defaults) ? raw.defaults : {};
  const scene: Scene = {
    id: need(nonEmpty(raw.id), "it has no id"),
    visible: bool(raw.visible, true),
    heading: {
      indicator: optString(heading.indicator) ?? "",
      location: optString(heading.location) ?? "",
      time: optString(heading.time) ?? "",
    },
    defaults: {
      movement: stringList(defaults.movement) ?? [],
      system: stringList(defaults.system) ?? [],
      cameras: readCameras(defaults.cameras) ?? [],
      audio: stringList(defaults.audio) ?? [],
    },
    shots: [],
  };
  const sceneNumber = nonEmpty(raw.number);
  if (sceneNumber !== undefined) scene.number = sceneNumber;
  const values: SceneDefaults & Dated = scene.defaults;
  for (const key of ["fps", "sync", "date", ...SCENE_TEXTS] as const) {
    const value = nonEmpty(defaults[key]);
    if (value !== undefined) values[key] = value;
  }
  for (const key of SCENE_LISTS) {
    const value = tagList(defaults[key]);
    if (value?.length) scene.defaults[key] = value;
  }
  (Array.isArray(raw.shots) ? raw.shots : []).forEach((rawShot, index) => {
    try {
      scene.shots.push(readShot(rawShot, settings));
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      notices.push(`Skipped shot ${index + 1} of scene ${number}: ${error.message}.`);
    }
  });
  readSetups(raw, scene, notices, number);
  const color = nonEmpty(raw.color);
  return color === undefined ? colorsFromShots(scene, settings.general.newShotColor) : settleColors({ ...scene, color }, color);
}

/* ---------- marks ---------- */
