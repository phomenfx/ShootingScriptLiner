/*
 * Importing a shot list from a CSV file or cells pasted from a spreadsheet.
 * Columns are matched by header name; rows join scenes by number or slugline.
 * Nothing is ever deleted, and lines on the script are left alone.
 */
import { createScene, createShot } from "./defaults";
import * as edits from "./edits";
import { parseSceneHeading } from "./sceneDetect";
import { addCustomField, customFieldFor, customFields, fieldNamed, isCustomId } from "./customFields";
import { allColumns, parseCellBlock } from "./shotTable";
import { findSceneByNumber, findShotBySuffix, insertScene, insertShot, sceneNumber, sceneNumbers, shotNumber, toShotIdStyle } from "./numbering";
import { EXTRA_FIELDS, SCENE_LISTS, SCENE_TEXTS, type ExtraField } from "./shotFields";
import { placeOf } from "./schedule";
import type { CustomField, Project, SceneHeading, Shot } from "./types";

export type ImportField =
  | "skip"
  /** Makes a column of the project's own from the spreadsheet's. */
  | "new"
  | `custom:${string}`
  | "scene"
  | "shot"
  | "indicator"
  | "location"
  | "time"
  | "color"
  | "status"
  | "priority"
  | "type"
  | "angle"
  | "subject"
  | "cast"
  | "additionalInfo"
  | "tags"
  | "setup"
  | "estimatedMinutes"
  | "movement"
  | "system"
  | "camera"
  | "lens"
  | "audio"
  | "fps"
  | "sync"
  | "date"
  | "notes"
  | ExtraField;

/** Loose names for System, which give way to a proper system column. */
const GEAR_NAMES = ["equipment", "gear", "camera equipment"];

/** Every field a column can go to, with the header names that match it. */
const IMPORT_FIELDS: { id: ImportField; label: string; names: string[] }[] = [
  { id: "skip", label: "Don't import", names: ["pages", "eighths", "lines", "page count"] },
  { id: "new", label: "New column", names: [] },
  { id: "scene", label: "Scene", names: ["scene", "scene #", "scene no", "scene no.", "scene number", "sc", "sc #", "sc#", "slugline", "scene heading"] },
  { id: "shot", label: "Shot", names: ["shot", "shot #", "shot no", "shot number", "shot id", "#"] },
  { id: "indicator", label: "INT/EXT", names: ["indicator", "int/ext", "i/e", "int./ext."] },
  { id: "location", label: "Location", names: ["location", "set", "setting"] },
  { id: "time", label: "Time of day", names: ["time", "time of day", "tod", "day/night", "d/n"] },
  { id: "status", label: "Status", names: ["status", "done", "shot?", "complete", "completed"] },
  { id: "priority", label: "Priority", names: ["priority", "importance", "must have"] },
  { id: "type", label: "Shot type", names: ["type", "size", "shot type", "shot size", "framing"] },
  { id: "angle", label: "Angle", names: ["angle", "camera angle", "shot angle"] },
  { id: "subject", label: "Subject", names: ["subject", "action"] },
  { id: "cast", label: "Cast", names: ["cast", "talent", "actors", "actor", "characters", "character"] },
  { id: "additionalInfo", label: "Additional info", names: ["additional info", "info", "extra info", "additional"] },
  { id: "tags", label: "Tags", names: ["tags", "tag", "labels"] },
  { id: "setup", label: "Setup", names: ["setup", "set up", "set-up", "setup #"] },
  { id: "estimatedMinutes", label: "Est. time", names: ["est. minutes", "est. time", "estimated time", "est time", "minutes", "duration", "time estimate"] },
  { id: "movement", label: "Movement", names: ["movement", "camera movement", "move", "moves"] },
  { id: "system", label: "System", names: ["system", "system/movement", "camera system", "rig", "support", "camera support", ...GEAR_NAMES] },
  { id: "camera", label: "Camera", names: ["camera", "cam", "cameras"] },
  { id: "lens", label: "Lens", names: ["lens", "lenses", "focal length", "mm"] },
  { id: "audio", label: "Audio", names: ["audio", "sound", "mic", "mics"] },
  { id: "fps", label: "FPS", names: ["fps", "frame rate", "framerate"] },
  { id: "sync", label: "Sync", names: ["sync", "sync sound"] },
  { id: "date", label: "Day", names: ["scheduled date", "day scheduled", "date", "shoot date", "scheduled", "schedule", "shoot day", "day"] },
  { id: "notes", label: "Notes", names: ["notes", "note", "comments", "comment", "description"] },
  ...EXTRA_FIELDS.map((f) => ({ id: f.id, label: f.label, names: [...f.names] })),
  { id: "color", label: "Color", names: ["color", "colour"] },
];

