/*
 * The Schedule tab's rows: what each cell shows and changes, and the setups and
 * loose shots listed beside it.
 */
import { effectiveSetup, effectiveShot } from "./captions";
import { setupColor } from "./colors";
import { updateShot, type Edit } from "./edits";
import { riggingOf } from "./gearList";
import { sceneNumber } from "./numbering";
import { formatEighths, sceneLength } from "./pageLength";
import { blockName, placeOf, sceneItems, setupItems, shareOut, shotTimes, updateBlock, type DayRow } from "./schedule";
import { setSetupInfo } from "./setupTable";
import { setupOf, shotsOf } from "./setups";
import { fieldOn } from "./shotFields";
import { listScenes, listSetups, sceneHeading, shotIdLabel } from "./shotList";
import { formatClock, formatMinutes, parseMinutes, TABLE_COLUMNS, type TableColumn } from "./shotTable";
import type { Project, Scene, Shot } from "./types";

export type DayColumn = TableColumn<DayRow>;

export const shotText = (shot: Shot | undefined) => [shot?.type, shot?.subject].filter(Boolean).join(" ");

const idOf = (project: Project, row: DayRow, shot: Shot) => shotIdLabel(project, row.sceneIndex, row.scene!.shots.indexOf(shot));

/** What a row is called: its scene, its setup, its shot, or why the time is set aside. */
export function rowName(project: Project, row: DayRow): string {
  if (row.block) return blockName(row.block);
  if (row.rows) return `Scene ${sceneNumber(project, row.sceneIndex)}`;
  if (row.setup) return `Setup ${row.setup.name}`;
  return row.shots[0] ? `Shot ${idOf(project, row, row.shots[0])}` : `Scene ${sceneNumber(project, row.sceneIndex)}`;
}

/**
 * Gives a row its time. Part of a setup takes it as its shots' estimates, and
 * the setup's own time changes by as much, so its other parts keep theirs.
 */
export const setRowMinutes = (row: DayRow, minutes: number | undefined): Edit => {
  const { block, scene, shots } = row;
  const setup = row.setup ?? row.parent?.setup;
  const part = row.part || !!row.parent;
  if (row.rows) return (project) => project;
  if (block) return minutes === undefined ? (project) => project : updateBlock(block.id, (now) => ({ ...now, minutes }));
  if (setup && !part) return setSetupInfo(setup.id, "minutes", minutes);
  if (!setup || !scene) return shots[0] ? setEstimates([[shots[0].id, minutes]]) : (project) => project;
  const times = shotTimes(scene, setup);
  const shares = minutes === undefined ? [] : shareOut(minutes, shots.map((shot) => times.get(shot.id) ?? 0));
  const estimates = setEstimates(shots.map((shot, i) => [shot.id, shares[i]]));
  if (setup.minutes === undefined) return estimates;
  if (minutes === undefined) return (project) => project;
  const total = setup.minutes - row.minutes! + minutes;
  return (project) => setSetupInfo(setup.id, "minutes", total)(estimates(setEstimates([...times])(project)));
};

const setEstimates =
  (times: [shotId: string, minutes: number | undefined][]): Edit =>
  (project) =>
    times.reduce((p, [shotId, minutes]) => updateShot(shotId, ({ estimatedMinutes: _before, ...shot }) => (minutes === undefined ? shot : { ...shot, estimatedMinutes: minutes }))(p), project);

/** Said of a setup whose shots differ. */
export const MIXED = "Mixed";

/** The shot list's Status or Priority. A setup's row says what its shots share, and sets it for all of them. */
const choiceColumn = (field: "status" | "priority"): DayColumn => {
  const { label, read, write } = TABLE_COLUMNS.find((column) => column.id === field)!;
  return {
    id: field,
    label,
    width: field === "status" ? 6.25 : 7.75,
    cycles: field,
    read: (project, scene, row) => {
      const values = new Set(row.rows ? [] : row.shots.map((shot) => read(project, scene, shot).text));
      return { text: values.size > 1 ? MIXED : ([...values][0] ?? "") };
    },
    write: (project, row, text) => {
      const edits = row.rows ? [] : row.shots.map((shot) => write!(project, shot, text));
      return (now) => edits.reduce((p, edit) => edit(p), now);
    },
  };
};

