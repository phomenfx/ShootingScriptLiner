/** Shots and scenes: numbers, new shots and hiding. */
import { createScene, createShot } from "../model/defaults";
import { addScene, addShot, updateScene, updateShot } from "../model/edits";
import { findShot, } from "../model/edits";
import * as numbering from "../model/numbering";
import {
  breakUndoGroup,
  useProjectStore,
} from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { linkMarkToShot } from "./marks";
import { notify, project, session } from "./shared";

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

/** Ctrl+H: hides the selected shot (or a selected mark's shot), like its eye in the Scenes list. */
export function hideSelectedShot(): void {
  const selection = session().selection;
  // Several marks: every shot they link to.
  const shotIds =
    selection?.kind === "mark"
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

/**
 * Ctrl+drag with the Line tool: makes a new shot for the line being drawn.
 * It goes after the selected shot (or the selected line's shot), at the end of
 * a selected scene, or at the end of the last scene; with no scenes, a scene
 * is made first. Leaves the undo group open so the line joins the same step.
 */
export function newShotForLine(): string {
  const p = project();
  const selection = session().selection;
  const anchor = selectedShotFound();
  const shot = createShot(p);
  breakUndoGroup();
  if (anchor) {
    useProjectStore.getState().apply(addShot(anchor.scene.id, shot, anchor.shotIndex + 1));
  } else {
    let sceneId = selection?.kind === "scene" ? selection.ids[0] : p.scenes[p.scenes.length - 1]?.id;
    if (!sceneId) {
      const scene = createScene();
      useProjectStore.getState().apply(addScene(scene));
      sceneId = scene.id;
    }
    useProjectStore.getState().apply(addShot(sceneId!, shot));
  }
  return shot.id;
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