const HEADING_FIELDS = ["indicator", "location", "time"] as const;

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** The field a header most likely means: "new" when nothing fits, "skip" for one with no name. */
export function matchHeader(header: string): ImportField {
  const h = norm(header);
  if (!h) return "skip";
  const exact = IMPORT_FIELDS.find((f) => f.id !== "new" && (f.names.includes(h) || norm(f.label) === h));
  return exact?.id ?? "new";
}

/** Scene headings are always read, even when a shot's own place is turned off. */
const isOff = (field: ImportField, off: string[]) => off.includes(field) && !HEADING_FIELDS.includes(field as never);

/** The fields a column can go to, the project's own (`custom`) included, without those the project has turned off. */
export const importFields = (off: string[] = [], custom: CustomField[] = []): { id: ImportField; label: string }[] =>
  [...IMPORT_FIELDS, ...custom.map((f) => ({ id: f.id as ImportField, label: f.label }))].filter((f) => !isOff(f.id, off));

/**
 * Each header's field: the one chosen last time for that header name, else the
 * project's own column (`custom`) with that name, else the best match.
 * Turned-off fields (`off`) are skipped.
 */
export function guessMapping(header: string[], remembered: Record<string, string> = {}, off: string[] = [], custom: CustomField[] = []): ImportField[] {
  const isGear = (h: string) => GEAR_NAMES.includes(norm(h));
  const hasSystem = header.some((h) => !isGear(h) && matchHeader(h) === "system");
  const known = importFields([], custom);
  return header.map((h, i) => {
    const saved = known.find((f) => f.id === remembered[norm(h)])?.id;
    const own = fieldNamed(custom, h)?.id as ImportField | undefined;
    const field = saved ?? own ?? (hasSystem && isGear(h) ? "new" : matchHeader(h));
    // The same unknown header twice: the first one keeps the name.
    const repeated = (field === "new" || isCustomId(field)) && header.findIndex((other) => norm(other) === norm(h)) < i;
    return repeated || isOff(field, off) ? "skip" : field;
  });
}

/** Headers left out only because their field is turned off. */
export const turnedOffHeaders = (header: string[], remembered: Record<string, string> = {}, off: string[] = [], custom: CustomField[] = []): string[] => {
  const all = guessMapping(header, remembered, [], custom);
  return header.filter((_, i) => isOff(all[i]!, off));
};

/** The remembered mapping after an import: only choices that differ from the best match are kept. */
export function rememberMapping(remembered: Record<string, string> = {}, header: string[], mapping: ImportField[], off: string[] = [], custom: CustomField[] = []): Record<string, string> {
  const next = { ...remembered };
  const usual = guessMapping(header, {}, off, custom);
  const offered = guessMapping(header, remembered, off, custom);
  header.forEach((h, i) => {
    const key = norm(h);
    const field = mapping[i];
    if (!key || !field) return;
    // A choice hidden only because its field is off comes back with the field.
    if (field === "skip" && offered[i] === "skip" && remembered[key]) return;
    if (field === usual[i]) delete next[key];
    else next[key] = field;
  });
  return next;
}

/** Rows from CSV (commas) or spreadsheet cells (tabs), whichever the text uses. */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  if (firstLine.includes("\t")) return parseCellBlock(clean).filter((row) => row.some((c) => c.trim()));
  // CSV: same quoting rules as the cell parser, with commas.
  return parseCellBlock(csvToTabs(clean)).filter((row) => row.some((c) => c.trim()));
}

/** Rewrites CSV separators as tabs, leaving commas inside quotes alone. */
function csvToTabs(text: string): string {
  let out = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        out += '""';
        i += 1;
        continue;
      }
      quoted = !quoted;
      out += ch;
    } else if (ch === "," && !quoted) out += "\t";
    else out += ch;
  }
  return out;
}

