/** Shots and scenes: numbers, new shots and hiding. */
import { createScene, createShot } from "../model/defaults";
import { addScene, addShot, findShot, updateScene, updateShot, type Edit } from "../model/edits";
import * as numbering from "../model/numbering";
import { sceneAt, type FoundHeading } from "../model/sceneDetect";
import { shotIdLabel } from "../model/shotList";
import type { Shot } from "../model/types";
import { markBounds } from "../lib/markBounds";
import {
  breakUndoGroup,
  useProjectStore,
} from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { linkMarkToShot, linkMarks } from "./marks";
import { notify, project, session } from "./shared";
import { scriptHeadings } from "./view";

/** Links the mark to a shot, or unlinks it when `shotId` is empty. Linking follows the shot. */
/**
 * Gives a shot a scene and number, as one undo step. From a line's Shot tab
 * (`markId`), a number another shot has links the line to that shot; from the
 * shot's own form, the two shots swap.
 */
export function renumberShot(shotId: string, sceneText: string, numberText: string, markId?: string): void {
  const result = numbering.renumberShot(project(), shotId, sceneText, numberText, !markId);
  if (result.kind === "error") return notify(result.message);
  if (result.kind === "taken") return linkMarkToShot(markId!, result.shotId);
  if (result.project === project()) return;
  breakUndoGroup();
  useProjectStore.getState().apply(() => result.project);
  breakUndoGroup();
}

/** Gives a scene a number, as one undo step. A number another scene has swaps the two. */
export function renumberScene(sceneId: string, text: string): void {
  const result = numbering.renumberScene(project(), sceneId, text);
  if (result.kind === "error") return notify(result.message);
  if (result.project === project()) return;
  breakUndoGroup();
  useProjectStore.getState().apply(() => result.project);
  breakUndoGroup();
}

/** Forgets typed shot numbers in a scene: its shots count 1A, 1B… in list order again. */
export function renumberShotsInOrder(sceneId: string): void {
  breakUndoGroup();
  useProjectStore.getState().apply((p) => numbering.clearShotNumbers(p, sceneId));
  breakUndoGroup();
}

/** The shot behind the selection: a selected shot, or the shot a selected mark links to. */
function selectedShotFound() {
  const selection = session().selection;
  const p = project();
  if (selection?.kind === "shot") return findShot(p, selection.ids[0]);
  if (selection?.kind === "mark") {
    const mark = p.marks.find((m) => m.id === selection.ids[0]);
    return mark && mark.kind !== "image" ? findShot(p, mark.shotId) : null;
  }
  return null;
}

/** Ctrl+H: hides the selected shots (or the selected marks' shots), like the eye in the Outliner. */
export function hideSelectedShot(): void {
  const selection = session().selection;
  // Several marks or shots: every one of them.
  const shotIds =
    selection?.kind === "shot"
      ? selection.ids
      : selection?.kind === "mark"
      ? [...new Set(project().marks.filter((m) => selection.ids.includes(m.id) && m.kind !== "image").map((m) => (m.kind === "image" ? undefined : m.shotId)))].filter(
          (id): id is string => !!id && !!findShot(project(), id)
        )
      : [selectedShotFound()?.shot.id].filter((id): id is string => !!id);
  if (shotIds.length === 0) return;
  breakUndoGroup();
  useProjectStore.getState().apply((current) => shotIds.reduce((acc, id) => updateShot(id, (shot) => ({ ...shot, visible: false }))(acc), current));
  breakUndoGroup();
  if (session().selection?.kind === "mark") session().clearSelection();
}

/** Ctrl+Shift+H: hides the scene of the selection (a scene, a shot, or a linked mark). */
export function hideSelectedScene(): void {
  const selection = session().selection;
  const sceneId = selection?.kind === "scene" ? selection.ids[0] : selectedShotFound()?.scene.id;
  if (!sceneId) return;
  breakUndoGroup();
  useProjectStore.getState().apply(updateScene(sceneId, (scene) => ({ ...scene, visible: false })));
  breakUndoGroup();
  if (session().selection?.kind === "mark") session().clearSelection();
}

