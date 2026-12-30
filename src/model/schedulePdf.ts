/*
 * The schedule as printed pages: each day on a page of its own, as the table
 * shows it, with a bar for everyone who is needed.
 */
import { sceneColor, setupColor } from "./colors";
import { castTimes, dayCast } from "./dayCast";
import type { Level } from "./levels";
import { layoutTable, type PaperId, type PrintGroup, type PrintRow, type TableLayout } from "./printLayout";
import { clockMinutes, DAY_START, dayPlans, dayTitle, dayTree, shotRows, type DayPlan, type DayRow } from "./schedule";
import type { ScenePages } from "./scenePages";
import { dayColumns, looseText, rowName, type DayColumn } from "./scheduleTable";
import { fieldOn } from "./shotFields";
import { formatClock, formatMinutes } from "./shotTable";
import { TABLE_LOOK, type PrintExtra } from "./sheetPdf";
import type { Project } from "./types";

export type SchedulePdfOptions = {
  /** The day to print; null prints every day with something on it. */
  dayId: string | null;
  /** Columns to print; null prints those the schedule shows. */
  columns: string[] | null;
  paper: PaperId;
  landscape: boolean;
  /** Each setup's shots, under it. */
  shots: boolean;
  /** Time blocks, such as lunch. */
  blocks: boolean;
  /** Scene colors. */
  colors: boolean;
};

export const DEFAULT_SCHEDULE_PDF: SchedulePdfOptions = { dayId: null, columns: null, paper: "letter", landscape: true, shots: true, blocks: true, colors: true };

/** The days with something to print. */
export const daysToPrint = (project: Project, dayId: string | null = null): DayPlan[] => {
  const plans = dayPlans(project).filter(({ day, rows }) => rows.length > 0 || !!day.notes);
  const picked = plans.filter(({ day }) => day.id === dayId);
  return picked.length > 0 ? picked : plans;
};

/** The most people needed on one day, which is how many bars there have to be room for. */
export const mostPeople = (project: Project, plans = dayPlans(project)): number => (fieldOn(project, "cast") ? Math.max(0, ...plans.map((plan) => dayCast(plan).length)) : 0);

/** Every column that can print. */
export const scheduleColumns = (project: Project, real?: ScenePages): DayColumn[] => dayColumns(project, mostPeople(project), real);

/** How wide the bars are, in rem: a name for each while they are few, and no more than so much for many. */
const barsWidth = (people: number, each: number) => people * Math.min(each, Math.max(1.75, 21 / people));

export function scheduleLayout(project: Project, options: SchedulePdfOptions, columns: DayColumn[], widths: Record<string, number>, levels: Level[], { measure, printedOn, formatDate }: PrintExtra): TableLayout {
  const plans = daysToPrint(project, options.dayId);
  const people = mostPeople(project, plans);
  const used = columns.filter(({ id }) => id !== "calls" || people > 0);
  const timed = fieldOn(project, "estimatedMinutes");
  const barColumn = used.some(({ id }) => id === "calls") ? "calls" : undefined;

  const groups = plans.map((plan): PrintGroup => {
    const { day, rows, end, shooting } = plan;
    const cast = barColumn ? dayCast(plan) : [];
    const does = castTimes(plan, cast, timed);
    const start = clockMinutes(day.call ?? DAY_START);
    const print = (row: DayRow, indent: number): PrintRow[] => {
      if (row.block && !options.blocks) return [];
      const own = row.closed ? [] : (row.rows ?? (row.setup && options.shots ? shotRows(row) : []));
      const color = row.scene && (row.setup || (row.parent && !row.flat) ? setupColor(project, row.scene, (row.setup ?? row.parent!.setup)!) : sceneColor(project, row.scene));
      const cells = used.map((column) => {
        if (column.id === "setup") return row.block ? "" : rowName(project, row);
        // A time block has only its times and its reason.
        if (row.block && !["start", "description", "minutes"].includes(column.id)) return "";
        return (column.id === "description" && (row.block ? rowName(project, row) : looseText(row))) || column.read(project, row.scene!, row).text;
      });
      const said: PrintRow = {
        cells,
        indent,
        faded: row.shots.length > 0 && row.shots.every((shot) => shot.status === "cut"),
        ...(cast.length > 0 && { bars: does(row) }),
        ...(options.colors && color && { edge: color, ...((row.rows || row.setup) && { tint: color }) }),
        ...(row.rows && { bold: true }),
      };
      return [said, ...own.flatMap((one) => print(one, indent + 1))];
    };
    const about = [timed && rows.length > 0 && `${formatClock(project, start)} to ${formatClock(project, end)}`, timed && rows.length === 0 && `Call ${formatClock(project, start)}`].filter(Boolean).join("");
    const total = timed && rows.length > 0 ? [{ cells: [], across: `Wrap ${formatClock(project, end)}  ·  ${formatMinutes(shooting)} of shooting, ${formatMinutes(end - start)} in all` }] : [];
    return {
      title: dayTitle(project, day, formatDate),
      meta: about,
      rows: [...(day.notes ? [{ cells: [], across: day.notes }] : []), ...dayTree(plan, levels).flatMap((row) => print(row, 0)), ...total],
      people: cast.map(({ name, call }) => ({ name, note: formatClock(project, clockMinutes(call)) })),
    };
  });

  const widthOf = (column: DayColumn) => {
    const own = widths[`schedule:${column.id}`] ?? column.width;
    return column.id === "calls" ? barsWidth(people, own) : own;
  };
  return layoutTable(
    { title: `${project.name || "Untitled"}: Schedule`, columns: used.map((column) => ({ id: column.id, label: column.label, width: widthOf(column) })), nameColumn: "setup", barColumn, groups },
    { ...TABLE_LOOK, paper: options.paper, landscape: options.landscape, newPagePerGroup: true },
    measure,
    printedOn
  );
}
