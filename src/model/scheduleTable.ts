/*
 * The schedule's rows: what each cell shows and changes.
 */
import { updateShot, type Edit } from "./edits";
import { sceneNumber } from "./numbering";
import { formatEighths, sceneLength } from "./pageLength";
import { NO_SCENE_PAGES, type ScenePages } from "./scenePages";
import { blockName, isAgain, setOwnMinutes, shareOut, shotTimes, takesFirstTime, updateBlock, type DayRow } from "./schedule";
import { setSetupInfo, setupColumns } from "./setupTable";
import { fieldOn } from "./shotFields";
import { sceneHeading, shotIdLabel } from "./shotList";
import { formatClock, formatMinutes, joined, parseMinutes, projectColumns, TABLE_COLUMNS, type CellValue, type TableColumn } from "./shotTable";
import type { Project, Scene, Shot } from "./types";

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

/** The shots a row's cell is about. A scene's row leaves them to the rows in it. */
const cellShots = (row: DayRow): Shot[] => (row.rows ? [] : row.shots);

/** What a row's shots say in a column: what they share, everything in their lists, or that they differ. */
function sharedValue(column: TableColumn, project: Project, scene: Scene, shots: Shot[]): CellValue {
  const values = shots.map((shot) => column.read(project, scene, shot));
  const [first] = values;
  if (!first) return { text: "" };
  if (values.every(({ text }) => text === first.text)) return { ...first, inherited: values.every(({ inherited }) => inherited) };
  if (column.cycles) return { text: MIXED };
  return values.some(({ chips }) => chips) ? { text: joined([...new Set(values.flatMap(({ chips }) => chips ?? []))]), inherited: true, from: "its shots" } : { text: MIXED, inherited: true };
}

/** A column of the shot list. A setup's row says what its shots share, and sets it for all of them. */
const shotColumn = (column: TableColumn): DayColumn => ({
  id: column.id,
  label: column.label,
  width: column.width,
  readOnly: column.readOnly,
  tags: column.tags,
  cycles: column.cycles,
  read: (project, scene, row) => sharedValue(column, project, scene, cellShots(row)),
  write:
    column.write &&
    ((project, row, text) => {
      const shots = cellShots(row);
      // Where they differ, only something typed replaces it: leaving the cell empty changes nothing.
      if (!text.trim() && new Set(shots.map((shot) => column.read(project, row.scene!, shot).text)).size > 1) return (now) => now;
      const edits = shots.map((shot) => column.write!(project, shot, text));
      return (now) => edits.reduce((p, edit) => edit(p), now);
    }),
});

/** The same for a value setups give their shots: a setup's row has the setup's own. */
function shotOrSetupColumn(column: TableColumn, project: Project): DayColumn {
  const ofShots = shotColumn(column);
  const ofSetup = setupColumns(project).find(({ id }) => id === column.id);
  if (!ofSetup) return ofShots;
  return {
    ...ofShots,
    read: (now, scene, row) => (row.setup && !row.rows ? ofSetup.read(now, scene, row.setup) : ofShots.read(now, scene, row)),
    write: (now, row, text) => (row.setup && !row.rows ? ofSetup.write!(now, row.setup, text) : ofShots.write!(now, row, text)),
  };
}

const choiceColumn = (field: "status" | "priority"): DayColumn => ({ ...shotColumn(TABLE_COLUMNS.find(({ id }) => id === field)!), width: field === "status" ? 6.25 : 7.75 });

/** How much script a row is: the whole scene when all of it is there, or else what the lines of its shots cover. */
const pagesColumn = (real: ScenePages): DayColumn => ({
  id: "pages",
  label: "Pages",
  width: 3.25,
  readOnly: true,
  read: (project, _s, row) => {
    // Said once, by the scene's row or by what has none.
    if (row.inScene || (row.parent && !row.flat)) return { text: "" };
    const whole = row.scene && (row.rows || row.shots.length > 0) && row.scene.shots.every((shot) => row.shots.includes(shot)) ? real.get(row.scene.id) : undefined;
    const { eighths, lineCount } = sceneLength(project, row.shots.map((shot) => shot.id));
    return { text: whole ? formatEighths(whole.eighths) : lineCount > 0 ? formatEighths(eighths) : "" };
  },
});

/** Each stays as wide as it is set, as in the shot list. */
const COLUMNS: DayColumn[] = [
  { id: "start", label: "Start", width: 5.5, readOnly: true, read: (project, _s, row) => ({ text: formatClock(project, row.start) }) },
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
  pagesColumn(NO_SCENE_PAGES),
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

/** Those always there, and those that start out shown. */
const FIXED = ["start", "setup", "description"];
const USUAL = ["status", "priority", "pages", "minutes", "calls"];
export const dayColumnFixed = (id: string) => FIXED.includes(id);
export const dayColumnUsual = (id: string) => dayColumnFixed(id) || USUAL.includes(id);

/** What the schedule already says in a column of its own. */
const SAID = ["shot", "setup", "date", "estimatedMinutes", "status", "priority", "subject", "pages", "eighths", "lines"];

/**
 * Every column this project's schedule can show: its own, with the shot list's
 * others before the time, and the calls of the day with the most people beside
 * the description. Without estimates there are no start times.
 */
export function dayColumns(project: Project, people = 0, real = NO_SCENE_PAGES): DayColumn[] {
  const own = COLUMNS.map((c) => (c.id === "pages" ? pagesColumn(real) : c)).filter((c) => (c.id === "start" || c.id === "minutes" ? fieldOn(project, "estimatedMinutes") : !c.cycles || fieldOn(project, c.id)));
  const others = projectColumns(project).filter(({ id }) => !SAID.includes(id)).map((column) => shotOrSetupColumn(column, project));
  return [...own.filter(({ id }) => id !== "minutes").flatMap((column) => (column.id === "description" && people > 0 ? [column, callsColumn(people)] : [column])), ...others, ...own.filter(({ id }) => id === "minutes")];
}

/** Who is needed when, as wide as the day with the most people needs. */
const callsColumn = (people: number): DayColumn => ({
  id: "calls",
  label: "Call times",
  width: 4.25,
  count: people,
  readOnly: true,
  read: (_p, _s, row) => ({ text: [...new Set(row.shots.flatMap((shot) => shot.cast ?? []))].join(", ") }),
});

/** What a loose shot's row says of it: WS Anna. */
export const looseText = (row: DayRow): string => (row.setup || row.rows ? "" : shotText(row.shots[0]));
