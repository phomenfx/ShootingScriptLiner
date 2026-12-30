/*
 * The schedule: shooting days, each with what is shot on it in order. The order
 * is kept shot by shot, and setups are neighbors taken together, so anything
 * that shows an order reads it here. Start times are worked out, never saved.
 */
import { ALL_LEVELS, type Level } from "./levels";
import { dayAfter, formatExcelDate } from "../lib/dateFormat";
import { newId } from "../lib/ids";
import type { Edit } from "./edits";
import { setupOf, setupsInScript, shotsOf, type FoundSetup } from "./setups";
import type { DayItem, Project, Scene, Setup, ShootDay, Shot, TimeBlock } from "./types";

/** When a day starts until it says otherwise. */
export const DAY_START = "08:00";
/** Lunch, until the project has its own (Settings > Shoot days). */
export const LUNCH = { at: "12:30", minutes: 30 };

/** How long a new time block is. */
const BLOCK_MINUTES = 30;

/* ---------- lookups ---------- */

/** What an item stands for: the id of its shot, setup or scene, or its own. */
export const targetOf = (item: DayItem): string => ("shotId" in item ? item.shotId : "setupId" in item ? item.setupId : "sceneId" in item ? item.sceneId : item.id);

/** What an item goes by: what it stands for, or an id of its own when that is on the schedule more than once. */
export const itemId = (item: DayItem): string => item.id ?? targetOf(item);

/** Why time is set aside, or what it is until that is typed. */
export const blockName = (block: TimeBlock): string => block.reason || "Time block";

export const isBlock = (item: DayItem): item is TimeBlock => !("shotId" in item || "setupId" in item || "sceneId" in item);

const isWithScene = (item: DayItem) => !isBlock(item) && !!item.withScene;

export type DayPlace = { day: ShootDay; dayIndex: number; index: number };

type Places = { /** By what each item goes by. */ at: Map<string, DayPlace>; /** The items of each thing, by its id, in order. */ times: Map<string, string[]> };

const placesOf = new WeakMap<ShootDay[], Places>();

/** Where everything on the schedule is. */
function dayPlaces(project: Project): Places {
  const days = project.days ?? [];
  let places = placesOf.get(days);
  if (!places) {
    places = { at: new Map(), times: new Map() };
    for (const [dayIndex, day] of days.entries())
      for (const [index, item] of day.items.entries()) {
        const target = targetOf(item);
        places.at.set(itemId(item), { day, dayIndex, index });
        places.times.set(target, [...(places.times.get(target) ?? []), itemId(item)]);
      }
    placesOf.set(days, places);
  }
  return places;
}

/** Where an item is on the schedule, or the first place a shot, or a setup or scene with no shots, was given. */
export const placeOf = (project: Project, id: string): DayPlace | undefined => dayPlaces(project).at.get(id);

/** Every item that stands for some shots, setups or scenes, in order. */
export const everyTime = (project: Project, ids: string[]): string[] => ids.flatMap((id) => dayPlaces(project).times.get(id) ?? []);

/** What stands for a setup on the schedule: its shots, or itself while it has none. */
export function setupItems(scene: Scene, setup: Setup): string[] {
  const shots = shotsOf(scene, setup.id);
  return shots.length > 0 ? shots.map((shot) => shot.id) : [setup.id];
}

/** What stands for a scene: its shots, those of a setup together, and its setups that have none. Itself while it has neither. */
export function sceneItems(scene: Scene): string[] {
  const shots = scene.shots.flatMap((shot) => {
    const setup = setupOf(scene, shot);
    return setup ? setupItems(scene, setup) : [shot.id];
  });
  const ids = [...new Set([...shots, ...(scene.setups ?? []).flatMap((setup) => setupItems(scene, setup))])];
  return ids.length > 0 ? ids : [scene.id];
}

/** The days some shots, setups or scenes are on, in order. */
export function daysOf(project: Project, ids: string[]): ShootDay[] {
  const at = new Set(everyTime(project, ids).map((id) => placeOf(project, id)!.dayIndex));
  return (project.days ?? []).filter((_, i) => at.has(i));
}