/** Common words for status and priority. */
function choiceWord(field: "status" | "priority", text: string): string {
  const t = norm(text);
  if (field === "status") {
    if (["yes", "y", "done", "x", "✓", "✔", "shot", "complete", "completed", "true"].includes(t)) return "shot";
    if (["no", "n", "todo", "to do", "planned", "false", ""].includes(t)) return "planned";
    if (["pickup", "pick up", "pick-up", "reshoot"].includes(t)) return "pickup";
    if (["cut", "dropped", "omit", "omitted"].includes(t)) return "cut";
  } else {
    if (["high", "must", "must have", "a", "1", "yes"].includes(t)) return "must";
    if (["medium", "normal", "b", "2"].includes(t)) return "normal";
    if (["nice", "nice to have"].includes(t)) return "nice";
    if (["low", "low priority", "c", "3"].includes(t)) return "low";
  }
  return text;
}

export type ImportMode = "update" | "add";

export type ImportPlan = {
  project: Project;
  newScenes: number;
  /** Shots already in the project that the file changes. */
  updatedShots: number;
  /** Shots already in the project that match the file. */
  unchangedShots: number;
  newShots: number;
  /** Rows with a shot ID an earlier row had: the later one wins. */
  repeatedRows: number;
  /** Header names set to "Don't import". */
  skippedColumns: string[];
  /** Setups made for names the scenes didn't have. */
  newSetups: number;
  /** Columns added to the project for the file's own. */
  newColumns: CustomField[];
  /** Each column's field, with the added columns in place of "new". */
  mapping: ImportField[];
};

const INHERITED: ImportField[] = ["movement", "system", "camera", "lens", "audio", "fps", "sync", "date", ...SCENE_TEXTS, ...SCENE_LISTS];

const countSetups = (project: Project) => project.scenes.reduce((n, scene) => n + (scene.setups?.length ?? 0), 0);

const clean = (text: string) => text.trim().toUpperCase();

/**
 * The scene number a cell starts with, or undefined for a slugline: "5A",
 * "Scene 5A", "5A. INT. KITCHEN", "A5", and "5.0" from a spreadsheet.
 */
