/*
 * What is recorded on set: the takes of each shot, sound recorded with no
 * picture, and the values a shot was really filmed with where they differ from
 * the plan. A take copies the shot's values when it is made, so changing them
 * later only counts for the takes after it.
 */
import { newId } from "../lib/ids";
import { effectiveShot, type EffectiveShot } from "./captions";
import { setupColor } from "./colors";
import { findShot, setShotOwn, updateShot, type Edit, type FoundShot } from "./edits";
import { sceneNumber } from "./numbering";
import { blockName, dayPlans, daysOf, everyTime, itemId, placeOf, putOnDay } from "./schedule";
import { listOutline } from "./outline";
import { shotText } from "./scheduleTable";
import { EXTRA_FIELDS, fieldOn } from "./shotFields";
import { shotIdLabel, type ListedShot } from "./shotList";
import type { OnSetValues, Project, Shot, ShotOwn, Take, TakeCamera } from "./types";

export const RATINGS = [
  { value: "best", label: "Best" },
  { value: "good", label: "Good" },
  { value: "okay", label: "Okay" },
  { value: "bad", label: "Bad" },
] as const;

/** The ratings in the project's own words (Settings > Shoot days). */
export const ratingsOf = (project: Project): { value: string; label: string }[] => RATINGS.map(({ value, label }) => ({ value, label: project.settings.days?.ratings?.[value] ?? label }));

export const ratingLabel = (project: Project, rating: string | undefined): string => ratingsOf(project).find((one) => one.value === rating)?.label ?? rating ?? "";

/** The rating a typed word stands for: the project's word for it, or the app's. */
export const ratingNamed = (project: Project, typed: string): string => {
  const word = typed.trim().toLowerCase();
  return ratingsOf(project).find(({ label }) => label.toLowerCase() === word)?.value ?? word;
};

/* ---------- the values it was filmed with ---------- */

export type OnSetField = keyof OnSetValues;

/** What a take copies from its shot. Its cameras are kept apart, with their rolls. */
const COPIED: OnSetField[] = ["type", "angle", "subject", "cast", "additionalInfo", "movement", "system", "fps", "audio", "sync", ...EXTRA_FIELDS.map((f) => f.id)];

/** What the plan says a shot has. */
export const plannedValue = <K extends OnSetField>({ scene, shot }: FoundShot, field: K): OnSetValues[K] =>
  (effectiveShot(scene, shot)[field as keyof EffectiveShot] ?? shot[field as keyof Shot]) as OnSetValues[K];

/** What a shot is filmed with: what was typed on set, or else what was planned. */
export const filmedValue = <K extends OnSetField>(found: FoundShot, field: K): OnSetValues[K] => found.shot.onSet?.[field] ?? plannedValue(found, field);

/** Whether a field comes from the shot's setup or scene until it has its own. */
export const isFollowed = (field: OnSetField): field is OnSetField & keyof ShotOwn => FOLLOWED.has(field);
const FOLLOWED = new Set<string>(["movement", "system", "cameras", "audio", "fps", "sync", ...EXTRA_FIELDS.filter((f) => f.inherits).map((f) => f.id)]);

/** Gives a shot its own value on set, or with none lets it follow the plan again. One added on set has no other plan, so there it is the plan. */
export const setOnSet =
  <K extends OnSetField>(shotId: string, field: K, value: OnSetValues[K] | undefined): Edit =>
  (project) => {
    if (!findShot(project, shotId)?.shot.unplanned || field === "continuity") return setFilmed(shotId, field, value)(project);
    if (isFollowed(field)) return setShotOwn(shotId, field, value as never)(project);
    return updateShot(shotId, (shot) => {
      const next = { ...shot, [field]: value };
      if (!value?.length) delete next[field as keyof Shot];
      return next;
    })(project);
  };

const setFilmed = <K extends OnSetField>(shotId: string, field: K, value: OnSetValues[K] | undefined): Edit =>
  updateShot(shotId, ({ onSet, ...shot }) => {
    const next = { ...onSet };
    if (value === undefined) delete next[field];
    else next[field] = value;
    return Object.keys(next).length > 0 ? { ...shot, onSet: next } : shot;
  });

/* ---------- takes ---------- */

export const takesOf = (project: Project, shotId: string): Take[] => (project.takes ?? []).filter((take) => take.shotId === shotId);

/** How many takes each shot has. */
export function takeCounts(project: Project): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { shotId } of project.takes ?? []) if (shotId) counts.set(shotId, (counts.get(shotId) ?? 0) + 1);
  return counts;
}

/** What was recorded on a day with no shot, or for one that is gone. Without a day: what is on none that is still there. */
export function looseTakes(project: Project, dayId: string | undefined): Take[] {
  const days = new Set((project.days ?? []).map((day) => day.id));
  return (project.takes ?? []).filter((take) => !(take.shotId && findShot(project, take.shotId)) && (dayId ? take.dayId === dayId : !take.dayId || !days.has(take.dayId)));
}