/** Whether text is a time of day, as "07:30". */
export const isClockTime = (text: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** Days run by date, and those with no date come last. */
export const byDate = (a: string | undefined, b: string | undefined): number => (!a ? (b ? 1 : 0) : !b ? -1 : a.localeCompare(b));

/* ---------- names ---------- */

export const dayName = (project: Project, day: ShootDay) => `Day ${(project.days ?? []).findIndex((one) => one.id === day.id) + 1}`;

/** A day where only its date is wanted, such as a table cell: its date, or "Day 3" while it has none. */
export const dayText = (project: Project, day: ShootDay | undefined): string => (day ? (day.date ?? dayName(project, day)) : "");

/** The same for every day a shot, setup or scene is on. */
export const daysText = (project: Project, id: string): string => daysOf(project, [id]).map((day) => dayText(project, day)).join("; ");

/** A day's name, with its date in some form: "Day 3, Mar 17". */
export function dayTitle(project: Project, day: ShootDay, formatDate: (iso: string) => string = shortDate): string {
  return [dayName(project, day), day.date && (formatDate(day.date) || day.date)].filter(Boolean).join(", ");
}

/** Which days some shots, setups or scenes are on, in few words: "Day 3", "Days 2, 3", "Day 3, 1 left" or "No day". */
export function whichDays(project: Project, ids: string[]): string {
  const days = daysOf(project, ids).map((day) => project.days!.indexOf(day) + 1);
  if (days.length === 0) return "No day";
  const left = ids.filter((id) => !placeOf(project, id)).length;
  return `${days.length > 1 ? "Days" : "Day"} ${days.join(", ")}${left > 0 ? `, ${left} left` : ""}`;
}

/** "Mar 17", or "" for a date that isn't one. */
const shortDate = (iso: string) => formatExcelDate(iso, "mmm d");

/* ---------- rows ---------- */

/** What is shot together on a day: neighbors of one setup, one shot without a setup, or a time block. Or a scene put there as one, which holds rows. */
export type DayRow = {
  /** The id of its first item. A scene's row, and a shot's under its setup, say so before it. */
  id: string;
  items: DayItem[];
  scene?: Scene;
  sceneIndex: number;
  setup?: Setup;
  shots: Shot[];
  block?: TimeBlock;
  /** Its setup has other shots somewhere else, or on no day. */
  part: boolean;
  minutes?: number;
  /** Minutes after midnight. */
  start: number;
  /** For one shot shown under its setup: the setup's row. */
  parent?: DayRow;
  /** For a scene: its rows that follow each other, with the time blocks between them. Those are not among its items. Empty while it has no shots or setups. */
  rows?: DayRow[];
  /** It is one of those rows. */
  inScene?: true;
  /** A shot of a setup that shows without the setup's row. */
  flat?: true;
  /** Nothing of what is in it is listed. */
  closed?: true;
};

export type DayPlan = {
  day: ShootDay;
  rows: DayRow[];
  /** The same, with the rows of each scene that was put there as one in a row of the scene. */
  parts: DayRow[];
  /** When the last of it is done, in minutes after midnight. */
  end: number;
  /** Minutes without the time blocks. */
  shooting: number;
};

/** Shares minutes out by weight, or evenly when nothing weighs anything, in whole minutes. */
export function shareOut(minutes: number, weights: number[]): number[] {
  const parts = weights.some((weight) => weight > 0) ? weights : weights.map(() => 1);
  const total = parts.reduce((sum, part) => sum + part, 0);
  let before = 0;
  return parts.map((part) => {
    const from = Math.round((minutes * before) / total);
    before += part;
    return Math.round((minutes * before) / total) - from;
  });
}

/**
 * Each shot's time in its setup. The setup's own time is shared out by the
 * shots' estimates, or evenly when they have none, in whole minutes.
 */
export function shotTimes(scene: Scene, setup: Setup): Map<string, number | undefined> {
  const shots = shotsOf(scene, setup.id);
  const { minutes } = setup;
  if (minutes === undefined) return new Map(shots.map((shot) => [shot.id, shot.estimatedMinutes]));
  const shares = shareOut(minutes, shots.map((shot) => shot.estimatedMinutes ?? 0));
  return new Map(shots.map((shot, i) => [shot.id, shares[i]]));
}

/** How long an item takes when that isn't what its shot or setup says. */
const ownMinutes = (item: DayItem): number | undefined => (isBlock(item) ? undefined : item.minutes);

/** Whether a row's time is its own to set: it is on the schedule again, such as a pickup, or has kept a time from when it was. */
export const isAgain = (row: DayRow): boolean => !row.rows && row.items.some((item) => !isBlock(item) && (item.id !== undefined || item.minutes !== undefined));

/** Whether such a row still takes as long as the first time. */
export const takesFirstTime = (row: DayRow): boolean => row.items.every((item) => ownMinutes(item) === undefined);

const added = (times: (number | undefined)[]): number | undefined => (times.some((time) => time !== undefined) ? times.reduce<number>((sum, time) => sum + (time ?? 0), 0) : undefined);

export function clockMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return hours * 60 + minutes;
}

const [SCENE_ROW, SHOT_ROW, RUN_ROW] = ["scene:", "shot:", "run:"];

