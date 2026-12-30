/*
 * The shot-list table: its columns, how each cell reads and writes, pasting a
 * block of cells, and filters. Columns match the CSV export.
 */
import { customFields, customNumber, customText, writeCustom } from "./customFields";
import { EXTRA_FIELDS, fieldOn, type ShotList } from "./shotFields";
import { revisionLabel } from "./revisions";
import { cameraNames, effectiveShot } from "./captions";
import * as edits from "./edits";
import { formatEighths, formatPageRange, shotLength } from "./pageLength";
import { choiceEntries, choiceLabel, keyForText, keyForTypedText } from "./registry";
import { sceneNumber } from "./numbering";
import { linkShotByName, pickCamera, setupOf } from "./setups";
import { daysOf, daysText, everyTime, placeOf, sendToTyped } from "./schedule";
import { shotIdLabel } from "./shotList";
import type { SuggestionField } from "./suggestions";
import type { CameraRow, CustomField, ListEntry, Project, Scene, ShootDay, Shot, ShotOwn } from "./types";

export type CellValue = {
  text: string;
  /** Shown dim and italic: the value comes from the setup or scene. */
  inherited?: boolean;
  /** Where an inherited value comes from, shown on hover. */
  from?: string;
  /** What was planned, when this is what it was filmed with instead. */
  planned?: string;
  /** Shown as chips. */
  chips?: string[];
};

/** A column of a table whose rows are shots, or setups. */
export type TableColumn<Row = Shot> = {
  id: string;
  label: string;
  /** Width in rem. */
  width: number;
  /** Read-only cells cannot be typed in or pasted into. */
  readOnly?: boolean;
  /** Holds tags, and offers this list while typing. */
  tags?: SuggestionField | "tags";
  /** Cycles on click instead of opening an editor. */
  cycles?: "status" | "priority" | "check";
  /** What the column sorts by, when that isn't its text. */
  sortBy?: (project: Project, scene: Scene, row: Row) => number | undefined;
  /** The separate values in a cell's text, for filters. */
  parts?: (text: string) => string[];
  read: (project: Project, scene: Scene, row: Row) => CellValue;
  /** The edit for typed or pasted text. Empty text clears the row's own value. */
  write?: (project: Project, row: Row, text: string) => edits.Edit;
};

const SEP = "; ";
const LENS_SEP = " + ";
export const splitList = (text: string) =>
  text
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
/** Tags, where a comma ends one as well. */
export const splitTags = (text: string) => splitList(text.replace(/,/g, ";"));
export const joined = (values: string[] | undefined) => (values ?? []).filter(Boolean).join(SEP);

/** Text of tags that are all done, so what is typed next is another. */
export const endTag = (text: string) => (text ? text + SEP : "");

/** Sets a shot field; empty text removes it. */
const setField =
  <K extends keyof Shot>(key: K, value: Shot[K] | undefined) =>
  (shotId: string): edits.Edit =>
    edits.updateShot(shotId, (shot) => {
      const next = { ...shot };
      if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) delete next[key];
      else next[key] = value;
      return next;
    });

/** A plain text field on the shot. */
function textColumn(id: keyof Shot & string, label: string, width: number): TableColumn {
  return {
    id,
    label,
    width,
    read: (_p, _scene, shot) => ({ text: String(shot[id] ?? "").trim() }),
    write: (_p, shot, text) => setField(id, text.trim() as Shot[typeof id])(shot.id),
  };
}

/** A list of tags on the shot. */
function listColumn(id: "cast" | ShotList, label: string, width: number): TableColumn {
  return {
    id,
    label,
    width,
    tags: id as SuggestionField,
    read: (_p, _s, shot) => ({ text: joined(shot[id]), chips: shot[id] ?? [] }),
    write: (_p, shot, text) => setField(id, splitTags(text))(shot.id),
  };
}

/** Where a shot's value comes from when it isn't its own. */
function sourceOf(scene: Scene, shot: Shot, id: keyof ShotOwn): string {
  const setup = setupOf(scene, shot);
  return setup && id in setup.defaults ? `setup ${setup.name}` : "the scene";
}

