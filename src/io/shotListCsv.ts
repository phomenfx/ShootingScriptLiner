/**
 * The shot list as a spreadsheet. One row per shot, in order; a scene with no
 * shots still gets a row. The columns match the shot-list table.
 *
 * A cell with several values joins them with "; ". Camera and Lens are
 * separate columns in matching order: the lenses of one camera join with
 * " + ", and cameras are separated by "; ".
 */
import { EXTRA_FIELDS, fieldOn } from "../model/shotFields";
import { customFields, customText } from "../model/customFields";
import { cameraNames, effectiveShot } from "../model/captions";
import { formatEighths, formatPageRange, shotLength } from "../model/pageLength";
import { choiceLabel } from "../model/registry";
import { sceneNumber as sceneNumberOf } from "../model/numbering";
import { dayText, placeOf } from "../model/schedule";
import { setupOf } from "../model/setups";
import { listScenes } from "../model/shotList";
import type { CameraRow, Project } from "../model/types";

/** The columns, each with the field that turns it off. Those without one are always written, so the file can be read back. */
const COLUMNS: { head: string; field?: string }[] = [
  { head: "Scene" },
  { head: "Shot" },
  { head: "Status", field: "status" },
  { head: "Priority", field: "priority" },
  { head: "Shot type", field: "type" },
  { head: "Angle", field: "angle" },
  { head: "Subject", field: "subject" },
  { head: "Cast", field: "cast" },
  { head: "Additional info", field: "additionalInfo" },
  { head: "Tags", field: "tags" },
  { head: "INT/EXT" },
  { head: "Location" },
  { head: "Time of day" },
  { head: "Setup", field: "setup" },
  { head: "Est. minutes", field: "estimatedMinutes" },
  { head: "Movement", field: "movement" },
  { head: "System", field: "system" },
  { head: "Camera", field: "camera" },
  { head: "Lens", field: "lens" },
  { head: "Audio", field: "audio" },
  { head: "FPS", field: "fps" },
  { head: "Sync", field: "sync" },
  { head: "Day", field: "date" },
  { head: "Notes", field: "notes" },
  ...EXTRA_FIELDS.map((f) => ({ head: f.label, field: f.id })),
  { head: "Pages", field: "pages" },
  { head: "Eighths", field: "eighths" },
  { head: "Lines", field: "lines" },
  { head: "Color" },
];

export const SHOT_LIST_COLUMNS: string[] = COLUMNS.map((c) => c.head);

export type ShotListRow = Record<string, string>;

const MULTI_VALUE_SEPARATOR = "; ";
const LENS_SEPARATOR = " + ";

const multi = (values: string[] | undefined) => (values ?? []).filter(Boolean).join(MULTI_VALUE_SEPARATOR);
const cell = (value: string | string[] | undefined) => (Array.isArray(value) ? multi(value) : (value?.trim() ?? ""));
const lensCell = (cameras: CameraRow[]) =>
  cameras.some((camera) => camera.lenses.length > 0)
    ? cameras.map((camera) => camera.lenses.join(LENS_SEPARATOR)).join(MULTI_VALUE_SEPARATOR)
    : "";

function emptyRow(): ShotListRow {
  return Object.fromEntries(SHOT_LIST_COLUMNS.map((column) => [column, ""])) as ShotListRow;
}

export function buildShotListRows(project: Project): ShotListRow[] {
  const lists = project.settings.lists;
  const custom = customFields(project);
  const rows: ShotListRow[] = [];
  for (const { scene, sceneIndex, shots } of listScenes(project)) {
    const sceneNumber = sceneNumberOf(project, sceneIndex);
    const style = project.settings.general.shotIdStyle;

    if (shots.length === 0) {
      const d = scene.defaults;
      rows.push({
        ...emptyRow(),
        Scene: sceneNumber,
        "INT/EXT": scene.heading.indicator,
        Location: scene.heading.location,
        "Time of day": scene.heading.time,
        Movement: multi(d.movement),
        System: multi(d.system),
        Camera: multi(cameraNames(d.cameras)),
        Lens: lensCell(d.cameras),
        Audio: multi(d.audio),
        FPS: d.fps ?? "",
        Sync: choiceLabel("sync", d.sync, lists),
        Day: dayText(project, placeOf(project, scene.id)?.day),
        ...Object.fromEntries(EXTRA_FIELDS.map((f) => [f.label, f.inherits ? cell(d[f.id]) : ""])),
      });
      continue;
    }

    for (const { shot, id } of shots) {
      const e = effectiveShot(scene, shot);
      const length = shotLength(project, shot.id);
      rows.push({
        Scene: sceneNumber,
        // The part of the ID after the scene number: A, B… or 1, 2…
        Shot: style === "letter" ? id.slice(sceneNumber.length) : id.slice(sceneNumber.length + 1),
        Status: choiceLabel("status", shot.status, lists),
        Priority: choiceLabel("priority", shot.priority, lists),
        "Shot type": shot.type?.trim() ?? "",
        Angle: choiceLabel("angle", shot.angle, lists),
        Subject: shot.subject?.trim() ?? "",
        Cast: multi(shot.cast),
        "Additional info": shot.additionalInfo?.trim() ?? "",
        Tags: multi(shot.tags?.map((tag) => choiceLabel("tags", tag, lists))),
        "INT/EXT": e.indicator,
        Location: e.location,
        "Time of day": e.time,
        Setup: setupOf(scene, shot)?.name ?? "",
        "Est. minutes": shot.estimatedMinutes === undefined ? "" : String(shot.estimatedMinutes),
        Movement: multi(e.movement),
        System: multi(e.system),
        Camera: multi(cameraNames(e.cameras)),
        Lens: lensCell(e.cameras),
        Audio: multi(e.audio),
        FPS: e.fps ?? "",
        Sync: choiceLabel("sync", e.sync, lists),
        Day: dayText(project, placeOf(project, shot.id)?.day),
        Notes: shot.notes?.trim() ?? "",
        ...Object.fromEntries(EXTRA_FIELDS.map((f) => [f.label, cell(f.inherits ? e[f.id] : shot[f.id])])),
        Pages: formatPageRange(length.pages).replace(/^pages? /, ""),
        Eighths: length.lineCount > 0 ? formatEighths(length.eighths) : "",
        Lines: String(length.lineCount),
        Color: shot.color,
        ...Object.fromEntries(custom.map((f) => [f.label, customText(f, shot)])),
      });
    }
  }
  return rows;
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV text with a byte-order mark so spreadsheet apps read accents correctly. */
export const toCsv = (rows: string[][]): string => `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;

/** The shot list as CSV. With a project, its own columns are added and those it has turned off are left out. */
export function rowsToCsv(rows: ShotListRow[], project?: Project): string {
  const own = project ? customFields(project).map((f) => ({ head: f.label, field: f.id })) : [];
  const heads = [...COLUMNS, ...own].filter((c) => !project || !c.field || fieldOn(project, c.field)).map((c) => c.head);
  return toCsv([heads, ...rows.map((row) => heads.map((head) => row[head] ?? ""))]);
}