/** The next name in a count: C008 after C007. One that doesn't end in a number has none. */
export function nextInCount(name: string | undefined): string | undefined {
  const digits = /\d+$/.exec(name ?? "")?.[0];
  return digits && name!.slice(0, -digits.length) + String(Number(digits) + 1).padStart(digits.length, "0");
}

/** An object without what is empty in it. */
const filled = <T extends object>(values: T): T =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0))) as T;

/** A camera's roll goes on from its last take, and its clips count on. */
function rolling(project: Project, cameras: TakeCamera[]): TakeCamera[] {
  const before = [...(project.takes ?? [])].reverse().filter((take) => take.cameras.length > 0);
  return cameras.map((camera) => {
    const last = before.flatMap((take) => take.cameras).find((one) => one.name === camera.name) ?? (cameras.length === 1 && before[0]?.cameras.length === 1 ? before[0].cameras[0] : undefined);
    return { ...camera, ...filled({ roll: last?.roll, clip: nextInCount(last?.clip) }) };
  });
}

const soundRolling = (project: Project): Pick<Take, "soundRoll" | "soundFile"> => {
  const last = [...(project.takes ?? [])].reverse().find((take) => take.soundRoll || take.soundFile);
  return { soundRoll: last?.soundRoll, soundFile: nextInCount(last?.soundFile) };
};

/** When something is recorded: the day it is planned for, or today. */
const when = (project: Project, dayId: string | undefined, today: string): Pick<Take, "dayId" | "date"> => ({ dayId, date: project.days?.find((day) => day.id === dayId)?.date ?? today });

/** The next take of a shot. Rolls go on from the last one, and all else is as the shot is now. */
export function nextTake(project: Project, found: FoundShot, dayId: string | undefined, today: string): Take {
  const { scene, shot, sceneIndex, shotIndex } = found;
  const planned = filmedValue(found, "cameras") ?? [];
  const cameras = planned.length > 0 ? structuredClone(planned) : [{ name: "", lenses: [] }];
  const silent = filmedValue(found, "sync") === "mos";
  return filled({
    id: newId(),
    shotId: shot.id,
    scene: sceneNumber(project, project.scenes.indexOf(scene)),
    name: shotIdLabel(project, sceneIndex, shotIndex),
    number: Math.max(0, ...takesOf(project, shot.id).map((take) => take.number ?? 0)) + 1,
    ...when(project, dayId, today),
    ...(silent ? {} : soundRolling(project)),
    cameras: rolling(project, cameras),
    values: filled(Object.fromEntries(COPIED.map((field) => [field, structuredClone(filmedValue(found, field))]))),
  });
}

/** Sound with no picture: room tone, or a wild line. */
export const nextSound = (project: Project, scene: string | undefined, dayId: string | undefined, today: string): Take => ({
  ...filled({ id: newId(), scene, ...when(project, dayId, today), ...soundRolling(project) }),
  name: "Room tone",
  cameras: [],
  values: {},
});

export const addTake =
  (take: Take): Edit =>
  (project) => ({ ...project, takes: [...(project.takes ?? []), take] });

export const updateTake =
  (id: string, recipe: (take: Take) => Take): Edit =>
  (project) => {
    const takes = project.takes?.map((take) => (take.id === id ? recipe(take) : take));
    return takes?.some((take, i) => take !== project.takes![i]) ? { ...project, takes } : project;
  };

/** Changes some of a take. An empty value leaves it blank. */
export const setTake = (id: string, patch: Partial<Take>): Edit =>
  updateTake(id, (take) => {
    const { name, cameras, values, ...rest } = { ...take, ...patch };
    return { ...filled(rest), name, cameras, values };
  });

export const deleteTake =
  (id: string): Edit =>
  (project) => {
    const takes = project.takes?.filter((take) => take.id !== id);
    if (!takes || takes.length === project.takes!.length) return project;
    if (takes.length > 0) return { ...project, takes };
    const { takes: _none, ...rest } = project;
    return rest;
  };

/* ---------- lengths ---------- */

const two = (n: number) => String(n).padStart(2, "0");

/** Seconds as 1:17, or 1:02:03 past an hour. */
export function formatLength(seconds: number | undefined): string {
  if (seconds === undefined) return "";
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** "1:17", "77" or "1m 17s" as seconds. Undefined for anything else. */
export function parseLength(text: string): number | undefined {
  const typed = text.trim().toLowerCase();
  if (/^\d+(:[0-5]?\d){0,2}$/.test(typed)) return typed.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  const parts = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s(?:ec)?)?$/.exec(typed);
  return typed && parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : undefined;
}

/* ---------- what is shot on a day, in order ---------- */

