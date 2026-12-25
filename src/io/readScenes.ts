/** Reads scenes, shots and cameras of a project file. */
import { SCENE_LISTS, SCENE_TEXTS, SHOT_LISTS, SHOT_TEXTS } from "../model/shotFields";
import type {
  CameraRow,
  ListEntry,
  ProjectSettings,
  Scene,
  Shot,
  ShotOwn,
} from "../model/types";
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
  const own: ShotOwn = {};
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
    visible: bool(raw.visible, true),
    status: nonEmpty(raw.status) ?? "planned",
    priority: nonEmpty(raw.priority) ?? "nice",
    ...(nonEmpty(raw.revision) !== undefined ? { revision: nonEmpty(raw.revision)! } : {}),
    ...(nonEmpty(raw.number) !== undefined ? { number: nonEmpty(raw.number)! } : {}),
  };
  for (const key of ["type", "angle", "subject", "additionalInfo", "setup", "notes", ...SHOT_TEXTS] as const) {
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
  const own = readOwn(raw.own);
  if (own) shot.own = own;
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
  for (const key of ["fps", "sync", "date", ...SCENE_TEXTS] as const) {
    const value = nonEmpty(defaults[key]);
    if (value !== undefined) scene.defaults[key] = value;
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
  return scene;
}

/* ---------- marks ---------- */
