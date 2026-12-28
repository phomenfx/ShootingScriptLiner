/**
 * Reads the takes of a project file, and what was typed on set for a shot.
 * What a take has that this app doesn't know is kept as it is, and so is a take
 * of a shot that is gone: it is still on a card somewhere.
 */
import type { OnSetValues, Take, TakeCamera } from "../model/types";
import { readCameras } from "./readScenes";
import { isRecord, nonEmpty, num, optString, readMarkOwn, stringList } from "./readValues";

export function readOnSet(raw: unknown): OnSetValues | undefined {
  if (!isRecord(raw)) return undefined;
  const { print: _p, date: _d, setup: _s, tags: _t, indicator: _i, location: _l, time: _m, ...values } = readMarkOwn(raw) ?? {};
  const continuity = optString(raw.continuity);
  const own: OnSetValues = { ...values, ...(continuity !== undefined ? { continuity } : {}) };
  return Object.keys(own).length > 0 ? own : undefined;
}

function readTakeCameras(raw: unknown): TakeCamera[] {
  const rows = Array.isArray(raw) ? raw.filter(isRecord) : [];
  return (readCameras(rows) ?? []).map((camera, i) => {
    const [roll, clip] = [nonEmpty(rows[i]!.roll), nonEmpty(rows[i]!.clip)];
    return { ...camera, ...(roll ? { roll } : {}), ...(clip ? { clip } : {}) };
  });
}

export function readTakes(raw: unknown, notices: string[]): Take[] {
  const takes: Take[] = [];
  const seen = new Set<string>();
  (Array.isArray(raw) ? raw : []).forEach((rawTake, index) => {
    const id = isRecord(rawTake) ? nonEmpty(rawTake.id) : undefined;
    if (!isRecord(rawTake) || !id || seen.has(id)) {
      notices.push(`Skipped take ${index + 1}: it has no id of its own.`);
      return;
    }
    seen.add(id);
    const { shotId, scene, dayId, date, rating, note, soundRoll, soundFile, number, seconds, issues, ...rest } = rawTake;
    const take: Take = { ...rest, id, name: optString(rawTake.name) ?? "", cameras: readTakeCameras(rawTake.cameras), values: readOnSet(rawTake.values) ?? {} };
    for (const [key, value] of Object.entries({ shotId, scene, dayId, date, rating, note, soundRoll, soundFile })) {
      const text = nonEmpty(value);
      if (text) take[key as "note"] = text;
    }
    for (const [key, value] of Object.entries({ number, seconds })) {
      const amount = num(value);
      if (amount !== undefined && amount >= 0) take[key as "seconds"] = amount;
    }
    const tags = stringList(issues);
    if (tags?.length) take.issues = tags;
    takes.push(take);
  });
  return takes;
}