/** Puts neighbors that came with their scene in a row of it. One alone needs none. */
function inScenes(rows: DayRow[]): DayRow[] {
  const groups: { scene?: Scene; rows: DayRow[] }[] = [];
  let blocks: DayRow[] = [];
  for (const row of rows) {
    if (row.block) {
      blocks.push(row);
      continue;
    }
    const scene = row.items.some(isWithScene) ? row.scene : undefined;
    const last = groups.at(-1);
    if (scene && last?.scene === scene) last.rows.push(...blocks, row);
    else groups.push({ rows: blocks }, { scene, rows: [row] });
    blocks = [];
  }
  return [
    ...groups.flatMap((group) => {
      if (!group.scene || group.rows.length < 2) return group.rows;
      for (const row of group.rows) if (!row.block) row.inScene = true;
      return [sceneRow(group.scene, group.rows)];
    }),
    ...blocks,
  ];
}

/** Every scene as one row, for as long as nothing else comes between. */
function sceneRuns(rows: DayRow[], closed: boolean): DayRow[] {
  const runs: { scene?: Scene; rows: DayRow[] }[] = [];
  for (const row of rows) {
    const last = runs.at(-1);
    if (row.scene && last?.scene === row.scene) last.rows.push(row);
    else runs.push({ scene: row.scene, rows: [row] });
  }
  return runs.flatMap((run) => (run.scene ? [{ ...sceneRow(run.scene, run.rows), id: RUN_ROW + itemId(run.rows[0]!.items[0]!), ...(closed && { closed: true as const }) }] : run.rows));
}

/**
 * A day's rows with only some levels listed. Everything on the day stays in
 * some row, so a shot without a setup is there when only setups are. With all
 * levels, a scene has a row where it was put as one. Otherwise each one does.
 */
export function dayTree(plan: DayPlan, levels: Level[]): DayRow[] {
  const [scenes, setups, shots] = ALL_LEVELS.map((level) => levels.includes(level));
  if (scenes && setups && shots) return plan.parts;
  if (!setups && !shots) return sceneRuns(plan.rows, true);
  const rows = plan.rows.flatMap((row): DayRow[] => {
    if (!setups && row.setup && row.shots.length > 0) return shotRows(row).map((shot) => ({ ...shot, flat: true, ...(scenes && { inScene: true }) }));
    const { inScene: _before, ...own } = row;
    return [{ ...own, ...(!shots && { closed: true }), ...(scenes && !row.block && { inScene: true }) }];
  });
  return scenes ? sceneRuns(rows, false) : rows;
}

function sceneRow(scene: Scene, rows: DayRow[]): DayRow {
  const [first] = rows as [DayRow];
  const own = rows.filter((row) => !row.block);
  return {
    id: SCENE_ROW + first.id,
    items: own.flatMap((row) => row.items),
    scene,
    sceneIndex: first.sceneIndex,
    shots: own.flatMap((row) => row.shots),
    part: false,
    minutes: added(own.map((row) => row.minutes)),
    start: first.start,
    rows,
  };
}

const plansOf = new WeakMap<Project, DayPlan[]>();

/** Every day as it is shot: what is taken together, how long it takes and when it starts. */
export function dayPlans(project: Project): DayPlan[] {
  const known = plansOf.get(project);
  if (known) return known;
  const homes = new Map<string, { scene: Scene; sceneIndex: number; setup?: Setup; shot?: Shot }>();
  project.scenes.forEach((scene, sceneIndex) => {
    homes.set(scene.id, { scene, sceneIndex });
    for (const setup of scene.setups ?? []) homes.set(setup.id, { scene, sceneIndex, setup });
    for (const shot of scene.shots) homes.set(shot.id, { scene, sceneIndex, shot, setup: setupOf(scene, shot) });
  });
  const times = new Map<string, Map<string, number | undefined>>();
  const timeOf = (scene: Scene, setup: Setup | undefined, shot: Shot) => {
    if (!setup) return shot.estimatedMinutes;
    if (!times.has(setup.id)) times.set(setup.id, shotTimes(scene, setup));
    return times.get(setup.id)!.get(shot.id);
  };

  const plans = (project.days ?? []).map((day): DayPlan => {
    const rows: DayRow[] = [];
    let end = clockMinutes(day.call ?? DAY_START);
    let shooting = 0;
    for (const item of day.items) {
      const home = homes.get(targetOf(item));
      const last = rows.at(-1);
      // A setup that is there twice in a row is two rows.
      if (home?.shot && home.setup && last?.setup === home.setup && last.shots.length > 0 && !last.shots.includes(home.shot)) {
        last.items.push(item);
        last.shots.push(home.shot);
      } else {
        rows.push({ id: itemId(item), items: [item], scene: home?.scene, sceneIndex: home?.sceneIndex ?? -1, setup: home?.setup, shots: home?.shot ? [home.shot] : [], block: isBlock(item) ? item : undefined, part: false, start: 0, ...("sceneId" in item && { rows: [] }) });
      }
    }
    for (const row of rows) {
      const { scene, setup, block } = row;
      row.minutes = block ? block.minutes : row.shots.length > 0 ? added(row.shots.map((shot, i) => ownMinutes(row.items[i]!) ?? timeOf(scene!, setup, shot))) : (ownMinutes(row.items[0]!) ?? setup?.minutes);
      row.part = !!setup && row.shots.length > 0 && row.shots.length < shotsOf(scene!, setup.id).length;
      row.start = end;
      end += row.minutes ?? 0;
      if (!block) shooting += row.minutes ?? 0;
    }
    return { day, rows, parts: inScenes(rows), end, shooting };
  });
  plansOf.set(project, plans);
  return plans;
}

