/** What the selected marks can do: nudge, order, line up, lock, split and link. */
import { rejoinLine, splitLine } from "../drawing/marks";
import { toLegacyProject } from "../legacy/legacyView";
import { putAsset } from "../lib/assetStore";
import { fitPicture } from "../lib/fitPicture";
import { newId } from "../lib/ids";
import { removeGuides, shiftMarks, } from "../model/edits";
import { isPlanKind, PLAN_NAMES, relettered } from "../lib/planItems";
import { carrying, isJoined, isWall, pushWall, replaceWalls, resizeWall, withOpenings } from "../lib/planWalls";
import { CLONE_NUDGE_PT, addMarks, cloneMark, findShot, tiedAsBefore, unlinkMark, updateMark, updateSettings, type Edit } from "../model/edits";
import { outlineClipOf, } from "../model/outlineClipboard";
import { markAsDefaults } from "../model/markDefaults";
import type { Asset, Mark, } from "../model/types";
import { isFrameSheet } from "../model/sheets";
import { alignShifts, distributeShifts, type AlignTo, type Placed, type Shift } from "../model/arrange";
import { restack } from "../model/stacking";
import { markBounds, shownMarks } from "../lib/markBounds";
import { applyDrawing, currentSheet, drawing } from "../stores/drawing";
import { breakUndoGroup } from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { pasteOutline, selectedOutline } from "./clipboard";
import { settleWalls } from "./rooms";
import { copyFrames, frameWantingPicture, setFramePicture } from "./frames";
import { copyBlock } from "./schedule";
import { copySetup } from "./setups";
import { isOnSet } from "../stores/sessionStore";
import { notify, project, session } from "./shared";

/** Keeps a JPG or PNG file with the project's pictures, made smaller when it is large. Null, with a notice, when it can't be one. */
export async function storePicture(file: Blob & { name?: string }): Promise<Asset | null> {
  const type = file.type === "image/png" ? "image/png" : file.type === "image/jpeg" || file.type === "image/jpg" ? "image/jpeg" : null;
  if (!type) {
    notify("Only JPG and PNG images can be placed.");
    return null;
  }
  try {
    const { blob, widthPx, heightPx } = await fitPicture(file);
    const id = newId();
    putAsset(id, blob);
    return { id, name: file.name ?? "image", type: blob.type === "image/png" ? "image/png" : "image/jpeg", widthPx, heightPx };
  } catch {
    notify("Could not read this image.");
    return null;
  }
}

/**
 * Places a JPG or PNG on a page: centered on `at` (page points), or in the
 * middle of the page. It starts at most 40% of the page wide. On a storyboard
 * frame without a picture it becomes the frame's picture.
 */
export async function addImage(file: Blob & { name?: string }, page: number = pageInUse(), at?: { x: number; y: number }): Promise<void> {
  const frameId = frameWantingPicture();
  if (frameId) return setFramePicture(frameId, file);
  const sheet = drawing().script?.pages[page - 1];
  if (!sheet) {
    notify(isFrameSheet(currentSheet()) ? "Pick a frame first, then add its picture." : currentSheet() ? "Add a page first, then add images." : "Import the script PDF first, then add images.");
    return;
  }
  const asset = await storePicture(file);
  if (!asset) return;
  const widthPt = Math.min(sheet.widthPt * 0.4, asset.widthPx * 0.75);
  const heightPt = widthPt * (asset.heightPx / Math.max(1, asset.widthPx));
  const center = at ?? { x: sheet.widthPt / 2, y: sheet.heightPt / 2 };
  const mark = { id: newId(), kind: "image" as const, page, x: center.x - widthPt / 2, y: center.y - heightPt / 2, widthPt, assetId: asset.id };
  breakUndoGroup();
  applyDrawing((current) => addMarks([mark])({ ...current, assets: [...current.assets, asset] }));
  breakUndoGroup();
  session().select("mark", mark.id);
}

/** The page new things go on. A sheet has only one. */
export const pageInUse = (): number => (currentSheet() ? 1 : session().activePage);

/** The selected marks, on request with the doors and windows in the walls among them. */
export function selectedMarks(openings = false): Mark[] {
  const selection = session().selection;
  if (selection?.kind !== "mark") return [];
  const { marks } = drawing();
  const ids = openings ? withOpenings(marks, selection.ids) : selection.ids;
  return marks.filter((mark) => ids.includes(mark.id));
}

