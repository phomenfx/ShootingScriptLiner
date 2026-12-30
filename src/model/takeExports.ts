/* The takes for the edit and the office: a spreadsheet with a row for each, and a report of one day. */
import { findShot } from "./edits";
import { layoutTable, type PrintRow, type TableLayout, type TableLook } from "./printLayout";
import { choiceLabel } from "./registry";
import { dayName, dayTitle } from "./schedule";
import { shotText } from "./scheduleTable";
import { setupOf } from "./setups";
import { EXTRA_FIELDS, fieldOn } from "./shotFields";
import { shotIdLabel } from "./shotList";
import { joined } from "./shotTable";
import { formatLength, looseTakes, ratingLabel, setRows } from "./takes";
import type { PrintExtra } from "./sheetPdf";
import type { Project, Shot, Take } from "./types";

const two = (n: number) => String(n).padStart(2, "0");
/** Seconds as 00:01:17, which a spreadsheet reads as a time. */
const fullLength = (seconds: number | undefined) => (seconds === undefined ? "" : [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((n) => two(Math.floor(n))).join(":"));

type Column = { head: string; field?: string; read: (take: Take, project: Project) => string };

const camera = (index: number, of: number): Column[] => {
  const numbered = (head: string) => (of > 1 ? `${head} ${index + 1}` : head);
  return [
    { head: numbered("Camera"), field: "camera", read: (take) => take.cameras[index]?.name ?? "" },
    { head: numbered("Roll"), read: (take) => take.cameras[index]?.roll ?? "" },
    { head: numbered("Clip"), read: (take) => take.cameras[index]?.clip ?? "" },
    { head: numbered("Lens"), field: "lens", read: (take) => (take.cameras[index]?.lenses ?? []).join(" + ") },
  ];
};

const extra = (id: "tStop" | "iso" | "shutter" | "whiteBalance" | "filter" | "lut"): Column => ({ head: EXTRA_FIELDS.find((f) => f.id === id)!.label, field: id, read: (take) => take.values[id] ?? "" });

const columnsFor = (cameras: number): Column[] => [
  {
    head: "Day",
    read: (take, project) => {
      const day = project.days?.find((one) => one.id === take.dayId);
      return day ? dayName(project, day) : "";
    },
  },
  { head: "Date", read: (take) => take.date ?? "" },
  { head: "Scene", read: (take) => take.scene ?? "" },
  {
    head: "Setup",
    field: "setup",
    read: (take, project) => {
      const found = findShot(project, take.shotId);
      return (found && setupOf(found.scene, found.shot)?.name) ?? "";
    },
  },
  // What was on the slate that day, and what the shot is called now.
  { head: "Slate", read: (take) => take.name },
  {
    head: "Shot",
    read: (take, project) => {
      const found = findShot(project, take.shotId);
      return found ? shotIdLabel(project, found.sceneIndex, found.shotIndex) : "";
    },
  },
  { head: "Take", read: (take) => String(take.number ?? "") },
  { head: "Rating", read: (take, project) => ratingLabel(project, take.rating) },
  ...Array.from({ length: Math.max(1, cameras) }, (_, i) => camera(i, cameras)).flat(),
  extra("tStop"),
  extra("iso"),
  { head: "FPS", field: "fps", read: (take) => take.values.fps ?? "" },
  extra("shutter"),
  extra("whiteBalance"),
  extra("filter"),
  extra("lut"),
  { head: "Sound roll", read: (take) => take.soundRoll ?? "" },
  { head: "Sound file", read: (take) => take.soundFile ?? "" },
  { head: "Sync", field: "sync", read: (take, project) => choiceLabel("sync", take.values.sync, project.settings.lists) },
  { head: "Length", read: (take) => fullLength(take.seconds) },
  { head: "Issues", read: (take) => joined(take.issues) },
  { head: "Note", read: (take) => take.note ?? "" },
  { head: "Description", read: (take) => (take.shotId ? shotText(take.values as Shot) : "Sound only") },
];

/** Every take in the order they were recorded, or those of one day, under a row of names. What isn't known is left blank. */
export function takesSheet(project: Project, day?: string): string[][] {
  const takes = (project.takes ?? []).filter((take) => day === undefined || (take.dayId ?? "") === day);
  const columns = columnsFor(Math.max(0, ...takes.map((take) => take.cameras.length))).filter((column) => !column.field || fieldOn(project, column.field));
  return [columns.map((column) => column.head), ...takes.map((take) => columns.map((column) => column.read(take, project)))];
}

/* ---------- a day's report ---------- */

/** The days there is something to report of. Takes on no day come last, with an empty id. */
export function reportDays(project: Project): { id: string; label: string }[] {
  const takes = project.takes ?? [];
  const days = (project.days ?? []).filter((day) => day.items.length > 0 || takes.some((take) => take.dayId === day.id));
  return [...days.map((day) => ({ id: day.id, label: dayTitle(project, day) })), ...(takes.some((take) => !take.dayId) ? [{ id: "", label: "Not on a day" }] : [])];
}

const REPORT_COLUMNS = [
  { id: "shot", label: "Shot", width: 4.5 },
  { id: "about", label: "Description", width: 11 },
  { id: "take", label: "Take", width: 3 },
  { id: "rating", label: "Rating", width: 4 },
  { id: "length", label: "Length", width: 4 },
  { id: "camera", label: "Roll and clip", width: 8 },
  { id: "sound", label: "Sound", width: 6.5 },
  { id: "note", label: "Issues and note", width: 14 },
];

const count = (n: number, word: string) => (n > 0 ? `${n} ${word}${n === 1 ? "" : "s"}` : "");

/** What was filmed on a day and what wasn't, with every take. Without a day: what is on none. */
export function dayReport(project: Project, dayId: string | undefined, look: TableLook, { measure, printedOn, formatDate }: PrintExtra): TableLayout {
  const takes = (project.takes ?? []).filter((take) => take.dayId === dayId);
  const planned = setRows(project, dayId).flatMap((row) => row.shot ?? []);
  // A shot filmed on another day than planned is on the report of the day it was filmed.
  const shots = [...new Set([...planned, ...takes.flatMap((take) => findShot(project, take.shotId)?.shot ?? [])])].filter((shot) => dayId || takes.some((take) => take.shotId === shot.id));

  const takeCells = (take: Take) => [
    String(take.number ?? ""),
    ratingLabel(project, take.rating),
    formatLength(take.seconds),
    take.cameras.map(({ name, roll, clip }) => [name, roll, clip].filter(Boolean).join(" ")).filter(Boolean).join("; "),
    [take.soundRoll, take.soundFile].filter(Boolean).join(" "),
    [joined(take.issues), take.note].filter(Boolean).join(". "),
  ];
  const shotRows = (shot: Shot): PrintRow[] => {
    const found = findShot(project, shot.id)!;
    const own = takes.filter((take) => take.shotId === shot.id);
    const about = [shotText(shot), shot.onSet?.continuity && `To match: ${shot.onSet.continuity}`].filter(Boolean).join(". ");
    const head = [shotIdLabel(project, found.sceneIndex, found.shotIndex), about];
    if (own.length === 0) return [{ cells: [...head, "", "", "", "", "", ""], dot: shot.color }];
    return own.map((take, i) => ({ cells: [...(i === 0 ? head : ["", ""]), ...takeCells(take)], ...(i === 0 ? { dot: shot.color } : {}) }));
  };
  const group = (title: string, own: Shot[]) => ({
    title,
    meta: [count(own.length, "shot"), count(takes.filter((take) => own.some((shot) => shot.id === take.shotId)).length, "take")].filter(Boolean).join(" · "),
    rows: own.flatMap(shotRows),
  });
  const hasTakes = (shot: Shot) => takes.some((take) => take.shotId === shot.id);
  const open = shots.filter((shot) => !["shot", "pickup", "cut"].includes(shot.status));
  const sound = looseTakes(project, dayId);
  const missed = open.filter((shot) => !hasTakes(shot));
  const nameOf = (shot: Shot) => {
    const { sceneIndex, shotIndex } = findShot(project, shot.id)!;
    return [shotIdLabel(project, sceneIndex, shotIndex), shotText(shot)].filter(Boolean).join(", ");
  };
  const groups = [
    group("Filmed", shots.filter((shot) => shot.status === "shot")),
    group("Pickup", shots.filter((shot) => shot.status === "pickup")),
    group("Not finished", open.filter(hasTakes)),
    group("Cut", shots.filter((shot) => shot.status === "cut")),
    { title: "Sound only", meta: count(sound.length, "recording"), rows: sound.map((take): PrintRow => ({ cells: [take.scene ?? "", take.name, ...takeCells(take)] })) },
    { title: "Not reached today", meta: count(missed.length, "shot"), rows: missed.length > 0 ? [{ cells: [], across: missed.map(nameOf).join("  ·  ") }] : [] },
  ].filter(({ rows }) => rows.length > 0);

  const day = project.days?.find((one) => one.id === dayId);
  const title = `${project.name || "Untitled"}: Report, ${day ? dayTitle(project, day, formatDate) : "not on a day"}`;
  return layoutTable({ title, columns: REPORT_COLUMNS, nameColumn: "shot", groups }, look, measure, printedOn);
}
