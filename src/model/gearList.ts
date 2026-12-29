/*
 * What to bring on each shoot day: cameras, lenses, support, lights and grip
 * gear, added up from the setups, their floor plans and the shots of the day. Gear is used again from
 * setup to setup, so an amount is the most that is needed at once.
 */
import { effectiveSetup, effectiveShot, type EffectiveShot } from "./captions";
import { isGrip, lightLook, lightText, lightType, takesModifier } from "../lib/planLights";
import { planOf } from "./rooms";
import { fieldOn } from "./shotFields";
import { daysOf, placeOf, setupsInShooting } from "./schedule";
import { setupOf, shotsOf } from "./setups";
import { shotIdLabel } from "./shotList";
import type { Project, Setup, ShootDay } from "./types";

export type GearItem = { kind: string; name: string; amount: number; usedIn: string[] };
/** `day` is missing for what is on no day. */
export type GearDay = { day?: ShootDay; items: GearItem[]; setups: number; shots: number };

const KINDS: { kind: string; field: string; read: (values: EffectiveShot) => string[] }[] = [
  { kind: "Camera", field: "camera", read: (v) => v.cameras.map((camera) => camera.name) },
  { kind: "Lens", field: "lens", read: (v) => v.cameras.flatMap((camera) => camera.lenses) },
  { kind: "Support", field: "system", read: (v) => v.system },
  { kind: "Light", field: "lights", read: (v) => v.lights ?? [] },
  { kind: "Grip", field: "grip", read: (v) => v.grip ?? [] },
];

/** "2x C-stand" and "C-stand x2" are two of them. "4x4 floppy" is one. */
export function readAmount(text: string): { name: string; amount: number } {
  const name = text.trim();
  const match = /^(\d{1,3})\s*[x×]\s+(\D.*)$/i.exec(name) ?? /^(.*\D)\s+[x×]\s*(\d{1,3})$/i.exec(name);
  if (!match) return { name, amount: 1 };
  const [count, rest] = /^\d+$/.test(match[1]!) ? [match[1]!, match[2]!] : [match[2]!, match[1]!];
  return Number(count) > 0 ? { name: rest.trim(), amount: Number(count) } : { name, amount: 1 };
}

/** The models of the lights on a setup's floor plan and what is on them, two of the same as an amount of 2. */
function planGear(project: Project, setup: Setup): { kind: string; name: string; amount: number }[] {
  const found = new Map<string, { kind: string; name: string; amount: number }>();
  const add = (kind: string, name: string, amount: number) => {
    const key = `${kind}\n${name.toLowerCase()}`;
    found.set(key, { kind, name: found.get(key)?.name ?? name, amount: (found.get(key)?.amount ?? 0) + amount });
  };
  for (const mark of planOf(project, setup).marks) {
    if (mark.kind !== "shape" || mark.shape !== "light" || lightType(mark.plan) === "Sunlight") continue;
    const models = mark.plan?.models ?? [];
    for (const model of models) {
      const { name, amount } = readAmount(model);
      add(isGrip(mark.plan) ? "Grip" : "Light", name, amount);
    }
    // One written as a model already, such as "Chimera", is that softbox.
    const on = mark.plan?.modifier;
    if (on && takesModifier(lightText(mark.plan)) && !models.some((model) => lightLook(model, true) === on)) add("Light", on === "softbox" ? "Softbox" : "Octabox", 1);
  }
  return [...found.values()];
}

/** What shots are held and lit with, as written: support, lights and grip. */
export const riggingOf = (project: Project, values: EffectiveShot[]): string[] => [
  ...new Set(KINDS.filter(({ kind, field }) => kind !== "Camera" && kind !== "Lens" && fieldOn(project, field)).flatMap(({ read }) => values.flatMap(read)).map((one) => one.trim()).filter(Boolean)),
];

