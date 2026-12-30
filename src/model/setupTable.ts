/*
 * The Setups side of the shot-list table: one row per setup, with the values
 * it gives its shots. A dim value comes from the scene.
 */
import { cameraNames, effectiveSetup, effectiveShot } from "./captions";
import { choiceLabel, keyForText } from "./registry";
import { EXTRA_FIELDS, fieldOn, type SceneList } from "./shotFields";
import { sceneNumber } from "./numbering";
import { roomOf } from "./rooms";
import { dayText, daysOf, moveInShooting, sendToTyped, setupItems, setupsInShooting, setupStarts } from "./schedule";
import { findSetup, setSetupValue, setupMinutes, setupNamed, shotsOf, updateSetup } from "./setups";
import { shotIdLabel } from "./shotList";
import { camerasFromLenses, camerasFromNames, formatClock, formatMinutes, joined, lensText, parseMinutes, splitList, splitTags, type CellValue, type TableColumn } from "./shotTable";
import type { CameraRow, Project, Scene, Setup, SetupDefaults } from "./types";

export type SetupColumn = TableColumn<Setup>;

/** The IDs of the shots in a setup: 3B, 3C. */
export const setupShotIds = (project: Project, scene: Scene, setup: Setup): string[] => {
  const sceneIndex = project.scenes.indexOf(scene);
  return shotsOf(scene, setup.id).map((shot) => shotIdLabel(project, sceneIndex, scene.shots.indexOf(shot)));
};

/** A new name for a setup. A blank one, or one its scene already has, leaves it as it was. */
export const renameSetup =
  (setupId: string, text: string) =>
  (project: Project): Project => {
    const scene = project.scenes.find((s) => s.setups?.some((setup) => setup.id === setupId));
    const name = text.trim();
    const taken = scene && setupNamed(scene, name);
    return !name || (taken && taken.id !== setupId) ? project : updateSetup(setupId, (s) => (s.name === name ? s : { ...s, name }))(project);
  };

/** Stores a setup's description or time; undefined clears it. */
export const setSetupInfo = <K extends "description" | "minutes">(setupId: string, key: K, value: Setup[K]) =>
  updateSetup(setupId, (setup) => {
    if (setup[key] === value) return setup;
    const { [key]: _before, ...rest } = setup;
    return (value === undefined || value === "" ? rest : { ...rest, [key]: value }) as Setup;
  });

/** A value the setup gives its shots. */
function valueColumn<K extends keyof SetupDefaults>(
  field: K,
  id: string,
  label: string,
  width: number,
  show: (value: SetupDefaults[K], project: Project) => string,
  parse: (text: string, project: Project, current: SetupDefaults[K]) => SetupDefaults[K]
): SetupColumn {
  return {
    id,
    label,
    width,
    read: (project, scene, setup): CellValue => {
      const value = (effectiveSetup(scene, setup.defaults) as SetupDefaults)[field];
      const inherited = setup.defaults[field] === undefined;
      const chips = Array.isArray(value) && field !== "cameras" ? { chips: value as string[] } : {};
      return { text: show(value, project), inherited, ...(inherited ? { from: "the scene" } : {}), ...chips };
    },
    write: (project, setup, text) => {
      const scene = project.scenes.find((s) => s.setups?.some((other) => other.id === setup.id));
      const current = scene ? (effectiveSetup(scene, setup.defaults) as SetupDefaults)[field] : undefined;
      return setSetupValue(setup.id, field, text.trim() ? parse(text, project, current) : undefined);
    },
  };
}

const list = (field: "movement" | "system" | "audio" | SceneList, label: string, width: number): SetupColumn => ({ ...valueColumn(field, field, label, width, (v) => joined(v), (t) => splitTags(t)), tags: field });

const LENS = valueColumn("cameras", "lens", "Lens", 7, lensText, (t, _p, cur) => camerasFromLenses(t, cur as CameraRow[]));

/** Each camera with every lens the setup's shots have on it. */
function camerasUsed(scene: Scene, setup: Setup): CameraRow[] {
  const used: CameraRow[] = [];
  const add = (cameras: CameraRow[]) =>
    cameras.forEach(({ name, lenses }, i) => {
      // One without a name goes by its place.
      const same = name ? used.find((one) => one.name === name) : used[i];
      if (same) same.lenses = [...new Set([...same.lenses, ...lenses])];
      else used.push({ name, lenses });
    });
  // The setup's own cameras come first, in their order.
  add(((effectiveSetup(scene, setup.defaults) as SetupDefaults).cameras ?? []).map(({ name }) => ({ name, lenses: [] })));
  for (const shot of shotsOf(scene, setup.id)) add(effectiveShot(scene, shot).cameras);
  return used;
}