/** The row an item is in, or the one with that id. */
export function rowOf(project: Project, id: string | null): DayRow | undefined {
  if (id?.startsWith(SCENE_ROW)) return dayPlans(project).flatMap(({ parts }) => parts).find((part) => part.id === id);
  if (id?.startsWith(RUN_ROW)) return dayPlans(project).flatMap(({ rows }) => sceneRuns(rows, true)).find((row) => row.id === id);
  if (id?.startsWith(SHOT_ROW)) {
    const setup = rowOf(project, id.slice(SHOT_ROW.length));
    return setup && shotRows(setup).find((row) => row.id === id);
  }
  const place = id ? placeOf(project, id) : undefined;
  return place && dayPlans(project)[place.dayIndex]!.rows.find((row) => row.items.some((item) => itemId(item) === id));
}

/** The shots of a setup's row, each as a row to show under it. */
export function shotRows({ setup, ...parent }: DayRow): DayRow[] {
  if (!setup) return [];
  const times = shotTimes(parent.scene!, setup);
  let next = parent.start;
  return parent.shots.map((shot, i) => {
    const [start, minutes] = [next, ownMinutes(parent.items[i]!) ?? times.get(shot.id)];
    next += minutes ?? 0;
    return { id: SHOT_ROW + itemId(parent.items[i]!), items: [parent.items[i]!], scene: parent.scene, sceneIndex: parent.sceneIndex, shots: [shot], part: false, minutes, start, parent: { setup, ...parent } };
  });
}

/* ---------- days ---------- */

/** The project with these days, in date order. With none it has no list at all. */
function withDays(project: Project, days: ShootDay[]): Project {
  if (days.length > 0) return { ...project, days: [...days].sort((a, b) => byDate(a.date, b.date)) };
  const { days: _none, ...rest } = project;
  return rest;
}

/** The next day to add: the day after the last one, starting at the project's usual time, else when the last one does. */
export function nextDay(project: Project): ShootDay {
  const dated = (project.days ?? []).filter((day) => day.date);
  const date = dayAfter(dated.at(-1)?.date ?? "");
  const call = project.settings.days?.call ?? project.days?.at(-1)?.call;
  return { id: newId(), ...(date ? { date } : {}), ...(call ? { call } : {}), items: [] };
}

export const addDay =
  (day: ShootDay): Edit =>
  (project) =>
    withDays(project, [...(project.days ?? []), day]);

/** Changes one day. A new date takes it to its place among the others. */
export const updateDay =
  (dayId: string, recipe: (day: ShootDay) => ShootDay): Edit =>
  (project) => {
    const days = (project.days ?? []).map((day) => (day.id === dayId ? recipe(day) : day));
    return days.some((day, i) => day !== project.days![i]) ? withDays(project, days) : project;
  };

/** Sets one value of a day. An empty one is left out. */
export const setDayValue = (dayId: string, field: "date" | "call" | "notes", value: string): Edit =>
  updateDay(dayId, (day) => {
    if ((day[field] ?? "") === value) return day;
    const { [field]: _before, ...rest } = day;
    return value ? { ...rest, [field]: value } : rest;
  });

/** Moves a day among the others. The dates stay in order, so the days between trade theirs. */
export const moveDay =
  (dayId: string, to: number): Edit =>
  (project) => {
    const before = project.days ?? [];
    const from = before.findIndex((day) => day.id === dayId);
    const at = Math.max(0, Math.min(before.length - 1, to));
    if (from < 0 || from === at) return project;
    const days = [...before];
    days.splice(at, 0, ...days.splice(from, 1));
    return withDays(project, days.map(({ date: _own, ...day }, i) => (before[i]!.date ? { ...day, date: before[i]!.date } : day)));
  };

/** Removes a day and its time blocks. Its shots stay in the project, and on the other days they are on. */
export const deleteDay =
  (dayId: string): Edit =>
  (project) =>
    project.days?.some((day) => day.id === dayId) ? withDays(project, namedOnce(project.days.filter((day) => day.id !== dayId))) : project;

/* ---------- items ---------- */

