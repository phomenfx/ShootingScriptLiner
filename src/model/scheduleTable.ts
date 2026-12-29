/*
 * The schedule's rows: what each cell shows and changes.
 */
import { effectiveSetup, effectiveShot } from "./captions";
import { updateShot, type Edit } from "./edits";
import { riggingOf } from "./gearList";
import { sceneNumber } from "./numbering";
import { formatEighths, sceneLength } from "./pageLength";
import { blockName, isAgain, setOwnMinutes, shareOut, shotTimes, takesFirstTime, updateBlock, type DayRow } from "./schedule";
import { setSetupInfo } from "./setupTable";
import { fieldOn } from "./shotFields";
import { sceneHeading, shotIdLabel } from "./shotList";
import { formatClock, formatMinutes, parseMinutes, TABLE_COLUMNS, type TableColumn } from "./shotTable";
import type { Project, Shot } from "./types";

export type DayColumn = TableColumn<DayRow> & { /** It has this many parts, each as wide as it says. */ count?: number };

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
 * the setup's own time changes by as much, so its other parts keep theirs. What
 * is on the schedule again has a time of its own.
 */
export const setRowMinutes = (row: DayRow, minutes: number | undefined): Edit => {
  const { block, scene, shots } = row;
  const setup = row.setup ?? row.parent?.setup;
  const part = row.part || !!row.parent;
  if (row.rows) return (project) => project;
  if (block) return minutes === undefined ? (project) => project : updateBlock(block.id, (now) => ({ ...now, minutes }));
  if (isAgain(row)) return setOwnMinutes(row, minutes);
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

/** Each stays as wide as it is set, as in the shot list. */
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
      if (isAgain(row)) return { text, inherited: takesFirstTime(row), from: "the first time" };
      if (row.parent) return { text, inherited: row.minutes !== row.shots[0]!.estimatedMinutes, from: "its setup's time" };
      return { text, inherited: !row.part && row.shots.length > 0 && !!row.setup && row.setup.minutes === undefined, from: "its shots' estimates" };
    },
    write: (_p, row, text) => setRowMinutes(row, parseMinutes(text)),
  },
];

/** The columns in use in this project. Without estimates there are no start times. */
export const dayColumns = (project: Project): DayColumn[] => COLUMNS.filter((c) => (c.id === "start" || c.id === "minutes" ? fieldOn(project, "estimatedMinutes") : !c.cycles || fieldOn(project, c.id)));

/** Who is needed when, as wide as the day with the most people needs. */
export const callsColumn = (people: number): DayColumn => ({
  id: "calls",
  label: "Call times",
  width: 4.25,
  count: people,
  readOnly: true,
  read: (_p, _s, row) => ({ text: [...new Set(row.shots.flatMap((shot) => shot.cast ?? []))].join(", ") }),
});

/** What a loose shot's row says of it: WS Anna. */
export const looseText = (row: DayRow): string => (row.setup || row.rows ? "" : shotText(row.shots[0]));
