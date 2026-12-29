/*
 * Who is needed on a shooting day: the cast of its shots, and who was added by
 * hand. Each comes when the day starts unless they have a call time of their own.
 */
import { updateShot, type Edit } from "./edits";
import { clockMinutes, DAY_START, dayPlans, itemId, shotRows, updateDay, type DayPlan, type DayRow } from "./schedule";
import type { DayCast, ShootDay, Shot } from "./types";

export type CastCall = { name: string; call: string; /** The call time is theirs, not the day's. */ own: boolean };

const key = (name: string) => name.trim().toLowerCase();
const inShots = (row: DayRow): string[] => filmedShots(row).flatMap((shot) => shot.cast ?? []);

/** The shots of a row that aren't cut. */
export const filmedShots = ({ shots }: DayRow): Shot[] => shots.filter((shot) => shot.status !== "cut");

/** Everyone on a day, in the order they are first needed, then those only added by hand. */
export function dayCast({ day, rows }: DayPlan): CastCall[] {
  const set = new Map((day.cast ?? []).map((one) => [key(one.name), one]));
  const names = new Map<string, string>();
  for (const name of [...rows.flatMap(inShots), ...(day.cast ?? []).flatMap((one) => (one.on ? [one.name] : []))]) {
    if (key(name) && !names.has(key(name)) && set.get(key(name))?.on !== false) names.set(key(name), name.trim());
  }
  return [...names].map(([id, name]) => {
    const call = set.get(id)?.call;
    return { name, call: call ?? day.call ?? DAY_START, own: call !== undefined };
  });
}

/** What someone does during a row: is in it, or waits between their call time and their last shot. */
export type CastTime = "in" | "waits" | undefined;

/** For each of the cast, what they do during a row of the day. */
export function castTimes({ rows }: DayPlan, cast: CastCall[], timed: boolean): (row: DayRow) => CastTime[] {
  const steps = rows.flatMap((row) => (row.setup && row.shots.length > 0 ? shotRows(row) : [row]));
  const at = new Map(steps.map((step, i) => [itemId(step.items[0]!), i]));
  const spans = cast.map(({ name, call }) => {
    const on = steps.map((step) => inShots(step).some((one) => key(one) === key(name)));
    const comes = timed ? steps.findIndex(({ start, minutes = 0 }) => start >= clockMinutes(call) || start + minutes > clockMinutes(call)) : 0;
    const first = on.indexOf(true);
    return { on, from: comes < 0 ? first : Math.min(comes, first), to: on.lastIndexOf(true) };
  });
  return (row) => {
    const own = row.items.map((item) => at.get(itemId(item))!);
    return spans.map(({ on, from, to }) => (own.some((i) => on[i]) ? "in" : own.some((i) => i >= from && i <= to) ? "waits" : undefined));
  };
}

/* ---------- edits ---------- */

/** Changes what a day says of someone. With nothing but a name it says nothing. */
const setCast = (dayId: string, name: string, recipe: (one: DayCast) => DayCast): Edit =>
  updateDay(dayId, (day) => {
    const { cast = [], ...rest } = day;
    const found = cast.findIndex((one) => key(one.name) === key(name));
    const next = recipe(cast[found] ?? { name: name.trim() });
    const said = next.call !== undefined || next.on !== undefined ? [next] : [];
    const all = found < 0 ? [...cast, ...said] : cast.flatMap((one, i) => (i === found ? said : [one]));
    return all.length > 0 ? { ...rest, cast: all } : (rest as ShootDay);
  });

/** Gives someone a call time of their own. Without one they follow the day's. */
export const setCastCall = (dayId: string, name: string, call: string | undefined): Edit =>
  setCast(dayId, name, ({ call: _before, ...one }) => (call ? { ...one, call } : one));

/** Puts someone on a day, also when none of its shots has them. */
export const addCast = (dayId: string, name: string): Edit => setCast(dayId, name, (one) => ({ ...one, on: true }));

/** Leaves someone out of a day, even when a shot has them. */
export const removeCast = (dayId: string, name: string): Edit => setCast(dayId, name, ({ name: known }) => ({ name: known, on: false }));

/** Puts someone in every shot of a row, or takes them out of all of them. They stay on the day until they are removed from it. */
export const setCastIn =
  (dayId: string, name: string, row: DayRow, needed: boolean): Edit =>
  (project) => {
    const next = filmedShots(row).reduce(
      (p, shot) =>
        updateShot(shot.id, ({ cast: before = [], ...rest }) => {
          const others = before.filter((one) => key(one) !== key(name));
          const cast = !needed ? others : others.length < before.length ? before : [...before, name];
          return cast.length > 0 ? { ...rest, cast } : rest;
        })(p),
      project
    );
    const plan = dayPlans(next).find(({ day }) => day.id === dayId);
    return !plan || dayCast(plan).some((one) => key(one.name) === key(name)) ? next : addCast(dayId, name)(next);
  };