const COLUMNS: SetupColumn[] = [
  { id: "setup", label: "Setup", width: 5.5, read: (_p, _s, setup) => ({ text: setup.name }), write: (_p, setup, text) => renameSetup(setup.id, text) },
  {
    id: "description",
    label: "Description",
    width: 16,
    read: (_p, _s, setup) => ({ text: setup.description ?? "" }),
    write: (_p, setup, text) => setSetupInfo(setup.id, "description", text.trim()),
  },
  {
    id: "shots",
    label: "Shots",
    width: 8,
    readOnly: true,
    read: (project, scene, setup) => {
      const ids = setupShotIds(project, scene, setup);
      return { text: joined(ids), chips: ids };
    },
  },
  {
    id: "minutes",
    label: "Est. time",
    width: 5,
    // Without a time of its own, its shots' estimates added up.
    read: (_p, scene, setup) => ({ text: formatMinutes(setupMinutes(scene, setup)), inherited: setup.minutes === undefined, from: "its shots' estimates" }),
    write: (_p, setup, text) => setSetupInfo(setup.id, "minutes", parseMinutes(text)),
  },
  { id: "room", label: "Room", width: 7, readOnly: true, read: (project, _s, setup) => ({ text: roomOf(project, setup)?.name ?? "" }) },
  valueColumn("cameras", "camera", "Camera", 5, (v) => joined(cameraNames(v ?? [])), (t, _p, cur) => camerasFromNames(t, cur as CameraRow[])),
  {
    ...LENS,
    // Its shots can have others than it gives them, and what to bring is all of theirs.
    read: (project, scene, setup) => {
      const own = LENS.read(project, scene, setup);
      const used = lensText(camerasUsed(scene, setup));
      return used && used !== own.text ? { text: used, inherited: true, from: "its shots" } : own;
    },
  },
  list("movement", "Movement", 7),
  list("system", "System", 7),
  ...EXTRA_FIELDS.flatMap((f): SetupColumn[] => {
    if (!f.inherits) return [];
    return [f.list ? list(f.id, f.label, f.width) : valueColumn(f.id, f.id, f.label, f.width, (v) => v ?? "", (t) => t.trim())];
  }),
  list("audio", "Audio", 6),
  valueColumn("fps", "fps", "FPS", 3.5, (v) => v ?? "", (t) => t.trim()),
  valueColumn("sync", "sync", "Sync", 4.5, (v, p) => choiceLabel("sync", v, p.settings.lists), (t, p) => keyForText("sync", t, p.settings.lists)),
  {
    id: "date",
    label: "Day",
    width: 6.5,
    read: (project, scene, setup) => ({ text: joined(daysOf(project, setupItems(scene, setup)).map((day) => dayText(project, day))) }),
    // Two days in one cell say where its shots are, and don't send them anywhere.
    write: (project, setup, text) => {
      const found = findSetup(project, setup.id);
      return found && splitList(text).length < 2 ? sendToTyped(setupItems(found.scene, found.setup), splitList(text)) : (p) => p;
    },
  },
];

/** What planning a setup usually needs. The rest can be shown from the Columns menu. */
const USUAL = ["setup", "description", "shots", "minutes", "camera", "lens", "movement", "system", "lighting", "date"];
const RANK = [...USUAL, ...COLUMNS.map((c) => c.id).filter((id) => !USUAL.includes(id))];

/** Columns only the shooting order has: the place, which can be typed over, the start time and the scene. */
const ORDER_COLUMNS: SetupColumn[] = [
  {
    id: "place",
    label: "#",
    width: 5,
    read: (project, _s, setup) => ({ text: String(setupsInShooting(project).findIndex((f) => f.setup.id === setup.id) + 1) }),
    write: (_p, setup, text) => {
      const to = Number(text.trim());
      return text.trim() && Number.isFinite(to) ? moveInShooting(setup.id, Math.round(to) - 1) : (p) => p;
    },
  },
  {
    id: "start",
    label: "Start",
    width: 5.5,
    readOnly: true,
    read: (project, _s, setup) => {
      const start = setupStarts(project).get(setup.id);
      return { text: start === undefined ? "" : formatClock(project, start) };
    },
  },
  {
    id: "scene",
    label: "Scene",
    width: 9,
    readOnly: true,
    read: (project, scene) => ({ text: [sceneNumber(project, project.scenes.indexOf(scene)), scene.heading.location].filter(Boolean).join(" ") }),
  },
];

/** Every setup column in use in this project, in order. */
export const setupColumns = (project: Project, shooting = false): SetupColumn[] => [
  ...(shooting ? ORDER_COLUMNS.filter((c) => c.id !== "start" || fieldOn(project, "estimatedMinutes")) : []),
  ...RANK.map((id) => COLUMNS.find((c) => c.id === id)!).filter((c) => (c.id === "room" ? !!project.rooms?.length : fieldOn(project, c.id === "minutes" ? "estimatedMinutes" : c.id))),
];

/** Whether a column starts out shown. Those always there can't be hidden. */
export const setupColumnUsual = (id: string) => USUAL.includes(id) || id === "start" || setupColumnFixed(id);
export const setupColumnFixed = (id: string) => id === "setup" || id === "place" || id === "scene";
