/**
 * Reads the shooting days of a project file, and turns the dates of older
 * projects into days.
 *
 * What a day or an item has that this app doesn't know is kept as it is, so a
 * schedule made in a newer copy of the app comes through whole.
 */
import { byDate, isBlock, isClockTime, itemId, namedOnce, placeOf, sceneItems, setupItems, targetOf } from "../model/schedule";
import { newId } from "../lib/ids";
import { setupOf, shotsOf } from "../model/setups";
import type { DayCast, DayItem, Project, Scene, ShootDay, Shot } from "../model/types";
import { type Raw, Skip, isRecord, need, nonEmpty, num, optString } from "./readValues";

function readItem(raw: unknown): DayItem {
  if (!isRecord(raw)) throw new Skip("it is not a record");
  if (nonEmpty(raw.shotId) || nonEmpty(raw.setupId) || nonEmpty(raw.sceneId)) {
    const { minutes, ...item } = raw;
    const own = num(minutes);
    return (own !== undefined && own >= 0 ? { ...item, minutes: own } : item) as DayItem;
  }
  return { ...raw, id: need(nonEmpty(raw.id), "it has no id"), reason: optString(raw.reason) ?? "", minutes: Math.max(0, num(raw.minutes) ?? 0) };
}

/** Each person once, with what of theirs can be read. */
function readCast(raw: unknown): DayCast[] {
  const cast = new Map<string, DayCast>();
  for (const one of Array.isArray(raw) ? raw : []) {
    const name = isRecord(one) ? nonEmpty(one.name)?.trim() : undefined;
    if (!isRecord(one) || !name || cast.has(name.toLowerCase())) continue;
    const { name: _name, call, on, ...rest } = one;
    cast.set(name.toLowerCase(), { ...rest, name, ...(nonEmpty(call) && isClockTime(call as string) ? { call: call as string } : {}), ...(typeof on === "boolean" ? { on } : {}) });
  }
  return [...cast.values()];
}

/** The day's values. A date, call time or note that isn't text is dropped, as anywhere else. */
function readDay(raw: Raw, id: string): ShootDay {
  const { date, call, cast, notes, ...rest } = raw;
  const day: ShootDay = { ...rest, id, items: [] };
  if (nonEmpty(date)) day.date = date as string;
  if (nonEmpty(call) && isClockTime(call as string)) day.call = call as string;
  const people = readCast(cast);
  if (people.length > 0) day.cast = people;
  if (nonEmpty(notes)) day.notes = notes as string;
  return day;
}

/** The days of a file. What an item stands for is in the project, and is there again only with an id of its own. */
export function readDays(raw: unknown, scenes: Scene[], notices: string[]): ShootDay[] {
  const shotIds = new Set(scenes.flatMap((scene) => scene.shots.map((shot) => shot.id)));
  const standFor = new Map<string, string[]>();
  for (const scene of scenes) {
    standFor.set(scene.id, sceneItems(scene));
    for (const setup of scene.setups ?? []) standFor.set(setup.id, setupItems(scene, setup));
    for (const shot of scene.shots) standFor.set(shot.id, [shot.id]);
  }
  const seen = new Set<string>();
  const days: ShootDay[] = [];
  (Array.isArray(raw) ? raw : []).forEach((rawDay, index) => {
    const id = isRecord(rawDay) ? nonEmpty(rawDay.id) : undefined;
    if (!isRecord(rawDay) || !id || days.some((day) => day.id === id)) {
      notices.push(`Skipped shooting day ${index + 1}: it has no id of its own.`);
      return;
    }
    const day = readDay(rawDay, id);
    (Array.isArray(rawDay.items) ? rawDay.items : []).forEach((rawItem, at) => {
      try {
        const item = readItem(rawItem);
        // A setup or scene that has shots is on the day as those shots.
        const ids = isBlock(item) ? [item.id] : need(standFor.get(targetOf(item)), "what it stands for is not in the project");
        if (!isBlock(item) && nonEmpty(item.id) && !seen.has(item.id!)) {
          seen.add(item.id!);
          const { shotId: _shot, setupId: _setup, sceneId: _scene, minutes: _minutes, ...rest } = item as Raw;
          day.items.push(...ids.map((one): DayItem => (one === targetOf(item) ? item : { ...rest, ...(shotIds.has(one) ? { shotId: one } : { setupId: one }), id: newId() })));
          return;
        }
        const free = ids.filter((one) => !seen.has(one));
        if (free.length === 0) throw new Skip("it is on a day already");
        const withScene = !isBlock(item) && item.withScene ? { withScene: true as const } : {};
        for (const one of free) {
          seen.add(one);
          day.items.push(one === itemId(item) ? item : { ...(shotIds.has(one) ? { shotId: one } : { setupId: one }), ...withScene });
        }
      } catch (error) {
        if (!(error instanceof Skip)) throw error;
        notices.push(`Skipped item ${at + 1} of shooting day ${index + 1}: ${error.message}.`);
      }
    });
    days.push(day);
  });
  return namedOnce(days.sort((a, b) => byDate(a.date, b.date)));
}