/** A field the shot takes from its setup or scene unless it has its own. */
function inheritedColumn<K extends keyof ShotOwn>(
  id: K,
  label: string,
  width: number,
  show: (value: NonNullable<ShotOwn[K]> | undefined, project: Project) => string,
  parse: (text: string, project: Project, current: NonNullable<ShotOwn[K]> | undefined) => NonNullable<ShotOwn[K]>,
  asChips = false
): TableColumn {
  return {
    id,
    label,
    width,
    ...(asChips && { tags: id as SuggestionField }),
    read: (project, scene, shot) => {
      const e = effectiveShot(scene, shot) as Record<string, unknown>;
      const value = e[id] as NonNullable<ShotOwn[K]> | undefined;
      const text = show(value, project);
      const inherited = shot.own?.[id] === undefined;
      const from = inherited ? { from: sourceOf(scene, shot, id) } : {};
      return asChips && Array.isArray(value) ? { text, inherited, ...from, chips: value as string[] } : { text, inherited, ...from };
    },
    write: (project, shot, text) => {
      const found = edits.findShot(project, shot.id);
      const current = found ? (effectiveShot(found.scene, shot) as Record<string, unknown>)[id] : undefined;
      return edits.setShotOwn(shot.id, id, text.trim() ? parse(text, project, current as NonNullable<ShotOwn[K]> | undefined) : undefined);
    },
  };
}

/** Typed labels become choice keys; new tags join the project's list. */
function tagEdit(project: Project, shot: Shot, text: string): edits.Edit {
  const known: ListEntry[] = project.settings.lists.tags ?? [];
  const added = [...known];
  const keys = splitTags(text).map((label) => {
    const hit = added.find((tag) => tag.key === label || tag.label.toLowerCase() === label.toLowerCase());
    if (hit) return hit.key;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
    const tag = { key: `custom:${slug}`, label };
    added.push(tag);
    return tag.key;
  });
  const setTags = setField("tags", [...new Set(keys)])(shot.id);
  if (added.length === known.length) return setTags;
  return (p) => setTags(edits.updateSettings((s) => ({ ...s, lists: { ...s.lists, tags: added } }))(p));
}

/** A status or priority from its label or key; unknown text leaves it as it was. */
function choiceEdit(field: "status" | "priority", project: Project, shot: Shot, text: string): edits.Edit {
  const wanted = text.trim().toLowerCase();
  const hit = choiceEntries(field, project.settings.lists).find((e) => e.key.toLowerCase() === wanted || e.label.toLowerCase() === wanted);
  return hit ? edits.updateShot(shot.id, (s) => ({ ...s, [field]: hit.key })) : (p) => p;
}

/** A status's or priority's place in its list. */
const choiceRank = (field: "status" | "priority", project: Project, shot: Shot) =>
  choiceEntries(field, project.settings.lists).findIndex((e) => e.key === shot[field]);

/** "20", "20m", "1h", "1h 10m" → minutes. */
export function parseMinutes(text: string): number | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return undefined;
  const h = /(\d+(?:\.\d+)?)\s*h/.exec(t);
  const m = /(\d+(?:\.\d+)?)\s*m/.exec(t);
  if (h || m) return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