export function addAndSelect(marks: Mark[]): void {
  if (marks.length === 0) return;
  breakUndoGroup();
  applyDrawing(addMarks(relettered(marks, drawing().marks)));
  session().select("mark", marks[marks.length - 1]!.id);
}

/** The selected line, note or shape's style becomes the default for new marks of its kind. */
export function setSelectionAsDefault(): void {
  const mark = selectedMarks()[0];
  if (!mark || mark.kind === "image") return;
  breakUndoGroup();
  applyDrawing(updateSettings((s) => markAsDefaults(s, mark)));
  breakUndoGroup();
  const what = mark.kind === "shape" && isPlanKind(mark.shape) ? `${PLAN_NAMES[mark.shape].toLowerCase()} items` : mark.kind === "line" ? "lines" : mark.kind === "text" ? "notes" : mark.kind === "shape" && mark.shape === "highlight" ? "highlights" : "shapes";
  session().flashNotice(`New ${what} will start with this style (Settings > New lines and notes).`);
}

/** Whether a page is at least partly on screen. */
function pageInView(page: number): boolean {
  const sheet = document.querySelector(currentSheet() ? ".pdf-page-stack[data-sheet]" : `.pdf-page-stack:not([data-sheet])[data-page="${page}"]`);
  const frame = sheet?.closest(".pdf-canvas-wrap")?.getBoundingClientRect();
  if (!sheet || !frame) return false;
  const r = sheet.getBoundingClientRect();
  return r.bottom > frame.top && r.top < frame.bottom && r.right > frame.left && r.left < frame.right;
}

/** Whether a selected mark is on a page being looked at. */
export function selectionInView(): boolean {
  return selectedMarks().some((mark) => pageInView(mark.page));
}

/** Presses this close together (holding a key, or tapping it) undo as one move. */
const NUDGE_PAUSE_MS = 800;

let lastNudge = { what: "", at: 0 };

/** Call before each small keyboard move: starts a new undo step unless it carries on the last one. */
export function nudgeStep(what: string): void {
  const now = Date.now();
  if (lastNudge.what !== what || now - lastNudge.at > NUDGE_PAUSE_MS) breakUndoGroup();
  lastNudge = { what, at: now };
}

/** Moves the selected marks by points. Locked ones stay. Returns whether the key was used. */
export function nudgeSelection(dx: number, dy: number): boolean {
  if (!selectionInView()) return false;
  const free = selectedMarks().filter((mark) => !mark.locked);
  if (free.length > 0) {
    nudgeStep(free.map((mark) => mark.id).join());
    const wall = free.length === 1 && isWall(free[0]!) ? free[0] : undefined;
    // A joined wall is pushed, as when it is dragged. Everything joined to what moves comes along.
    const before = drawing().marks;
    if (wall && isJoined(before, wall)) {
      const push = pushWall(before, wall, { x: dx, y: dy });
      applyDrawing(carrying(replaceWalls(push.walls), { still: push.still }));
      settleWalls(before, wall.id);
    } else applyDrawing(carrying(shiftMarks(new Map(free.map((mark) => [mark.id, { dx, dy }])))));
  }
  return true;
}

/** Gives a wall a length along the inside of its room, and brings the rest of the room along. */
export function setWallLength(id: string, lengthPt: number): void {
  breakUndoGroup();
  applyDrawing((p) => {
    const marks = resizeWall(p.marks, id, lengthPt);
    return marks === p.marks ? p : { ...p, marks };
  });
  breakUndoGroup();
}

export function restackSelection(to: "front" | "back"): void {
  const ids = selectedMarks().map((mark) => mark.id);
  if (ids.length === 0) return;
  breakUndoGroup();
  applyDrawing(restack(ids, to));
  breakUndoGroup();
}

/** Works out moves page by page and applies them as one undo step. */
function arrangeSelection(plan: (items: Placed[]) => Map<string, Shift>): void {
  const p = drawing();
  const legacy = toLegacyProject(p);
  const pages = new Map<number, Placed[]>();
  for (const mark of selectedMarks())
    pages.set(mark.page, [...(pages.get(mark.page) ?? []), { id: mark.id, box: markBounds(p, mark, legacy), locked: mark.locked }]);
  breakUndoGroup();
  applyDrawing(carrying(shiftMarks(new Map([...pages.values()].flatMap((items) => [...plan(items)])))));
  breakUndoGroup();
}