/* ---------- older projects ---------- */

/** Before days there was a date on scenes, setups and shots, an order for the setups, and one time a day starts. */
export type Dated = { date?: string };
export type OldProject = Project & { setupOrder?: string[]; dayStart?: string };

const dateOf = (on: object): string | undefined => (on as Dated).date?.trim() || undefined;

function withoutDate<T extends object>(on: T): T {
  const { date: _old, ...rest } = on as T & Dated;
  return "date" in on ? (rest as T) : on;
}

function undatedShot(shot: Shot): Shot {
  if (!shot.own || !("date" in shot.own)) return shot;
  const { own, ...rest } = shot;
  const kept = withoutDate(own);
  return Object.keys(kept).length > 0 ? { ...rest, own: kept } : rest;
}

const undatedScene = (scene: Scene): Scene => ({
  ...scene,
  defaults: withoutDate(scene.defaults),
  ...(scene.setups ? { setups: scene.setups.map((setup) => ({ ...setup, defaults: withoutDate(setup.defaults) })) } : {}),
  shots: scene.shots.map(undatedShot),
});

/** Something to put on a day: its date ("" was cleared by hand), and its setup when it has one. */
type Placed = { item: DayItem; date?: string; setupId?: string };

/** A scene's shots in script order, with those of a setup together, in the order the setups are listed. */
function placedOf(scene: Scene): Placed[] {
  const sceneDate = dateOf(scene.defaults);
  const loose = scene.shots.map((shot, at) => ({ shot, at })).filter(({ shot }) => !setupOf(scene, shot));
  const shotItem = (shot: Shot, date: string | undefined, setupId?: string): Placed => {
    const own = shot.own ?? {};
    return { item: { shotId: shot.id }, date: dateOf(own) ?? ("date" in own && date ? "" : date), setupId };
  };
  const out: Placed[] = [];
  for (const setup of scene.setups ?? []) {
    const date = dateOf(setup.defaults) ?? sceneDate;
    const shots = shotsOf(scene, setup.id);
    const first = scene.shots.indexOf(shots[0]!);
    while (loose.length > 0 && loose[0]!.at < first) out.push(shotItem(loose.shift()!.shot, sceneDate));
    out.push(...(shots.length > 0 ? shots.map((shot) => shotItem(shot, date, setup.id)) : [{ item: { setupId: setup.id }, date, setupId: setup.id }]));
  }
  out.push(...loose.map(({ shot }) => shotItem(shot, sceneDate)));
  return out.length > 0 ? out : [{ item: { sceneId: scene.id }, date: sceneDate }];
}

/**
 * Turns the dates of an older project into days. Each date becomes one, with its
 * shots in the shooting order and then in script order. Setups that were put in
 * an order but have no date go on a day without one. Opening the same file twice
 * gives the same days.
 */
export function datesToDays(old: OldProject): Project {
  const { setupOrder = [], dayStart, ...project } = old;
  const rank = new Map(setupOrder.map((id, i) => [id, i]));
  const placeIn = ({ setupId }: Placed) => rank.get(setupId ?? "") ?? setupOrder.length;
  const placed = project.scenes.flatMap(placedOf).filter(({ item }) => !placeOf(project, itemId(item))).sort((a, b) => placeIn(a) - placeIn(b));

  const days = (project.days ?? []).map((day) => ({ ...day, items: [...day.items] }));
  const dayOn = (date: string): ShootDay => {
    let day = days.find((one) => (one.date ?? "") === date);
    if (!day) days.push((day = { id: date ? `day-${date}` : "day-no-date", ...(date ? { date } : {}), ...(dayStart ? { call: dayStart } : {}), items: [] }));
    return day;
  };
  for (const { item, date } of placed) if (date) dayOn(date).items.push(item);
  // A date that every shot under it replaced is still a day.
  for (const on of project.scenes.flatMap((scene) => [scene.defaults, ...(scene.setups ?? []).map((setup) => setup.defaults)])) if (dateOf(on)) dayOn(dateOf(on)!);
  // With a start time and nothing else, all setups were on one day.
  const all = days.length === 0 && !!dayStart;
  for (const one of placed) if (one.date === undefined && one.setupId && (all || rank.has(one.setupId))) dayOn("").items.push(one.item);
  if (all) dayOn("");

  if (days.length === 0) return project;
  return { ...project, scenes: project.scenes.map(undatedScene), days: days.sort((a, b) => byDate(a.date, b.date)) };
}