function readSceneNumber(text: string): string | undefined {
  const t = clean(text)
    .replace(/^(?:SCENE|SC)(?![A-Z])[\s.]*/, "")
    .replace(/^(?:#|NO\.)\s*/, "")
    .replace(/^0+(?=\d)/, "");
  if (/^\d+(?:ST|ND|RD|TH)\b/.test(t)) return undefined; // 2nd Street
  if (/^\d+\.0+$/.test(t)) return t.replace(/\..*/, "");
  const whole = /^(?:[A-Z]{1,2}\d+[A-Z]{0,2}|\d+(?:[A-Z][A-Z0-9]?|\.\d+)?)$/.exec(t);
  if (whole) return whole[0];
  return (/^\d+[A-Z]{1,2}(?![A-Z0-9])/.exec(t) ?? /^\d+/.exec(t))?.[0];
}

const cleanShotId = (text: string) => clean(text).replace(/^(?:SHOT(?![A-Z])|#)[\s.#]*/, "");

/** The part of a shot ID after the scene number: "1A" → "A", "1.2" or "1-2" → "2", "B" → "B". */
function shotKey(text: string, scene: string): string {
  const t = cleanShotId(text);
  const prefix = clean(scene);
  if (!t.startsWith(prefix)) return t;
  const rest = t.slice(prefix.length);
  const parted = /^[\s.\-_/]+(.+)$/.exec(rest);
  if (parted) return parted[1]!;
  return /[A-Z]/.test(rest) ? rest : t;
}

/** The scene a full shot ID belongs to ("5AB" is scene 5A when there is one), or undefined. */
function sceneOfShotId(project: Project, text: string): string | undefined {
  const t = cleanShotId(text);
  const isShot = (rest: string) => /^(?:[A-Z]+|[.-]\d+)$/.test(rest);
  const known = sceneNumbers(project)
    .map(clean)
    .filter((n) => n && t.startsWith(n) && isShot(t.slice(n.length)))
    .sort((a, b) => b.length - a.length)[0];
  if (known) return known;
  const digits = /^\d+/.exec(t)?.[0];
  return digits && isShot(t.slice(digits.length)) ? digits : undefined;
}

/** Makes the scene with this number, in number order, with blank scenes for a gap at the end. */
function addNumberedScene(project: Project, number: string): Project {
  const wholes = sceneNumbers(project).map((n) => Number(/^\d+/.exec(n)?.[0] ?? 0));
  const last = wholes[wholes.length - 1] ?? 0;
  if (!/^\d+$/.test(number) || Number(number) <= Math.max(0, ...wholes) || last < Math.max(0, ...wholes))
    return insertScene(project, createScene(), number);
  let next = project;
  for (let n = last; n < Number(number); n += 1) next = edits.addScene(createScene())(next);
  return next;
}

/**
 * Applies the rows to a copy of the project. `chosen` gives each column's
 * field; the first row is the header and is not imported.
 */
export function planImport(project: Project, rows: string[][], chosen: ImportField[], mode: ImportMode): ImportPlan {
  const header = rows[0] ?? [];
  const body = rows.slice(1);
  const style = project.settings.general.shotIdStyle;
  const existing = new Set(project.scenes.flatMap((s) => s.shots.map((shot) => shot.id)));
  const touched = new Set<string>();
  let next = project;
  const newColumns: CustomField[] = [];
  const mapping = chosen.map((field, i) => {
    if (field !== "new") return field;
    const added = customFieldFor(customFields(next), header[i] ?? "", body.map((row) => row[i] ?? ""));
    newColumns.push(added);
    next = addCustomField(added)(next);
    return added.id as ImportField;
  });
  const columns = allColumns(next);
  let newShots = 0;
  let repeatedRows = 0;
  let sceneIndex = -1;

  const sceneCol = mapping.indexOf("scene");
  const shotCol = mapping.indexOf("shot");

  // The setup first, so a value it already gives the shot isn't written on the shot too.
  const writeOrder = mapping.map((_, i) => i).sort((a, b) => Number(mapping[b] === "setup") - Number(mapping[a] === "setup"));

  /** Writes a row's cells to a shot. */
  const writeRow = (row: string[], shotId: string) =>
    writeOrder.forEach((i) => {
      const field = mapping[i]!;
      const text = (row[i] ?? "").trim();
      if (field === "skip" || field === "scene" || field === "shot" || !text) return;
      const found = edits.findShot(next, shotId);
      if (!found) return;
      if (HEADING_FIELDS.includes(field as (typeof HEADING_FIELDS)[number])) {
        // A heading cell that differs from the scene becomes the shot's own value.
        const f = field as (typeof HEADING_FIELDS)[number];
        if (norm(found.shot.own?.[f] ?? found.scene.heading[f]) !== norm(text)) next = edits.setShotOwn(shotId, f, text)(next);
        return;
      }
      if (field === "color") {
        if (/^#?[0-9a-f]{6}$/i.test(text)) next = edits.updateShot(shotId, (s) => ({ ...s, color: text.startsWith("#") ? text : `#${text}` }))(next);
        return;
      }
      const column = columns.find((c) => c.id === field);
      if (!column?.write) return;
      const value = field === "status" || field === "priority" ? choiceWord(field, text) : text;
      // A value the shot already shows, its own or the scene's, stays as it is.
      if (INHERITED.includes(field) && norm(column.read(next, found.scene, found.shot).text) === norm(value)) return;
      next = column.write(next, found.shot, value)(next);
    });

  /** Rows with no shot number, added after the numbered ones so they can't take a number a later row has. */
  const unnumbered: { row: string[]; sceneId: string }[] = [];

  for (const row of body) {
    const heading: Partial<SceneHeading> = {};
    for (const f of HEADING_FIELDS) {
      const text = (row[mapping.indexOf(f)] ?? "").trim();
      if (text) heading[f] = text;
    }
    const shotText = shotCol >= 0 ? (row[shotCol] ?? "").trim() : "";

    // Which scene: a number, a slugline, the one in the shot ID when the file
    // names no scenes, or the scene above when blank.
    const sceneText = sceneCol >= 0 ? (row[sceneCol] ?? "").trim() : "";
    if (sceneText) {
      // A scene's own number as typed first, then the number read from the cell.
      const number = findSceneByNumber(next, sceneText) >= 0 ? sceneText : readSceneNumber(sceneText);
      const parsed = parseSceneHeading(sceneText)?.heading;
      if (number) {
        if (findSceneByNumber(next, number) < 0) next = addNumberedScene(next, number);
        sceneIndex = findSceneByNumber(next, number);
        if (parsed) Object.assign(heading, { ...parsed, ...heading });
      } else {
        const wanted = norm(sceneText);
        sceneIndex = next.scenes.findIndex(
          (s) => norm([s.heading.indicator, s.heading.location].filter(Boolean).join(" ") + (s.heading.time ? ` - ${s.heading.time}` : "")) === wanted
        );
        if (sceneIndex < 0) {
          sceneIndex = next.scenes.length;
          if (parsed) Object.assign(heading, { ...parsed, ...heading });
          else heading.location ??= sceneText;
        }
      }
    } else if (sceneIndex < 0 || sceneCol < 0) {
      const number = sceneOfShotId(next, shotText);
      if (number) {
        if (findSceneByNumber(next, number) < 0) next = addNumberedScene(next, number);
        sceneIndex = findSceneByNumber(next, number);
      } else if (sceneIndex < 0) sceneIndex = Math.max(0, next.scenes.length - 1);
    }
    if (sceneIndex >= next.scenes.length) next = edits.addScene(createScene())(next);
    // A blank scene takes the row's heading.
    const scene = next.scenes[sceneIndex]!;
    const blankHeading = !scene.heading.indicator && !scene.heading.location && !scene.heading.time;
    if (blankHeading && Object.keys(heading).length) {
      next = edits.updateScene(scene.id, (s) => ({ ...s, heading: { ...s.heading, ...heading } }))(next);
    }

    const key = shotText ? toShotIdStyle(shotKey(shotText, sceneNumber(next, sceneIndex)), style) : "";
    if (!key) {
      // A row with only scene cells adds a scene, not an empty shot.
      const hasShotData = mapping.some((f, i) => f !== "skip" && f !== "scene" && !HEADING_FIELDS.includes(f as never) && (row[i] ?? "").trim());
      if (hasShotData) unnumbered.push({ row, sceneId: scene.id });
      continue;
    }

    // Which shot: the same ID in this scene when updating, else a new one.
    const shots = next.scenes[sceneIndex]!.shots;
    let at = findShotBySuffix(next, sceneIndex, key);
    if (at < 0 && mode === "update") at = shots.findIndex((s, i) => existing.has(s.id) && clean(shotNumber(next, sceneIndex, i)) === clean(shotText));
    let shot = mode === "update" ? shots[at] : undefined;
    if (!shot) {
      shot = createShot(next);
      // Adding every row: a number that's taken counts on at the end instead.
      next = at >= 0 ? edits.addShot(scene.id, shot)(next) : insertShot(next, sceneIndex, shot, key);
      newShots += 1;
    } else if (touched.has(shot.id)) repeatedRows += 1;
    touched.add(shot.id);
    writeRow(row, shot.id);
  }

  for (const { row, sceneId } of unnumbered) {
    const shot = createShot(next);
    const before = next;
    const added = edits.addShot(sceneId, shot)(next);
    next = added;
    writeRow(row, shot.id);
    // Only the scene's own values, as in this app's CSV for a scene with no shots: not a shot.
    if (next === added && shotCol >= 0) next = before;
    else newShots += 1;
  }

  /** All of a shot, and the day it is on. */
  const whole = (p: Project, shot: Shot) => JSON.stringify([shot, placeOf(p, shot.id)?.day.id]);
  const was = new Map(project.scenes.flatMap((s) => s.shots.map((shot) => [shot.id, whole(project, shot)])));
  const matched = next.scenes.flatMap((s) => s.shots).filter((s) => existing.has(s.id) && touched.has(s.id));
  const updatedShots = matched.filter((s) => whole(next, s) !== was.get(s.id)).length;
  return {
    project: next,
    newScenes: next.scenes.length - project.scenes.length,
    updatedShots,
    unchangedShots: matched.length - updatedShots,
    newShots,
    repeatedRows,
    skippedColumns: header.filter((_, i) => mapping[i] === "skip" && header[i]!.trim()),
    newSetups: countSetups(next) - countSetups(project),
    newColumns,
    mapping,
  };
}