/** Wider windows stretch them all. */
const COLUMNS: DayColumn[] = [
  { id: "start", label: "Start", width: 4.75, readOnly: true, read: (_p, _s, row) => ({ text: formatClock(row.start) }) },
  {
    id: "setup",
    label: "Scene / setup / shot",
    width: 9.5,
    readOnly: true,
    read: (project, _s, row) => ({ text: row.block ? "" : rowName(project, row).replace(/^S(cene|etup|hot) /, "") }),
  },
  {
    id: "description",
    label: "Description",
    width: 13.25,
    // Its own words: a scene's heading, a setup's description, a shot's subject, or why the time is set aside.
    read: (_p, _s, row) => ({ text: (row.rows ? sceneHeading(row.scene!) : row.block ? row.block.reason : row.setup ? row.setup.description : row.shots[0]?.subject) ?? "" }),
    write: (_p, row, text) => {
      const typed = text.trim();
      if (row.rows) return (p) => p;
      if (row.block) return updateBlock(row.block.id, (block) => ({ ...block, reason: typed }));
      if (row.setup) return setSetupInfo(row.setup.id, "description", typed);
      const shot = row.shots[0];
      return shot ? updateShot(shot.id, ({ subject: _before, ...rest }) => (typed ? { ...rest, subject: typed } : rest)) : (p) => p;
    },
  },
  choiceColumn("status"),
  choiceColumn("priority"),
  {
    id: "pages",
    label: "Pages",
    width: 3.25,
    readOnly: true,
    read: (project, _s, row) => {
      // Said once, by the scene's row or by what has none.
      const { eighths, lineCount } = sceneLength(project, row.inScene || row.parent ? [] : row.shots.map((shot) => shot.id));
      return { text: lineCount > 0 ? formatEighths(eighths) : "" };
    },
  },
  {
    id: "gear",
    label: "Gear",
    width: 5.5,
    readOnly: true,
    read: (project, _s, { scene, setup, shots, rows }) => {
      if (rows) return { text: "" };
      const values = scene ? (shots.length > 0 ? shots.map((shot) => effectiveShot(scene, shot)) : setup ? [effectiveSetup(scene, setup.defaults)] : []) : [];
      return { text: riggingOf(project, values).join(", ") };
    },
  },
  {
    id: "minutes",
    label: "Est. time",
    width: 4.25,
    read: (_p, _s, row) => {
      const text = formatMinutes(row.minutes);
      if (row.parent) return { text, inherited: row.minutes !== row.shots[0]!.estimatedMinutes, from: "its setup's time" };
      return { text, inherited: !row.part && row.shots.length > 0 && !!row.setup && row.setup.minutes === undefined, from: "its shots' estimates" };
    },
    write: (_p, row, text) => setRowMinutes(row, parseMinutes(text)),
  },
];

/** Where the columns don't all fit, as on a laptop, Status and Priority are icons and others give up some room. */
const TIGHT: Record<string, number> = { description: 9.5, status: 3.5, priority: 4, gear: 5 };
export const tightColumns = (columns: DayColumn[]): DayColumn[] => columns.map((column) => ({ ...column, width: TIGHT[column.id] ?? column.width }));

/** The columns in use in this project. Without estimates there are no start times. */
export const dayColumns = (project: Project): DayColumn[] => COLUMNS.filter((c) => (c.id === "start" || c.id === "minutes" ? fieldOn(project, "estimatedMinutes") : !c.cycles || fieldOn(project, c.id)));

/* ---------- what there is to schedule ---------- */

/** A setup with its shots, or a shot without one, as listed beside the schedule. `items` stand for it on a day. */
export type Unit = { kind: "setup" | "shot"; id: string; items: string[]; name: string; about: string; color: string; shots: Unit[] };
export type SceneUnits = { scene: Scene; number: string; units: Unit[]; items: string[] };

/** Every scene with its setups and then its loose shots, or those that match a search. With `unplaced`, only what is on no day. */
export function listUnits(project: Project, search = "", unplaced = false): SceneUnits[] {
  const setups = new Map(listSetups(project, search).map((listed) => [listed.scene.id, listed.setups]));
  const shots = new Map(listScenes(project, search).map((listed) => [listed.scene.id, listed.shots]));
  const isLeft = (id: string) => !unplaced || !placeOf(project, id);
  return project.scenes.flatMap((scene, sceneIndex): SceneUnits[] => {
    if (!setups.has(scene.id) && !shots.has(scene.id)) return [];
    const shotUnit = (shot: Shot): Unit => ({ kind: "shot", id: shot.id, items: [shot.id], name: shotIdLabel(project, sceneIndex, scene.shots.indexOf(shot)), about: shotText(shot), color: shot.color, shots: [] });
    const found = (shots.get(scene.id) ?? []).map(({ shot }) => shot);
    const matching = new Set((setups.get(scene.id) ?? []).map(({ setup }) => setup.id));
    const units = [
      // A setup is listed when it matches, with all its shots, or else for those of its shots that do.
      ...(scene.setups ?? []).flatMap((setup): Unit[] => {
        const own = matching.has(setup.id) ? shotsOf(scene, setup.id) : found.filter((shot) => shot.setupId === setup.id);
        if (own.length === 0 && !matching.has(setup.id)) return [];
        return [{ kind: "setup", id: setup.id, items: setupItems(scene, setup).filter(isLeft), name: setup.name, about: setup.description ?? "", color: setupColor(project, scene, setup), shots: own.filter((shot) => isLeft(shot.id)).map(shotUnit) }];
      }),
      ...found.filter((shot) => !setupOf(scene, shot) && isLeft(shot.id)).map(shotUnit),
    ].filter((unit) => unit.items.length > 0);
    if (units.length === 0 && (unplaced || search.trim())) return [];
    return [{ scene, number: sceneNumber(project, sceneIndex), units, items: unplaced ? units.flatMap((unit) => unit.items) : sceneItems(scene) }];
  });
}

/** What a loose shot's row says of it: WS Anna. */
export const looseText = (row: DayRow): string => (row.setup || row.rows ? "" : shotText(row.shots[0]));