/** Of what is on the schedule more than once, one goes by what it stands for. When that one is gone the next takes its place. */
export function namedOnce(days: ShootDay[]): ShootDay[] {
  const named = new Set(days.flatMap((day) => day.items.filter((item) => itemId(item) === targetOf(item)).map(targetOf)));
  return days.map((day) => {
    if (day.items.every((item) => named.has(targetOf(item)))) return day;
    const items = day.items.map((item) => {
      if (isBlock(item) || named.has(targetOf(item))) return item;
      named.add(targetOf(item));
      const { id: _own, ...rest } = item;
      return rest;
    });
    return { ...day, items };
  });
}

/** The scene that is, or has, what an id is of. */
const sceneWith = (project: Project, id: string) =>
  project.scenes.find((scene) => scene.id === id || scene.setups?.some((setup) => setup.id === id) || scene.shots.some((shot) => shot.id === id));

/** The item for a shot, setup or scene. One already on a day is kept as it is. */
function itemFor(project: Project, id: string): DayItem | undefined {
  const place = placeOf(project, id);
  if (place) return place.day.items[place.index];
  const scene = sceneWith(project, id);
  if (!scene) return undefined;
  return scene.id === id ? { sceneId: id } : scene.setups?.some((setup) => setup.id === id) ? { setupId: id } : { shotId: id };
}

function markWithScene(item: DayItem, on: boolean): DayItem {
  if (isBlock(item) || !!item.withScene === on) return item;
  const { withScene: _before, ...rest } = item;
  return on ? { ...rest, withScene: true } : rest;
}

function withMinutes(item: DayItem, minutes: number | undefined): DayItem {
  if (isBlock(item) || item.minutes === minutes) return item;
  const { minutes: _before, ...rest } = item;
  return minutes === undefined ? rest : { ...rest, minutes };
}

/** Gives a row that is on the schedule again its own time, shared out among its shots. Without one it takes as long as the first time. */
export const setOwnMinutes =
  (row: DayRow, minutes: number | undefined): Edit =>
  (project) => {
    const place = placeOf(project, itemId(row.items[0]!));
    if (!place) return project;
    const now = row.setup && row.shots.length > 0 ? shotRows(row).map((one) => one.minutes ?? 0) : [row.minutes ?? 0];
    const shares = minutes === undefined ? [] : shareOut(minutes, now);
    const next = new Map(row.items.map((item, i) => [itemId(item), shares[i]]));
    return updateDay(place.day.id, (day) => ({ ...day, items: day.items.map((item) => (next.has(itemId(item)) ? withMinutes(item, next.get(itemId(item))) : item)) }))(project);
  };

/** Whether an item goes in its scene's row: right beside what is in it, or, when it was in it already, with only time blocks between. */
function joinsScene(project: Project, item: DayItem, above: DayItem[], below: DayItem[]): boolean {
  const scene = sceneWith(project, targetOf(item));
  return [[...above].reverse(), below].some((items) => {
    const next = isWithScene(item) ? items.find((one) => !isBlock(one)) : items[0];
    return !!next && isWithScene(next) && sceneWith(project, targetOf(next)) === scene;
  });
}

/**
 * Puts items on a day, before another item or at the end. They leave the day
 * they were on. As a scene, they show in a row of it; others only when they
 * land in one.
 */
export const putOnDay =
  (ids: string[], dayId: string, before?: string, asScene = false): Edit =>
  (project) =>
    placeItems(ids.flatMap((id) => itemFor(project, id) ?? []), dayId, before, asScene)(project);

/** Puts shots, setups or scenes on a day, and keeps them where they already are. */
export const addToDay =
  (ids: string[], dayId: string, before?: string, asScene = false): Edit =>
  (project) => {
    const again = (item: DayItem): DayItem => ({ ...withMinutes(markWithScene(item, false), undefined), id: newId() });
    const items = ids.flatMap((id) => itemFor(project, id) ?? []);
    return placeItems(items.map((item) => (placeOf(project, itemId(item)) ? again(item) : item)), dayId, before, asScene)(project);
  };

const placeItems =
  (items: DayItem[], dayId: string, before: string | undefined, asScene: boolean): Edit =>
  (project) => {
    const day = project.days?.find((one) => one.id === dayId);
    if (!day || items.length === 0) return project;
    const moving = new Set(items.map(itemId));
    const order = day.items.map(itemId);
    const next = before === undefined ? undefined : order.slice(order.indexOf(before)).find((id) => !moving.has(id));
    const days = project.days!.map((one) => {
      const kept = one.items.filter((item) => !moving.has(itemId(item)));
      if (one.id === dayId) {
        const at = next === undefined ? kept.length : kept.findIndex((item) => itemId(item) === next);
        const [above, below] = [kept.slice(0, at), kept.slice(at)];
        kept.splice(at, 0, ...items.map((item) => markWithScene(item, asScene || joinsScene(project, item, above, below))));
      }
      // What stays where it is stays as it was, unless its scene was put there.
      const stays = (item: DayItem, i: number) => item === one.items[i] || (!asScene && !!one.items[i] && itemId(item) === itemId(one.items[i]!));
      return kept.length === one.items.length && kept.every(stays) ? one : { ...one, items: kept };
    });
    return days.some((one, i) => one !== project.days![i]) ? { ...project, days } : project;
  };