export const alignSelection = (to: AlignTo): void => arrangeSelection((items) => alignShifts(items, to));

export const distributeSelection = (axis: "x" | "y"): void => arrangeSelection((items) => distributeShifts(items, axis));

export function clearGuides(): void {
  breakUndoGroup();
  applyDrawing(removeGuides());
  breakUndoGroup();
}

/** Whether every selected mark is locked in place. */
export function selectionLocked(): boolean {
  const marks = selectedMarks();
  return marks.length > 0 && marks.every((mark) => mark.locked);
}

/** Locks the selected marks in place, or unlocks them when all are locked (Ctrl+L). */
export function toggleLockSelection(): void {
  const marks = selectedMarks();
  if (marks.length === 0) return;
  const lock = !marks.every((mark) => mark.locked);
  const ids = new Set(marks.map((mark) => mark.id));
  breakUndoGroup();
  applyDrawing((p) => ({
    ...p,
    marks: p.marks.map((mark) => {
      if (!ids.has(mark.id)) return mark;
      if (lock) return { ...mark, locked: true };
      const { locked: _gone, ...rest } = mark;
      return rest as Mark;
    }),
  }));
  breakUndoGroup();
}

export function duplicateSelection(): void {
  if (isOnSet(session())) return;
  const selected = session().selection;
  if (selected?.kind === "setup") return copySetup(selected.ids[0]!);
  if (selected?.kind === "frame") return copyFrames(selected.ids);
  if (selected?.kind === "block") return copyBlock(selected.ids[0]!);
  const outline = selectedOutline();
  if (outline) {
    const clip = outlineClipOf(project(), outline.kind, outline.ids);
    if (clip) pasteOutline(clip, { kind: outline.kind, id: outline.ids[outline.ids.length - 1]! });
    return;
  }
  const marks = selectedMarks(true);
  addAndSelect(tiedAsBefore(marks.map((mark) => cloneMark(mark, { nudgePt: CLONE_NUDGE_PT })), marks));
}

/** Adds a vertex on the longest segment, or on the segment under a double-click. */
export function splitSelection(segmentIndex?: number, atNormalized?: { x: number; y: number }): void {
  const line = selectedMarks().find((mark) => mark.kind === "line");
  if (line) splitLine(line.id, segmentIndex, atNormalized);
}

/** Removes the middle vertex so two segments become one. */
export function rejoinSelection(): void {
  const line = selectedMarks().find((mark) => mark.kind === "line");
  if (line) rejoinLine(line.id);
}

export function linkMarkToShot(markId: string, shotId: string): void {
  linkMarksToShot([markId], shotId);
}

/**
 * Links lines, notes and shapes to a shot, or unlinks them when `shotId` is
 * empty, as one undo step. A linked mark follows the shot's color and text.
 */
export function linkMarksToShot(markIds: string[], shotId: string): void {
  breakUndoGroup();
  applyDrawing(linkMarks(markIds, shotId));
  breakUndoGroup();
}

export const linkMarks =
  (markIds: string[], shotId: string): Edit =>
  (p) =>
    markIds.reduce(
      (acc, id) =>
        updateMark(id, (mark) => {
          if (mark.kind === "image") return mark;
          if (!shotId) return mark.shotId ? unlinkMark(p, mark) : mark;
          if (mark.shotId === shotId || !findShot(p, shotId)) return mark;
          const next = structuredClone(mark);
          next.shotId = shotId;
          delete next.color;
          if (next.kind === "line") {
            delete next.own;
            delete next.caption.text;
          } else if (next.kind === "text") {
            delete next.own;
            delete next.text;
          }
          return next;
        })(acc),
      p
    );

/** Selects every mark showing on the current page. */
export function selectAllOnPage(): void {
  if (isOnSet(session())) return;
  const { viewerPage } = session();
  const page = !currentSheet() && usePrefsStore.getState().viewerLayoutMode === "single" ? viewerPage : pageInUse();
  session().setActiveTool("select");
  session().selectMarks(shownMarks(drawing(), page).map((mark) => mark.id));
}