export type SetRow = {
  kind: "block" | "setup" | "shot";
  id: string;
  name: string;
  about: string;
  color?: string;
  /** Minutes after midnight, as planned. Rows under a setup have none. */
  start?: number;
  shot?: Shot;
  /** The shots of a setup's row. */
  shots?: Shot[];
  inSetup?: boolean;
};

/** A day's setups with their shots under them, loose shots and time blocks. Without a day: what is on none. */
export function setRows(project: Project, dayId: string | undefined): SetRow[] {
  if (!dayId) {
    return listOutline(project, "", { unplaced: true }).flatMap(({ scene, setups, loose }): SetRow[] => {
      const shotRow = ({ shot, id: name }: ListedShot): SetRow => ({ kind: "shot", id: shot.id, name, about: shotText(shot), color: shot.color, shot });
      return [
        ...setups.flatMap(({ setup, shots }): SetRow[] => [
          { kind: "setup", id: setup.id, name: setup.name, about: setup.description ?? "", color: setupColor(project, scene, setup), shots: shots.map(({ shot }) => shot) },
          ...shots.map((item) => ({ ...shotRow(item), inSetup: true })),
        ]),
        ...loose.map(shotRow),
      ];
    });
  }
  const timed = fieldOn(project, "estimatedMinutes");
  const plan = dayPlans(project).find(({ day }) => day.id === dayId);
  return (plan?.rows ?? []).flatMap(({ id, items, scene, sceneIndex, setup, shots, block, start: at }): SetRow[] => {
    const start = timed ? at : undefined;
    if (block) return [{ kind: "block", id, name: blockName(block), about: "", start }];
    const shotRow = (shot: Shot, i: number): SetRow => ({ kind: "shot", id: itemId(items[i]!), name: shotIdLabel(project, sceneIndex, scene!.shots.indexOf(shot)), about: shotText(shot), color: shot.color, shot });
    if (!setup) return shots.map((shot, i) => ({ ...shotRow(shot, i), start }));
    // Parts of one setup are rows of their own, so each goes by its first item.
    return [{ kind: "setup", id: `setup:${id}`, name: setup.name, about: setup.description ?? "", color: setupColor(project, scene!, setup), start, shots }, ...shots.map((shot, i) => ({ ...shotRow(shot, i), inSetup: true }))];
  });
}

export const isDone = (shot: Shot): boolean => shot.status === "shot" || shot.status === "cut";

/** The first shot still to film, or the first there is. */
export const firstToFilm = (shots: Shot[]): Shot | undefined => shots.find((shot) => !isDone(shot)) ?? shots[0];

const shotsIn = (rows: SetRow[]): Shot[] => rows.flatMap((row) => row.shot ?? []);

/** The day a shot is up on: the one asked for while it is on that, or else its last. */
export function dayOn(project: Project, shotId: string, dayId?: string | null): string | undefined {
  const days = daysOf(project, [shotId]);
  return (days.find((day) => day.id === dayId) ?? days.at(-1))?.id;
}

/** The day to open on: the first with something left to film that has no later day, or the last. Undefined when nothing is on a day. */
export function openDay(project: Project): string | undefined {
  const days = (project.days ?? []).filter((day) => shotsIn(setRows(project, day.id)).length > 0);
  return (days.find((day) => shotsIn(setRows(project, day.id)).some((shot) => !isDone(shot) && dayOn(project, shot.id) === day.id)) ?? days.at(-1))?.id;
}

export const firstOn = (project: Project, dayId: string | undefined): Shot | undefined => firstToFilm(shotsIn(setRows(project, dayId)));

/** The next shot still to film after one on a day, or else one that was passed over. */
export function nextToFilm(project: Project, shotId: string, dayId = dayOn(project, shotId)): Shot | undefined {
  const shots = shotsIn(setRows(project, dayId));
  const at = shots.findIndex((shot) => shot.id === shotId);
  return [...shots.slice(at + 1), ...shots.slice(0, at)].find((shot) => shot.id !== shotId && !isDone(shot));
}

/** Adds a shot nobody planned to the scene and setup of another, right after it that day. */
export const addUnplanned =
  (shot: Shot, after: FoundShot, dayId?: string): Edit =>
  (project) => {
    const { setupId, setupCamera } = after.shot;
    const added: Shot = { ...shot, unplanned: true, ...(setupId && { setupId }), ...(setupCamera !== undefined && { setupCamera }) };
    const next = { ...project, scenes: project.scenes.map((scene) => (scene.id === after.scene.id ? { ...scene, shots: [...scene.shots, added] } : scene)) };
    const day = dayOn(project, after.shot.id, dayId);
    const place = everyTime(project, [after.shot.id]).map((id) => placeOf(project, id)!).find((one) => one.day.id === day);
    if (!place) return next;
    const [below] = place.day.items.slice(place.index + 1);
    return putOnDay([shot.id], place.day.id, below && itemId(below))(next);
  };
