/** Setups: linking shots to them, and adding, copying and removing them. */
import { createShot } from "../model/defaults";
import { addShot, type Edit } from "../model/edits";
import { newId } from "../lib/ids";
import { sceneNumber } from "../model/numbering";
import { addSetup, createSetup, deleteSetup, duplicateSetup, findSetup, linkShots, linkToNewSetup, nextSetupName, pickCamera, setupOf, shotsOf } from "../model/setups";
import { shotIdLabel } from "../model/shotList";
import { projectColumns } from "../model/shotTable";
import { SCENE_LISTS, SCENE_TEXTS } from "../model/shotFields";
import type { Project } from "../model/types";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { confirm, project, session } from "./shared";
import { undo } from "./view";

/** Columns a shot can take from its setup. */
const FROM_SETUP: string[] = ["lens", "movement", "system", "camera", "audio", "fps", "sync", "date", ...SCENE_TEXTS, ...SCENE_LISTS];

const inWords = (parts: string[]) => {
  const shown = parts.length > 4 ? [...parts.slice(0, 3), `${parts.length - 3} more`] : parts;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : (shown[0] ?? "");
};

/** What linking did to the shots' values, in a sentence, or null when they stayed the same. */
export function describeLinks(before: Project, after: Project): string | null {
  const shown = projectColumns(after);
  const columns = FROM_SETUP.flatMap((id) => shown.find((c) => c.id === id) ?? []);
  const old = new Map(before.scenes.flatMap((scene) => scene.shots.map((shot) => [shot.id, { scene, shot }] as const)));
  const changed: { id: string; from: string; uses: string[]; lost: string[] }[] = [];
  after.scenes.forEach((scene, sceneIndex) =>
    scene.shots.forEach((shot, shotIndex) => {
      const was = old.get(shot.id);
      if (!was || was.shot === shot || (was.shot.setupId === shot.setupId && was.shot.setupCamera === shot.setupCamera)) return;
      const uses: string[] = [];
      const lost: string[] = [];
      for (const column of columns) {
        const [then, now] = [column.read(before, was.scene, was.shot).text, column.read(after, scene, shot).text];
        if (then === now) continue;
        const text = (now || then).replaceAll("; ", " + ");
        (now ? uses : lost).push(column.id !== "camera" ? text : `${text.includes(" + ") ? "cameras" : "camera"} ${text}`);
      }
      if (uses.length + lost.length === 0) return;
      changed.push({ id: shotIdLabel(after, sceneIndex, shotIndex), from: setupOf(scene, shot)?.name ?? `scene ${sceneNumber(after, sceneIndex)}`, uses, lost });
    })
  );
  const [first] = changed;
  if (!first) return null;
  if (changed.length > 1) return `${inWords(changed.map((c) => c.id))} now take their values from ${inWords([...new Set(changed.map((c) => c.from))])}.`;
  const uses = first.uses.length > 0 ? `now uses ${inWords(first.uses)} from ${first.from}` : "";
  const lost = first.lost.length > 0 ? `no longer uses ${inWords(first.lost)}` : "";
  return `${first.id} ${[uses, lost].filter(Boolean).join(" and ")}.`;
}

/** Applies an edit as one undo step. When it links shots to other setups, says what changed, with Undo. */
export function applyLinking(edit: Edit): void {
  const before = project();
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
  const after = project();
  const text = before === after ? null : describeLinks(before, after);
  if (!text) return;
  const notice = { text, action: { label: "Undo", run: undo } };
  session().flashNotice(notice);
  // Undo here only ever takes back this change: the message goes at the next one.
  const stop = useProjectStore.subscribe((s) => {
    if (s.project === after) return;
    stop();
    session().clearNotice(notice);
  });
}

export const setShotSetup = (shotIds: string[], setupId: string | undefined): void => applyLinking(linkShots(shotIds, setupId));

export const setShotCamera = (shotId: string, camera: number | undefined): void => applyLinking(pickCamera(shotId, camera));

/** Adds a setup to a scene, with these shots in it. Returns its id. */
export function newSetup(sceneId: string, shotIds: string[] = []): string | undefined {
  const p = project();
  const scene = p.scenes.find((s) => s.id === sceneId);
  if (!scene) return undefined;
  const setup = createSetup(nextSetupName(p, scene));
  applyLinking(shotIds.length > 0 ? linkToNewSetup(sceneId, shotIds, setup) : addSetup(sceneId, setup));
  return setup.id;
}

/** Adds a shot to a setup, after the setup's other shots, on one of its cameras or all. */
export function newShotInSetup(setupId: string, camera?: number): void {
  const p = project();
  const found = findSetup(p, setupId);
  if (!found) return;
  const last = shotsOf(found.scene, setupId).at(-1);
  const shot = { ...createShot(p), setupId, ...(camera === undefined ? {} : { setupCamera: camera }) };
  breakUndoGroup();
  useProjectStore.getState().apply(addShot(found.scene.id, shot, last ? found.scene.shots.indexOf(last) + 1 : undefined));
  breakUndoGroup();
  session().select("shot", shot.id);
}

export function copySetup(setupId: string): void {
  const id = newId();
  breakUndoGroup();
  useProjectStore.getState().apply(duplicateSetup(setupId, id));
  breakUndoGroup();
  session().select("setup", id);
}

/** Removes a setup, asking first when shots use it. They stay, and follow the scene. */
export async function removeSetup(setupId: string): Promise<void> {
  const found = findSetup(project(), setupId);
  if (!found) return;
  const shots = shotsOf(found.scene, setupId).length;
  const drawn = !!found.setup.plan?.marks.length;
  if ((shots > 0 || drawn) && usePrefsStore.getState().confirmDeletes) {
    const stays = shots > 0 ? ` Its ${shots === 1 ? "shot stays and takes its" : `${shots} shots stay and take their`} values from the scene.` : "";
    const message = `Delete setup ${found.setup.name}${drawn ? " and its plan" : ""}?${stays}`;
    if (!(await confirm(message, "Delete", true))) return;
  }
  session().clearSelection();
  applyLinking(deleteSetup(setupId));
}
