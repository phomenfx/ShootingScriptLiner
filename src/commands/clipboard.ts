/** Copy, cut, paste and delete, for marks and for shots and scenes. */
import { CLONE_NUDGE_PT, cloneMark, deleteLinesForShot, deleteMarks, deleteScene, deleteShot, findShot, shiftMarks, tiedAsBefore } from "../model/edits";
import { insertOutline, outlineClipOf, type OutlineAnchor, type ListClip } from "../model/outlineClipboard";
import { markBounds } from "../lib/markBounds";
import { withOpenings } from "../lib/planWalls";
import { unionBox } from "../model/arrange";
import type { Mark } from "../model/types";
import { applyDrawing, currentSheet, drawing } from "../stores/drawing";
import {
  breakUndoGroup,
  useProjectStore,
} from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { isOnSet, onSchedule } from "../stores/sessionStore";
import { addAndSelect, pageInUse, selectedMarks } from "./marks";
import { findFrame } from "../model/frames";
import { framesIn, pasteFrames, removeFrame } from "./frames";
import { removeDay, selectedItems, takeOff } from "./schedule";
import { removeSetup } from "./setups";
import { confirm, notify, project, session } from "./shared";

/** Whether Ctrl+V has something copied inside the app to paste. */
export function hasAppClipboard(): boolean {
  return !!session().clipboard?.length || !!session().outlineClipboard;
}

export function deleteSelection(): void {
  if (isOnSet(session())) return; // the shot that is up stays
  const selected = session().selection;
  if (selected?.kind === "day") {
    void removeDay(selected.ids[0]!);
    return;
  }
  // On the schedule things are taken off it, and stay in the project.
  if (onSchedule(session())) return takeOff(selectedItems());
  if (selected?.kind === "setup") {
    void removeSetup(selected.ids[0]!);
    return;
  }
  if (selected?.kind === "frame") {
    void removeFrame(selected.ids[0]!);
    return;
  }
  const outline = selectedOutline();
  if (outline) {
    void removeOutline(outline, "Delete");
    return;
  }
  const marks = selectedMarks();
  if (marks.length === 0) return;
  breakUndoGroup();
  applyDrawing((p) => deleteMarks(withOpenings(p.marks, marks.map((m) => m.id)))(p));
  session().clearSelection();
}

/** The selected shots or scenes in the Scenes list, if that is what is selected. */
export function selectedOutline(): { kind: "shot" | "scene"; ids: string[] } | null {
  const selection = session().selection;
  if (selection?.kind !== "shot" && selection?.kind !== "scene") return null;
  return selection.ids.length > 0 ? { kind: selection.kind, ids: selection.ids } : null;
}

/** Puts copies of shots or scenes after the anchor and selects the last copy. */
export function pasteOutline(clip: ListClip, anchor: OutlineAnchor): void {
  let ids: string[] = [];
  breakUndoGroup();
  useProjectStore.getState().apply((p) => {
    const result = insertOutline(p, clip, anchor);
    ids = result.ids;
    return result.project;
  });
  breakUndoGroup();
  const last = ids[ids.length - 1];
  if (last) session().select(clip.kind === "shots" ? "shot" : "scene", last);
  else notify("Add a scene first, then paste the shots into it.");
}

export function copy(): void {
  const { selection } = session();
  const frame = selection?.kind === "frame" ? findFrame(project(), selection.ids[0])?.frame : undefined;
  if (frame) return session().setOutlineClipboard({ kind: "frames", frames: [structuredClone(frame)] });
  const outline = selectedOutline();
  if (outline) {
    const clip = outlineClipOf(project(), outline.kind, outline.ids);
    if (clip) session().setOutlineClipboard(clip);
    return;
  }
  const marks = selectedMarks(true);
  if (marks.length > 0) session().setClipboard(structuredClone(marks));
}

/**
 * Pastes onto a page (the active page by default) at the original position,
 * nudged when the original is on that page. Pasted marks keep their shot link
 * while the shot still exists.
 */
export function paste(page: number = pageInUse(), inPlace = false): void {
  if (isOnSet(session())) return;
  const outlineClip = session().outlineClipboard;
  if (outlineClip?.kind === "frames") return pasteFrames(outlineClip.frames);
  if (outlineClip) {
    const outline = selectedOutline();
    pasteOutline(outlineClip, outline ? { kind: outline.kind, id: outline.ids[outline.ids.length - 1]! } : null);
    return;
  }
  const copied = session().clipboard;
  // With all storyboard frames showing there is no page to paste on.
  if (!copied?.length || (currentSheet() && !drawing().script)) return;
  // The script keeps to script marks: plan symbols belong to setups and storyboards.
  const clipboard = currentSheet() === null ? copied.filter((mark) => mark.kind !== "shape" || !mark.plan) : copied;
  if (clipboard.length === 0) {
    session().flashNotice("Floor plan items can be pasted on setups and storyboards, not on the script.");
    return;
  }
  const p = project();
  addAndSelect(
    ontoPage(tiedAsBefore(clipboard.map((mark) => {
      const nudgePt = !inPlace && mark.page === page ? CLONE_NUDGE_PT : 0;
      const copyOf = cloneMark(mark, { page, nudgePt });
      if (copyOf.kind !== "image" && copyOf.shotId && !findShot(p, copyOf.shotId)) {
        delete copyOf.shotId;
        if (copyOf.color === undefined) copyOf.color = p.settings.general.newShotColor;
        if (copyOf.kind === "text" && copyOf.text === undefined) copyOf.text = "";
      }
      return copyOf;
    }), clipboard), page)
  );
}