/** Whether an item is earlier on the same day than another. */
export function isBefore(project: Project, id: string, other: string): boolean {
  const [from, to] = [placeOf(project, id), placeOf(project, other)];
  return !!from && from.dayIndex === to?.dayIndex && from.index < to.index;
}

/** Adds shots, setups or scenes before a row, and keeps them where they already are. */
export const addBefore =
  (ids: string[], rowId: string, asScene = false): Edit =>
  (project) => {
    const row = rowOf(project, rowId);
    if (!row) return project;
    const first = itemId(row.items[0]!);
    return addToDay(ids, placeOf(project, first)!.day.id, first, asScene)(project);
  };

/** Puts items where a row is: after it when they come from earlier that day, and else before it, unless told which. */
export const takePlaceOf =
  (ids: string[], rowId: string, after?: boolean, asScene = false): Edit =>
  (project) => {
    const row = rowOf(project, rowId);
    if (!row) return project;
    const [first, last] = [itemId(row.items[0]!), itemId(row.items.at(-1)!)];
    if (ids.includes(first)) return project;
    const { day, index } = placeOf(project, last)!;
    const next = day.items[index + 1];
    return putOnDay(ids, day.id, (after ?? isBefore(project, ids[0]!, first)) ? next && itemId(next) : first, asScene)(project);
  };

/** Takes items off their days. Shots, setups and scenes stay in the project, and wherever else they are; a time block is gone. */
export const takeOffDays =
  (ids: string[]): Edit =>
  (project) => {
    if (!ids.some((id) => placeOf(project, id))) return project;
    const leaving = new Set(ids);
    const days = project.days!.map((day) => (day.items.some((item) => leaving.has(itemId(item))) ? { ...day, items: day.items.filter((item) => !leaving.has(itemId(item))) } : day));
    return { ...project, days: namedOnce(days) };
  };

/** Sends shots, setups or a scene to one day, or to none, from everywhere they are. */
export const sendOnlyTo =
  (ids: string[], dayId: string | undefined, asScene = false): Edit =>
  (project) => {
    const kept = new Set(ids);
    return sendToDay(ids, dayId, asScene)(takeOffDays(everyTime(project, ids).filter((id) => !kept.has(id)))(project));
  };

/** Sends items to a day, or to none. Shots join the rest of their setup there, a scene goes where the first of it is, and others go last. */
export const sendToDay =
  (ids: string[], dayId: string | undefined, asScene = false): Edit =>
  (project) => {
    if (dayId === undefined) return takeOffDays(ids)(project);
    if (asScene) {
      const there = project.days?.find((day) => day.id === dayId)?.items.map(itemId).find((id) => ids.includes(id));
      return putOnDay(ids, dayId, there, true)(project);
    }
    return ids.reduce((p, id) => {
      if (placeOf(p, id)?.day.id === dayId) return p;
      return putOnDay([id], dayId, afterItsSetup(p, id, dayId))(p);
    }, project);
  };

/** What comes after the last shot of the same setup on a day. Undefined: it goes at the end. */
function afterItsSetup(project: Project, itsId: string, dayId: string): string | undefined {
  const day = project.days?.find((one) => one.id === dayId);
  const place = placeOf(project, itsId);
  const id = place ? targetOf(place.day.items[place.index]!) : itsId;
  const scene = project.scenes.find((one) => one.shots.some((shot) => shot.id === id));
  const setup = scene && setupOf(scene, scene.shots.find((shot) => shot.id === id)!);
  if (!day || !setup) return undefined;
  const mates = new Set(setupItems(scene, setup));
  const last = day.items.filter((item) => mates.has(targetOf(item))).at(-1);
  const next = last && day.items[day.items.indexOf(last) + 1];
  return next && itemId(next);
}

/**
 * Moves a row one step up or down its day, past the whole of what is next to
 * it. What is in a scene's row moves in that, and from its end out of it. Shots
 * under a setup move in that. `tree` is what is listed, when that isn't everything.
 */