export function formatMinutes(minutes: number | undefined): string {
  if (minutes === undefined) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

/** Minutes after midnight as a time of day: 8:40 AM, or 08:40 on a 24 hour clock. */
export function formatClock({ settings }: Project, minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  if (settings.general.clock === "24") return `${String(h).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** A typed time of day as "14:30": 2:30 pm, 230p, 14:30, 1430 or 14. Undefined when it isn't one. */
export function parseClock(text: string): string | undefined {
  const typed = /^(\d{1,2}?)(?:[:. ]?(\d{2}))?\s*(?:([ap])\.?m?\.?)?$/i.exec(text.trim());
  if (!typed) return undefined;
  const [h, m, half] = [Number(typed[1]), Number(typed[2] ?? 0), typed[3]?.toLowerCase()];
  if (m > 59 || h > 23 || (half && (h < 1 || h > 12))) return undefined;
  return `${String(half ? (h % 12) + (half === "p" ? 12 : 0) : h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Camera names typed as "A; B". Each row keeps its lenses by position. */
export function camerasFromNames(text: string, current: CameraRow[] = []): CameraRow[] {
  return splitList(text).map((name, i) => ({ name, lenses: current[i]?.lenses ?? [] }));
}

/** Lenses typed as "35mm + 50mm; 85mm": one group per camera, by position. */
export function camerasFromLenses(text: string, current: CameraRow[] = []): CameraRow[] {
  const groups = text.split(";").map((g) => g.split("+").map((l) => l.trim()).filter(Boolean));
  const count = Math.max(groups.length, current.length);
  return Array.from({ length: count }, (_, i) => ({ name: current[i]?.name ?? "", lenses: groups[i] ?? [] })).filter(
    (row) => row.name || row.lenses.length > 0
  );
}

/** Lenses as typed: "35mm + 50mm; 85mm". */
export const lensText = (cameras: CameraRow[] | undefined) => (cameras ?? []).map((row) => row.lenses.join(LENS_SEP)).filter(Boolean).join(SEP);

/** The one camera of the shot's setup that this text names, when the shot follows a setup with several. */
function namedCamera(project: Project, shot: Shot, text: string): number | undefined {
  const scene = edits.findShot(project, shot.id)?.scene;
  const cameras = (scene && setupOf(scene, shot)?.defaults.cameras) ?? [];
  const at = cameras.findIndex((camera) => camera.name && camera.name.toLowerCase() === text.trim().toLowerCase());
  return cameras.length > 1 && at >= 0 ? at : undefined;
}

/** One of the project's own columns. */
const customColumn = (field: CustomField): TableColumn => ({
  id: field.id,
  label: field.label,
  width: Math.max(field.kind === "checkbox" ? 4.5 : field.kind === "number" ? 5 : 8, Math.min(12, field.label.length * 0.5 + 1.5)),
  ...(field.kind === "checkbox" ? { cycles: "check" as const } : {}),
  ...(field.kind === "number" ? { sortBy: (_p: Project, _s: Scene, shot: Shot) => customNumber(shot.custom?.[field.id]) } : {}),
  read: (_p, _s, shot) => ({ text: customText(field, shot) }),
  write: (_p, shot, text) => writeCustom(shot.id, field.id, text),
});

/** Every column this project can have, whether or not it's turned on: the app's, then its own. */
export const allColumns = (project: Project): TableColumn[] => [...TABLE_COLUMNS, ...customFields(project).map(customColumn)];

/** The table's columns for this project: those turned on in Settings, and Revision only while revisions are tracked. */
export const projectColumns = (project: Project) =>
  allColumns(project).filter((c) => (c.id === "revision" ? !!project.settings.revisions?.enabled : fieldOn(project, c.id)));

const CAMERA_COLUMN = inheritedColumn("cameras", "Camera", 5, (v) => joined(cameraNames(v ?? [])), (t, _p, cur) => camerasFromNames(t, cur));

const ALL_COLUMNS: TableColumn[] = [
  {
    id: "shot",
    label: "Shot",
    width: 4.5,
    readOnly: true,
    sortBy: (project, scene, shot) => project.scenes.indexOf(scene) * 1e5 + scene.shots.indexOf(shot),
    read: (project, scene, shot) => {
      const sceneIndex = project.scenes.indexOf(scene);
      return { text: shotIdLabel(project, sceneIndex, scene.shots.indexOf(shot)) };
    },
  },
  {
    id: "revision",
    label: "Revision",
    width: 6,
    readOnly: true,
    read: (_p, _s, shot) => ({ text: shot.revision ? revisionLabel(shot.revision) : "" }),
  },
  {
    id: "status",
    label: "Status",
    width: 6.5,
    cycles: "status",
    sortBy: (p, _s, shot) => choiceRank("status", p, shot),
    read: (p, _s, shot) => ({ text: choiceLabel("status", shot.status, p.settings.lists) }),
    write: (p, shot, text) => choiceEdit("status", p, shot, text),
  },
  {
    id: "priority",
    label: "Priority",
    width: 7.5,
    cycles: "priority",
    sortBy: (p, _s, shot) => choiceRank("priority", p, shot),
    read: (p, _s, shot) => ({ text: choiceLabel("priority", shot.priority, p.settings.lists) }),
    write: (p, shot, text) => choiceEdit("priority", p, shot, text),
  },
  textColumn("type", "Shot type", 5),
  {
    id: "angle",
    label: "Angle",
    width: 7,
    read: (p, _s, shot) => ({ text: choiceLabel("angle", shot.angle, p.settings.lists) }),
    write: (p, shot, text) => setField("angle", keyForTypedText("angle", text, p.settings.lists))(shot.id),
  },
  textColumn("subject", "Subject", 7),
  listColumn("cast", "Cast", 8),
  textColumn("additionalInfo", "Additional info", 8),
  {
    id: "tags",
    label: "Tags",
    width: 8,
    tags: "tags",
    read: (p, _s, shot) => {
      const labels = (shot.tags ?? []).map((tag) => choiceLabel("tags", tag, p.settings.lists));
      return { text: joined(labels), chips: labels };
    },
    write: tagEdit,
  },
  {
    id: "setup",
    label: "Setup",
    width: 5,
    read: (_p, scene, shot) => ({ text: setupOf(scene, shot)?.name ?? "" }),
    write: (_p, shot, text) => linkShotByName(shot.id, text),
  },
  {
    id: "estimatedMinutes",
    label: "Est. time",
    width: 5,
    sortBy: (_p, _s, shot) => shot.estimatedMinutes,
    read: (_p, _s, shot) => ({ text: formatMinutes(shot.estimatedMinutes) }),
    write: (_p, shot, text) => setField("estimatedMinutes", parseMinutes(text))(shot.id),
  },
  inheritedColumn("movement", "Movement", 7, (v) => joined(v), (t) => splitTags(t), true),
  inheritedColumn("system", "System", 7, (v) => joined(v), (t) => splitTags(t), true),
  {
    ...CAMERA_COLUMN,
    id: "camera",
    parts: splitList,
    // A camera of its setup is picked rather than typed in again.
    write: (project, shot, text) => {
      if (shot.own?.cameras) return CAMERA_COLUMN.write!(project, shot, text);
      const at = namedCamera(project, shot, text);
      return at !== undefined || !text.trim() ? pickCamera(shot.id, at) : CAMERA_COLUMN.write!(project, shot, text);
    },
  },
  {
    ...inheritedColumn(
      "cameras",
      "Lens",
      7,
      lensText,
      (t, _p, cur) => camerasFromLenses(t, cur)
    ),
    id: "lens",
    parts: (text) => splitList(text.replace(/\+/g, ";")),
  },
  inheritedColumn("audio", "Audio", 6, (v) => joined(v), (t) => splitTags(t), true),
  inheritedColumn("fps", "FPS", 3.5, (v) => v ?? "", (t) => t.trim()),
  inheritedColumn(
    "sync",
    "Sync",
    4.5,
    (v, p) => choiceLabel("sync", v, p.settings.lists),
    (t, p) => keyForText("sync", t, p.settings.lists)
  ),
  {
    id: "date",
    label: "Day",
    width: 6.5,
    sortBy: (project, _s, shot) => placeOf(project, shot.id)?.dayIndex,
    parts: splitList,
    read: (project, _s, shot) => ({ text: daysText(project, shot.id) }),
    write: (_p, shot, text) => sendToTyped([shot.id], splitList(text)),
  },
  textColumn("notes", "Notes", 10),
  inheritedColumn("indicator", "INT/EXT", 5, (v) => v ?? "", (t) => t.trim()),
  inheritedColumn("location", "Location", 9, (v) => v ?? "", (t) => t.trim()),
  inheritedColumn("time", "Time of day", 6, (v) => v ?? "", (t) => t.trim()),
  ...EXTRA_FIELDS.map((f): TableColumn => {
    if (!f.list) return f.inherits ? inheritedColumn(f.id, f.label, f.width, (v) => v ?? "", (t) => t.trim()) : textColumn(f.id, f.label, f.width);
    return f.inherits ? inheritedColumn(f.id, f.label, f.width, (v) => joined(v), (t) => splitTags(t), true) : listColumn(f.id, f.label, f.width);
  }),
  {
    id: "pages",
    label: "Pages",
    width: 4.5,
    readOnly: true,
    read: (p, _s, shot) => ({ text: formatPageRange(shotLength(p, shot.id).pages).replace(/^pages? /, "") }),
  },
  {
    id: "eighths",
    label: "Eighths",
    width: 4.5,
    readOnly: true,
    sortBy: (p, _s, shot) => {
      const length = shotLength(p, shot.id);
      return length.lineCount > 0 ? length.eighths : undefined;
    },
    read: (p, _s, shot) => {
      const length = shotLength(p, shot.id);
      return { text: length.lineCount > 0 ? formatEighths(length.eighths) : "" };
    },
  },
  {
    id: "lines",
    label: "Lines",
    width: 3.5,
    readOnly: true,
    read: (p, _s, shot) => ({ text: String(shotLength(p, shot.id).lineCount) }),
  },
];

/** The table's starting column order. Columns not named here follow, in the order above. */
const DEFAULT_COLUMN_ORDER = [
  "shot", "status", "priority", "type", "angle", "subject", "movement", "additionalInfo", "system", "cast", "tags",
  "notes", "date", "pages", "eighths", "setup", "estimatedMinutes", "camera", "lens",
  ...EXTRA_FIELDS.filter((f) => f.group === "camera").map((f) => f.id),
  "audio", "fps", "sync",
  ...EXTRA_FIELDS.filter((f) => f.group === "sound").map((f) => f.id),
  ...EXTRA_FIELDS.filter((f) => f.group === "departments").map((f) => f.id),
  "indicator", "location", "time", "lines",
];
const rank = (id: string) => {
  const at = DEFAULT_COLUMN_ORDER.indexOf(id);
  return at < 0 ? DEFAULT_COLUMN_ORDER.length : at;
};
export const TABLE_COLUMNS: TableColumn[] = ALL_COLUMNS.map((c, i) => ({ c, i }))
  .sort((a, b) => rank(a.c.id) - rank(b.c.id) || a.i - b.i)
  .map(({ c }) => c);

/**
 * Columns in the user's order. The first column always stays first; columns the
 * saved order doesn't name (added later) keep their place after the one before them.
 */
export function orderColumns<T extends { id: string }>(columns: T[], order: string[]): T[] {
  const [first, ...rest] = columns;
  if (!first) return [];
  return [first, ...fullOrder(rest.map((c) => c.id), order).flatMap((id) => rest.find((c) => c.id === id) ?? [])];
}

/** The saved order with the columns it doesn't name put in, each after the one before it. Those not in use now keep their place. */
export function fullOrder(ids: string[], order: string[]): string[] {
  const full = [...order];
  ids.forEach((id, i) => {
    if (!full.includes(id)) full.splice(i > 0 ? full.indexOf(ids[i - 1]!) + 1 : 0, 0, id);
  });
  return full;
}

/** The order after moving one column to just before (or after) another. */
export function moveColumn(order: string[], id: string, target: string, after: boolean): string[] {
  if (id === target) return order;
  const without = order.filter((c) => c !== id);
  const at = without.indexOf(target);
  if (at < 0) return order;
  without.splice(after ? at + 1 : at, 0, id);
  return without;
}

/* ---------- grouping by day ---------- */

export type DayGroup = {
  /** Missing for shots on no day. */
  day?: ShootDay;
  items: { scene: Scene; sceneIndex: number; shot: Shot }[];
};

/** Shown shots under every day they are on, in the order they are shot. Those on no day come last, in script order. */
export function groupByDay(project: Project, rows: TableScene[]): DayGroup[] {
  const items = rows.flatMap(({ scene, sceneIndex, shots }) => shots.map((shot) => ({ scene, sceneIndex, shot })));
  const isOn = (id: string, day: ShootDay | undefined) => (day ? daysOf(project, [id]).includes(day) : !placeOf(project, id));
  const indexOn = (id: string, day: ShootDay | undefined) => placeOf(project, everyTime(project, [id]).find((one) => placeOf(project, one)!.day === day) ?? id)?.index ?? 0;
  return [...(project.days ?? []), undefined]
    .map((day): DayGroup => ({ day, items: items.filter(({ shot }) => isOn(shot.id, day)).sort((a, b) => indexOn(a.shot.id, day) - indexOn(b.shot.id, day)) }))
    .filter((group) => group.items.length > 0);
}

/* ---------- filters ---------- */

/** Shows only (or, with `not`, hides) shots with this value in a column. An empty value means a blank cell. */
export type TableFilter = { field: string; not: boolean; value: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const sameFilter = (a: TableFilter, b: TableFilter) => a.field === b.field && a.not === b.not && same(a.value, b.value);

export const filterLabel = (columns: TableColumn[], filter: TableFilter): string =>
  `${columns.find((c) => c.id === filter.field)?.label ?? filter.field}: ${filter.not ? "not " : ""}${filter.value || "blank"}`;

/** The separate values in a shot's cell: each tag, each lens, or its whole text. */
export function cellValues(column: TableColumn, project: Project, scene: Scene, shot: Shot): string[] {
  const { text, chips } = column.read(project, scene, shot);
  return (chips ?? column.parts?.(text) ?? [text]).map((v) => v.trim()).filter(Boolean);
}

/** Columns worth filtering by: not the shot's ID or what is counted from its lines. */
export const canFilter = (column: TableColumn) => !["shot", "pages", "eighths", "lines"].includes(column.id);

/** The values a column can be filtered by, in the order it sorts, with "" last when some cells are blank. */
export function filterValues(project: Project, column: TableColumn): string[] {
  if (column.cycles === "status" || column.cycles === "priority") return choiceEntries(column.cycles, project.settings.lists).map((e) => e.label);
  const seen = new Map<string, { text: string; by?: number }>();
  let blank = false;
  for (const scene of project.scenes) {
    for (const shot of scene.shots) {
      const values = cellValues(column, project, scene, shot);
      if (values.length === 0) blank = true;
      for (const text of values) if (!seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), { text, by: column.sortBy?.(project, scene, shot) });
    }
  }
  if (seen.size === 0) return [];
  const values = [...seen.values()].sort(compareKeys).map((v) => v.text);
  return blank ? [...values, ""] : values;
}

/** A shot passes when it has one of the wanted values in each filtered column, and none of the hidden ones. */
function passesFilters(project: Project, scene: Scene, shot: Shot, filters: TableFilter[], columns: TableColumn[]): boolean {
  const matches = (f: TableFilter) => {
    const column = columns.find((c) => c.id === f.field);
    if (!column) return !f.not;
    const values = cellValues(column, project, scene, shot);
    return f.value ? values.some((v) => same(v, f.value)) : values.length === 0;
  };
  const wanted = filters.filter((f) => !f.not);
  return (
    !filters.some((f) => f.not && matches(f)) &&
    [...new Set(wanted.map((f) => f.field))].every((field) => wanted.some((f) => f.field === field && matches(f)))
  );
}

/* ---------- sorting ---------- */

/** The column rows are sorted by. Only the view changes, never the shot order. */
export type TableSort = { field: string; down: boolean };

type SortKey = { text: string; by?: number };

/** Text with numbers in it by their value: 35mm, 50mm, 100mm; T1.4, T2.8. */
function compareText(a: string, b: string): number {
  const pieces = (text: string) => text.toLowerCase().match(/\d+(?:\.\d+)?|\D+/g) ?? [];
  const [x, y] = [pieces(a), pieces(b)];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const [m, n] = [Number(x[i]), Number(y[i])];
    const order = Number.isNaN(m) || Number.isNaN(n) ? x[i]!.localeCompare(y[i]!) : m - n;
    if (order !== 0) return order;
  }
  return x.length - y.length;
}

/** Numbers first, in order, then text. */
function compareKeys(a: SortKey, b: SortKey): number {
  if (a.by !== undefined && b.by !== undefined) return a.by - b.by;
  if (a.by !== undefined || b.by !== undefined) return a.by !== undefined ? -1 : 1;
  return compareText(a.text, b.text);
}

/** Shots sorted by a column, blank cells last either way. Shots with the same value keep their order. */
export function sortShots<T extends { scene: Scene; shot: Shot }>(project: Project, items: T[], column: TableColumn | undefined, down = false): T[] {
  if (!column) return items;
  const keyed = items.map((item) => ({ item, text: column.read(project, item.scene, item.shot).text, by: column.sortBy?.(project, item.scene, item.shot) }));
  const blank = (k: SortKey) => k.text === "" && k.by === undefined;
  return keyed.sort((a, b) => (blank(a) || blank(b) ? Number(blank(a)) - Number(blank(b)) : compareKeys(a, b) * (down ? -1 : 1))).map((k) => k.item);
}

/* ---------- rows ---------- */

export type TableScene = { scene: Scene; sceneIndex: number; shots: Shot[]; hiddenByFilter: number };

/** Scenes in order with the shots that pass the search (over the given columns) and filters (over `all` of them). */
export function tableRows(project: Project, search: string, filters: TableFilter[], columns: TableColumn[], all = allColumns(project)): TableScene[] {
  const needle = search.trim().toLowerCase();
  return project.scenes.map((scene, sceneIndex) => {
    const heading = `${sceneNumber(project, sceneIndex)} ${scene.heading.indicator} ${scene.heading.location} ${scene.heading.time}`.toLowerCase();
    const filtered = scene.shots.filter((shot) => passesFilters(project, scene, shot, filters, all));
    const shots = needle && !heading.includes(needle)
      ? filtered.filter((shot) => columns.some((c) => c.read(project, scene, shot).text.toLowerCase().includes(needle)))
      : filtered;
    return { scene, sceneIndex, shots, hiddenByFilter: scene.shots.length - filtered.length };
  });
}

/* ---------- pasting ---------- */

/** Cells from a spreadsheet: tab-separated rows, with quoted cells allowed. */
export function parseCellBlock(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const clean = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

/**
 * Fills cells from the anchor rightward and downward over the shown rows and
 * columns. Read-only columns are skipped over (their pasted value is dropped);
 * rows never get added. One combined edit, so it undoes in one step. `find`
 * gives the row with an id.
 */
export function pasteRows<Row>(
  block: string[][],
  rowIds: string[],
  columns: TableColumn<Row>[],
  anchor: { rowId: string; columnId: string },
  find: (project: Project, id: string) => Row | undefined
): edits.Edit {
  const startRow = rowIds.indexOf(anchor.rowId);
  const startCol = columns.findIndex((c) => c.id === anchor.columnId);
  if (startRow < 0 || startCol < 0) return (p) => p;
  return (current) => {
    let next = current;
    block.forEach((cells, r) => {
      const rowId = rowIds[startRow + r];
      if (!rowId) return;
      cells.forEach((text, c) => {
        const column = columns[startCol + c];
        if (!column?.write || column.readOnly) return;
        const row = find(next, rowId);
        if (row === undefined) return;
        next = column.write(next, row, text)(next);
      });
    });
    return next;
  };
}