/** Marks copied from a bigger page are moved, together, onto this one when they would land off it. */
function ontoPage(marks: Mark[], page: number): Mark[] {
  const p = drawing();
  const paper = p.script?.pages[page - 1];
  const box = unionBox(marks.map((mark) => markBounds(p, mark)));
  if (!paper || !box) return marks;
  const off = (from: number, to: number, size: number) => ((from + to) / 2 >= 0 && (from + to) / 2 <= size ? 0 : (size - from - to) / 2);
  const [dx, dy] = [off(box.left, box.right, paper.widthPt), off(box.top, box.bottom, paper.heightPt)];
  if (dx === 0 && dy === 0) return marks;
  return shiftMarks(new Map(marks.map((mark) => [mark.id, { dx, dy }])))({ ...p, marks }).marks;
}

/** Paste at exactly the original position on the current page. */
export function pasteInPlace(): void {
  paste(pageInUse(), true);
}

export function cut(): void {
  if (isOnSet(session())) return;
  const outline = selectedOutline();
  if (outline) {
    void removeOutline(outline, "Cut");
    return;
  }
  if (selectedMarks().length === 0 && session().selection?.kind !== "frame") return;
  copy();
  deleteSelection();
}

/** Deletes shots or scenes, copying them first for Cut. Their lines stay on the script, unlinked. */
async function removeOutline(outline: { kind: "shot" | "scene"; ids: string[] }, verb: "Cut" | "Delete"): Promise<void> {
  const p = project();
  const shotIds =
    outline.kind === "shot"
      ? outline.ids
      : p.scenes.filter((scene) => outline.ids.includes(scene.id)).flatMap((scene) => scene.shots.map((shot) => shot.id));
  const lineCount = p.marks.filter((mark) => mark.kind !== "image" && mark.shotId && shotIds.includes(mark.shotId)).length;
  const frames = framesIn(outline.kind === "scene" ? p.scenes.filter((scene) => outline.ids.includes(scene.id)) : []);
  if ((lineCount > 0 || frames.drawn > 0) && usePrefsStore.getState().confirmDeletes) {
    const what = outline.kind === "shot" ? (outline.ids.length === 1 ? "this shot" : "these shots") : outline.ids.length === 1 ? "this scene" : "these scenes";
    const lines = lineCount > 0 ? ` ${lineCount} ${lineCount === 1 ? "line" : "lines"} will stay on the script, unlinked.` : "";
    const message = `${verb} ${what}${frames.text ? `, with ${frames.text}` : ""}?${lines}`;
    if (!(await confirm(message, verb, true))) return;
  }
  if (verb === "Cut") copy();
  breakUndoGroup();
  for (const id of outline.ids) useProjectStore.getState().apply(outline.kind === "shot" ? deleteShot(id) : deleteScene(id));
  breakUndoGroup();
  session().clearSelection();
}

/** Whether Delete has something to act on: marks, shots or scenes. */
export function hasDeletableSelection(): boolean {
  const kind = session().selection?.kind;
  return selectedOutline() !== null || (!!kind && ["setup", "frame", "day", "block"].includes(kind)) || selectedMarks().length > 0;
}

/** The menu row that removes a shot's lines from the script. */
export function deleteLinesEntry(shotId: string): { label: string; danger: boolean; disabled: boolean; onSelect: () => void } {
  const count = project().marks.filter((mark) => mark.kind === "line" && mark.shotId === shotId).length;
  return { label: count > 1 ? `Delete its ${count} lines` : "Delete its line", danger: true, disabled: count === 0, onSelect: () => void deleteLinesOf(shotId) };
}

async function deleteLinesOf(shotId: string): Promise<void> {
  const count = project().marks.filter((mark) => mark.kind === "line" && mark.shotId === shotId).length;
  const lines = count === 1 ? "the line" : `all ${count} lines`;
  if (usePrefsStore.getState().confirmDeletes && !(await confirm(`Delete ${lines} of this shot? The shot stays.`, "Delete", true))) return;
  breakUndoGroup();
  useProjectStore.getState().apply(deleteLinesForShot(shotId));
  breakUndoGroup();
}