export const moveRow =
  (id: string, by: -1 | 1, tree?: DayRow[]): Edit =>
  (project) => {
    const row = rowOf(project, id);
    if (!row) return project;
    const plan = dayPlans(project).find(({ rows }) => rows.some((one) => one.items.includes(row.items[0]!)))!;
    const beside = (rows: DayRow[], of = row) => rows[rows.findIndex((one) => one.items[0] === of.items[0]) + by];
    const parts = tree ?? plan.parts;
    const scene = parts.find((part) => !part.closed && part.rows?.some((one) => one.id === row.id));
    const inSetup = row.parent && !(scene?.rows ?? parts).some((one) => one.id === row.id);
    const there = inSetup ? beside(shotRows(rowOf(project, itemId(row.items[0]!))!)) : row.block && parts === plan.parts ? beside(plan.rows) : (scene && beside(scene.rows!)) ?? beside(parts, scene);
    return there ? takePlaceOf(row.items.map(itemId), there.id, by > 0, !!row.rows)(project) : project;
  };

/* ---------- time blocks ---------- */

export const createBlock = (reason = "", minutes = BLOCK_MINUTES): TimeBlock => ({ id: newId(), reason, minutes });

/** Adds a time block to a day, before an item or at the end. */
export const addBlock = (dayId: string, block: TimeBlock, before?: string): Edit =>
  updateDay(dayId, (day) => {
    const at = before === undefined ? -1 : day.items.findIndex((item) => itemId(item) === before);
    return { ...day, items: at < 0 ? [...day.items, block] : [...day.items.slice(0, at), block, ...day.items.slice(at)] };
  });

export const hasLunch = (day: ShootDay): boolean => day.items.some((item) => isBlock(item) && item.reason.trim().toLowerCase() === "lunch");

/** Adds lunch to a day, before the first thing that would start at lunchtime or later. */
export const addLunch =
  (dayId: string): Edit =>
  (project) => {
    const { lunchAt = LUNCH.at, lunchMinutes = LUNCH.minutes } = project.settings.days ?? {};
    const next = dayPlans(project).find(({ day }) => day.id === dayId)?.rows.find((row) => row.start >= clockMinutes(lunchAt));
    return addBlock(dayId, createBlock("Lunch", lunchMinutes), next && itemId(next.items[0]!))(project);
  };

export const updateBlock =
  (id: string, recipe: (block: TimeBlock) => TimeBlock): Edit =>
  (project) => {
    const place = placeOf(project, id);
    if (!place) return project;
    return updateDay(place.day.id, (day) => ({ ...day, items: day.items.map((item) => (isBlock(item) && item.id === id ? recipe(item) : item)) }))(project);
  };

/** Sends shots or setups to the days typed in a cell or read from a file, and to no others: a date or "Day 3". Days that aren't there yet are made. */
export const sendToTyped =
  (ids: string[], texts: string[]): Edit =>
  (project) => {
    const [first, ...others] = texts.map((text) => text.trim()).filter(Boolean);
    if (!first) return sendOnlyTo(ids, undefined)(project);
    return others.reduce((p, text) => onTyped(text, (dayId) => addToDay(ids, dayId))(p), onTyped(first, (dayId) => sendOnlyTo(ids, dayId))(project));
  };

const onTyped =
  (typed: string, send: (dayId: string) => Edit): Edit =>
  (project) => {
    const number = Number(/^(?:day\s*)?(\d{1,2})$/i.exec(typed)?.[1] ?? 0);
    let next = project;
    while ((next.days?.length ?? 0) < number) next = addDay({ id: newId(), items: [] })(next);
    if (number === 0 && !next.days?.some((day) => day.date === typed)) next = addDay({ ...nextDay(next), date: typed })(next);
    const day = number > 0 ? next.days![number - 1] : next.days!.find((one) => one.date === typed);
    return send(day!.id)(next);
  };

/* ---------- setups in shooting order ---------- */

const ordersOf = new WeakMap<Project, FoundSetup[]>();

/** Every setup in the order it is shot, by its first shots. Those on no day come last, in script order. */
export function setupsInShooting(project: Project): FoundSetup[] {
  const known = ordersOf.get(project);
  if (known) return known;
  const all = new Map(setupsInScript(project).map((found) => [found.setup.id, found]));
  const placed = new Set(dayPlans(project).flatMap(({ rows }) => rows.flatMap((row) => row.setup?.id ?? [])));
  const order = [...new Set([...placed, ...all.keys()])].map((id) => all.get(id)!);
  ordersOf.set(project, order);
  return order;
}

/** When each setup on a day starts, in minutes after midnight. */
export const setupStarts = (project: Project): Map<string, number> =>
  new Map(dayPlans(project).flatMap(({ rows }) => rows.flatMap((row) => (row.setup ? [[row.setup.id, row.start] as const] : []))).reverse());

/**
 * Moves a setup to a place in the shooting order, counting from 0. It goes to
 * the day of the setup that was there. Without any days, all setups go on one.
 */