/** One place gear is used: a setup with its shots on one day, or a shot with no setup. */
type Place = { day?: ShootDay; label: string; values: EffectiveShot[]; plan?: ReturnType<typeof planGear>; isSetup: boolean; shots: number };

function places(project: Project, sceneIds: string[] | null): Place[] {
  const wanted = (id: string) => !sceneIds || sceneIds.includes(id);
  const out: Place[] = [];
  /** Each day something is on, or none. */
  const daysFor = (id: string): (ShootDay | undefined)[] => (placeOf(project, id) ? daysOf(project, [id]) : [undefined]);
  const idOf = (sceneIndex: number, shotIndex: number) => shotIdLabel(project, sceneIndex, shotIndex);
  for (const { scene, sceneIndex, setup } of setupsInShooting(project)) {
    if (!wanted(scene.id)) continue;
    const shots = shotsOf(scene, setup.id);
    const plan = planGear(project, setup);
    if (shots.length === 0) {
      const values = effectiveSetup(scene, setup.defaults);
      for (const day of daysFor(setup.id)) out.push({ day, label: setup.name, values: [values], plan, isSetup: true, shots: 0 });
      continue;
    }
    const days = new Map<ShootDay | undefined, Place>();
    for (const shot of shots) {
      if (shot.status === "cut") continue;
      const values = effectiveShot(scene, shot);
      for (const day of daysFor(shot.id)) {
        let place = days.get(day);
        if (!place) days.set(day, (place = { day, label: "", values: [], plan, isSetup: true, shots: 0 }));
        place.values.push(values);
        place.shots += 1;
        place.label += `${place.label ? ", " : ""}${idOf(sceneIndex, scene.shots.indexOf(shot))}`;
      }
    }
    for (const place of days.values()) out.push({ ...place, label: `${setup.name} (${place.label})` });
  }
  project.scenes.forEach((scene, sceneIndex) => {
    if (!wanted(scene.id)) return;
    scene.shots.forEach((shot, i) => {
      if (shot.status === "cut" || setupOf(scene, shot)) return;
      const values = effectiveShot(scene, shot);
      for (const day of daysFor(shot.id)) out.push({ day, label: idOf(sceneIndex, i), values: [values], isSetup: false, shots: 1 });
    });
  });
  return out;
}

/** The gear of each day, in order. What is on no day comes last. */
export function gearList(project: Project, sceneIds: string[] | null = null): GearDay[] {
  const kinds = KINDS.filter(({ field }) => fieldOn(project, field));
  const days = new Map<ShootDay | undefined, { day: GearDay; items: Map<string, GearItem> }>();
  for (const place of places(project, sceneIds)) {
    let entry = days.get(place.day);
    if (!entry) days.set(place.day, (entry = { day: { day: place.day, items: [], setups: 0, shots: 0 }, items: new Map() }));
    entry.day.setups += place.isSetup ? 1 : 0;
    entry.day.shots += place.shots;
    for (const { kind, read } of kinds) {
      const typed = [...new Set(place.values.flatMap(read).map((one) => one.trim()).filter(Boolean))].map(readAmount);
      for (const { name, amount } of [...typed, ...(place.plan ?? []).filter((one) => one.kind === kind)]) {
        const key = `${kind}\n${name.toLowerCase()}`;
        const item = entry.items.get(key);
        if (!item) entry.items.set(key, { kind, name, amount, usedIn: [place.label] });
        else {
          item.amount = Math.max(item.amount, amount);
          if (!item.usedIn.includes(place.label)) item.usedIn.push(place.label);
        }
      }
    }
  }
  const orderOf = (day: ShootDay | undefined) => (day ? project.days!.indexOf(day) : Infinity);
  const rank = (item: GearItem) => KINDS.findIndex((one) => one.kind === item.kind);
  return [...days.values()]
    .map(({ day, items }) => ({ ...day, items: [...items.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true })) }))
    .filter((day) => day.items.length > 0)
    .sort((a, b) => orderOf(a.day) - orderOf(b.day));
}
