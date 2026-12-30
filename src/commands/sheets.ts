/** The tabs above the page, and the sheets the drawing tabs show. */
import { createScene } from "../model/defaults";
import { addScene, type Edit } from "../model/edits";
import { addSetup, createSetup, findSetup, nextSetupName, setupOf } from "../model/setups";
import { findShot } from "../model/edits";
import { findFrame } from "../model/frames";
import { changedDrawing, updateSheet, type SheetRef } from "../model/sheets";
import type { Project, Scene } from "../model/types";
import { currentSheet, openSetupId, shownTab } from "../stores/drawing";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import type { StageTab } from "../stores/sessionStore";
import { drawnFrameId, openFrame } from "./frames";
import { project, session } from "./shared";

function step(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

/** The setup a selection points at: itself, the shot's, or the scene's first. */
function selectedSetupId(p: Project): string | undefined {
  const selection = session().selection;
  const id = selection?.ids[0];
  if (selection?.kind === "setup") return id;
  if (selection?.kind === "scene") return p.scenes.find((scene) => scene.id === id)?.setups?.[0]?.id;
  const found = selection?.kind === "shot" ? findShot(p, id) : selection?.kind === "frame" ? findShot(p, findFrame(p, id)?.frame.shotId) : null;
  return found ? setupOf(found.scene, found.shot)?.id : undefined;
}

/** Brings a tab to the front, with what was open on it, or the setup that goes with what is selected. */
export function showTab(tab: StageTab): void {
  const p = project();
  const s = session();
  if (shownTab(p, tab) === "setups") {
    const id = openSetupId(p, selectedSetupId(p) ?? s.planId);
    s.setTab(tab);
    if (!id) return;
    s.setPlanId(id);
    // Its form shows too, unless a shot of its own is being worked on.
    if (session().selection?.kind !== "shot") s.select("setup", id);
    return;
  }
  // On set goes on where it was left, whatever was picked elsewhere since.
  if (tab === "onset" && s.tab !== tab) {
    const before = findShot(p, s.shotBefore ?? undefined)?.shot;
    s.setTab(tab);
    if (before) s.select("shot", before.id);
    else s.clearSelection();
    return;
  }
  // From a frame to the script: its shot stays in hand.
  const linked = s.selection?.kind === "frame" ? findFrame(p, s.selection.ids[0])?.frame.shotId : undefined;
  const shot = findShot(p, linked)?.shot;
  s.setTab(shownTab(p, tab));
  if (shot && !session().selection) s.select("shot", shot.id);
}

/** Opens the page a sheet belongs to. */
function showSheet(ref: SheetRef): void {
  const s = session();
  if (!ref) return s.setTab("script");
  const id = ref.slice(ref.indexOf(":") + 1);
  if (ref.startsWith("setup:")) {
    s.setTab("setups");
    s.setPlanId(id);
  } else {
    // Among all frames a change shows as it is; only a frame being drawn on gives way to it.
    if (drawnFrameId()) return openFrame(id);
    s.setTab("storyboards");
    s.setBoardView("frames");
    s.setFrameId(null);
    s.select("frame", id);
  }
}

/** After undo or redo: when only a drawing changed, brings the page it is on to the front. */
export function followChange(before: Project): void {
  const changed = changedDrawing(before, project(), currentSheet());
  if (changed && changed.ref !== currentSheet()) showSheet(changed.ref);
}

/** The scene a new setup goes in: the one picked, or that of the open setup, or the last. */
export function sceneInUse(p: Project): Scene | undefined {
  const { selection, planId } = session();
  const id = selection?.ids[0];
  return (
    (selection?.kind === "scene" ? p.scenes.find((one) => one.id === id) : selection?.kind === "shot" ? findShot(p, id)?.scene : selection?.kind === "frame" ? findFrame(p, id)?.scene : undefined) ??
    findSetup(p, openSetupId(p, planId))?.scene ??
    p.scenes[p.scenes.length - 1]
  );
}

/** Adds a setup with a blank plan from the Setups tab: to the scene in use, or a new first scene. */
export function newSetupHere(): void {
  const s = session();
  const scene = sceneInUse(project());
  const added = scene ?? createScene();
  let setupId = "";
  step((current) => {
    const withScene = scene ? current : addScene(added)(current);
    const setup = createSetup(nextSetupName(withScene, added));
    setupId = setup.id;
    return addSetup(added.id, setup)(withScene);
  });
  s.select("setup", setupId);
}

/** The setup before or after the one that is open, in script order. */
export function stepSetup(by: 1 | -1): void {
  const p = project();
  const all = p.scenes.flatMap((scene) => scene.setups ?? []);
  const next = all[all.findIndex((setup) => setup.id === openSetupId(p, session().planId)) + by];
  if (next) session().select("setup", next.id);
}

/** Changes the size of the page in front. What is drawn stays where it is. */
export const setSheetSize = (widthPt: number, heightPt: number): void =>
  step(updateSheet(currentSheet(), (sheet) => (sheet.widthPt === widthPt && sheet.heightPt === heightPt ? sheet : { ...sheet, widthPt, heightPt })));