export const moveInShooting =
  (setupId: string, to: number): Edit =>
  (project) => {
    const order = setupsInShooting(project);
    const from = order.findIndex((found) => found.setup.id === setupId);
    const at = Math.max(0, Math.min(order.length - 1, to));
    if (from < 0 || from === at) return project;
    if (!project.days) {
      const id = newId();
      return moveInShooting(setupId, to)(addDay({ id, items: order.flatMap(({ scene, setup }) => setupItems(scene, setup)).map((one) => itemFor(project, one)!) })(project));
    }
    const { scene, setup } = order[from]!;
    const rowFor = (found: FoundSetup) => dayPlans(project).flatMap(({ rows }) => rows).find((row) => row.setup === found.setup);
    const moving = rowFor(order[from]!)?.items.map(itemId) ?? setupItems(scene, setup);
    const there = rowFor(order[at]!);
    // Setups on no day aren't in an order, so one placed among them goes last.
    if (!there) return putOnDay(moving, project.days.at(-1)!.id)(project);
    return takePlaceOf(moving, there.id, at > from)(project);
  };

/* ---------- when shots come and go ---------- */

/** Shots and the setup each is in. */
const linksOf = (scenes: Scene[]): Map<string, string | undefined> => new Map(scenes.flatMap((scene) => scene.shots.map((shot) => [shot.id, setupOf(scene, shot)?.id] as const)));

/**
 * Keeps the days right after an edit to the scenes. What was deleted leaves its
 * day. Shots put in a setup go where the setup is, and its place is kept when its
 * last shot leaves. The first shots or setups of a scene take the scene's place.
 */
export function keepDays(before: Project, after: Project): Project {
  if (!after.days || after.scenes === before.scenes) return after;
  const [same, still] = [new Set(before.scenes), new Set(after.scenes)];
  const changed = after.scenes.filter((scene) => !same.has(scene));
  const old = linksOf(before.scenes.filter((scene) => !still.has(scene)));
  const now = linksOf(changed);
  const holds = (setupId: string) => changed.some((scene) => scene.setups?.some((setup) => setup.id === setupId));
  let project = after;

  // A setup whose last shot leaves stays where that shot was.
  const filled = new Set(now.values());
  for (const [shotId, setupId] of old) {
    if (!setupId || now.get(shotId) === setupId || filled.has(setupId) || !holds(setupId) || placeOf(project, setupId)) continue;
    for (const id of everyTime(project, [shotId])) {
      const place = placeOf(project, id)!;
      project = addToDay([setupId], place.day.id, id, isWithScene(place.day.items[place.index]!))(project);
    }
  }

  // Shots put in a setup go after its others, or take the place of the setup itself. One the edit gave a day stays there.
  const joining = new Map<string, string[]>();
  const given = (id: string) => placeOf(after, id) && placeOf(after, id)!.day.id !== placeOf(before, id)?.day.id;
  for (const [shotId, setupId] of now) if (setupId && old.get(shotId) !== setupId && !given(shotId)) joining.set(setupId, [...(joining.get(setupId) ?? []), shotId]);
  for (const [setupId, shotIds] of joining) {
    const mates = [...now].filter(([id, link]) => link === setupId && !shotIds.includes(id)).map(([id]) => id);
    const last = [setupId, ...mates].flatMap((id) => placeOf(project, id) ?? []).sort((a, b) => b.dayIndex - a.dayIndex || b.index - a.index)[0];
    if (!last) continue;
    const next = last.day.items.slice(last.index + 1).find((item) => !shotIds.includes(itemId(item)));
    project = putOnDay(shotIds, last.day.id, next && itemId(next))(project);
    project = inPlaceOf(setupId, shotIds)(project);
  }

  for (const scene of changed) {
    const place = placeOf(project, scene.id);
    const ids = sceneItems(scene);
    if (place && ids[0] !== scene.id) project = inPlaceOf(scene.id, ids, true)(putOnDay(ids.filter((id) => !placeOf(project, id)), place.day.id, scene.id, true)(project));
  }

  const scenes = new Set(after.scenes.map((scene) => scene.id));
  const gone = [
    ...[...old.keys()].filter((id) => !now.has(id)),
    ...before.scenes.filter((scene) => !still.has(scene)).flatMap((scene) => [...(scenes.has(scene.id) ? [] : [scene.id]), ...(scene.setups ?? []).filter((setup) => !holds(setup.id)).map((setup) => setup.id)]),
    // One with shots is on the schedule as those.
    ...filled,
  ].flatMap((id) => id ?? []);
  return takeOffDays(everyTime(project, gone))(project);
}

/** Takes a setup or scene off the schedule, now that it is there as its shots. Where it was again, they are again too. */
const inPlaceOf =
  (id: string, ids: string[], asScene = false): Edit =>
  (project) => {
    const times = everyTime(project, [id]);
    const again = times.filter((one) => one !== id).reduce((p, one) => addToDay(ids, placeOf(p, one)!.day.id, one, asScene)(p), project);
    return takeOffDays(times)(again);
  };