/** Where a line starts on the script, `y` from 0 to 1, and the headings in it. */
export type LineStart = { page: number; y: number; headings: FoundHeading[] };

/**
 * A new shot goes in the scene its line starts in: after the shot in hand when
 * that is one of its shots, or at the end. When the script has no headings to
 * go by it follows the shot in hand, or ends the scene that is picked or the
 * last one. With no scenes, one is made first.
 */
function withNewShot(shot: Shot, { page, y, headings }: LineStart, inHand = selectedShotFound()): Edit {
  const p = project();
  const { selection } = session();
  const start = sceneAt(p, headings, page, y);
  if (inHand && (!start || start.id === inHand.scene.id)) return addShot(inHand.scene.id, shot, inHand.shotIndex + 1);
  const sceneId = start?.id ?? (selection?.kind === "scene" ? selection.ids[0] : p.scenes.at(-1)?.id);
  if (sceneId) return addShot(sceneId, shot);
  const scene = createScene();
  return (current) => addShot(scene.id, shot)(addScene(scene)(current));
}

/** Ctrl+drag with the Line tool: makes a new shot for the line being drawn. Leaves the undo group open so the line joins the same step. */
export function newShotForLine(start: LineStart, inHand = selectedShotFound()): string {
  const shot = createShot(project());
  breakUndoGroup();
  useProjectStore.getState().apply(withNewShot(shot, start, inHand));
  return shot.id;
}

/** The number that shot would get. */
export function nextShotLabel(start: LineStart): string {
  const shot = createShot(project());
  const after = withNewShot(shot, start)(project());
  const { sceneIndex, shotIndex } = findShot(after, shot.id)!;
  return shotIdLabel(after, sceneIndex, shotIndex);
}

/** Links marks on the script to a new shot, at the end of the scene the first of them starts in, so the others keep their numbers. */
export async function linkMarksToNewShot(markIds: string[]): Promise<void> {
  const headings = await scriptHeadings();
  const p = project();
  const mark = p.marks.find((one) => one.id === markIds[0]);
  const paper = mark && p.script?.pages[mark.page - 1];
  if (!mark || !paper) return;
  const shotId = newShotForLine({ page: mark.page, y: markBounds(p, mark).top / paper.heightPt, headings }, null);
  useProjectStore.getState().apply(linkMarks(markIds, shotId));
  breakUndoGroup();
}

/** Adds a scene after the last one and selects it. */
export function newScene(): void {
  const scene = createScene();
  breakUndoGroup();
  useProjectStore.getState().apply(addScene(scene));
  breakUndoGroup();
  session().select("scene", scene.id);
}

/** Adds a shot at the end of a scene and selects it. */
export function newShot(sceneId: string): void {
  const shot = createShot(project());
  breakUndoGroup();
  useProjectStore.getState().apply(addShot(sceneId, shot));
  breakUndoGroup();
  session().setSceneCollapsed(sceneId, false);
  session().select("shot", shot.id);
}

/** Alt+H: shows every hidden shot and scene, and every row and column hidden in the table. */
export function showAllHidden(): void {
  const p = project();
  const anyHidden = p.scenes.some((scene) => !scene.visible || scene.shots.some((shot) => !shot.visible));
  if (anyHidden) {
    breakUndoGroup();
    useProjectStore.getState().apply((current) => ({
      ...current,
      scenes: current.scenes.map((scene) => ({ ...scene, visible: true, shots: scene.shots.map((shot) => (shot.visible ? shot : { ...shot, visible: true })) })),
    }));
    breakUndoGroup();
  }
  session().showAllTableRows();
  usePrefsStore.getState().showAllTableColumns();
}
