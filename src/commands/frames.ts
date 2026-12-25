/** Storyboard frames: adding, opening, linking, pictures, and showing them full screen. */
import { cropPicture } from "../lib/cropPicture";
import { isMoveBox, shadeColor } from "../lib/ink";
import { newId } from "../lib/ids";
import { markBounds } from "../lib/markBounds";
import { assetBlob, putAsset } from "../lib/assetStore";
import { createScene, createShot } from "../model/defaults";
import { addScene, copyMarks, findShot, updateMark, type Edit } from "../model/edits";
import {
  addFrame,
  addFrameForShot,
  allFrames,
  copyOfFrame,
  createFrame,
  deleteFrame,
  findFrame,
  frameLabel,
  framesForShots,
  framesOf,
  frameSize,
  linkFrame,
  moveFrame,
  newPicture,
  pictureOf,
  setFrameShape,
  setPicture,
  shotForFrame,
  toggleFrameField,
  updateFrame,
} from "../model/frames";
import { sceneNumber } from "../model/numbering";
import { shotsOf } from "../model/setups";
import { addBoard, boardSheet, createBoard, findSheet, sheetView } from "../model/sheets";
import type { Asset, Frame, ImageMark, Mark, Project, Scene } from "../model/types";
import { applyDrawing, openBoardId, openFrameId, shownTab } from "../stores/drawing";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import type { Ink } from "../stores/sessionStore";
import { selectedMarks, storePicture } from "./marks";
import { confirm, errorText, notify, pickFile, project, session } from "./shared";
import { sceneInUse } from "./sheets";

function step(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

/* ---------- showing ---------- */

/** The frame being drawn on. */
export const drawnFrameId = (): string | undefined => (shownTab(project(), session().tab) === "storyboards" ? openFrameId(project(), session()) : undefined);

/** Opens a frame to draw on. */
export function openFrame(frameId: string): void {
  const s = session();
  s.setTab("storyboards");
  s.setBoardView("frames");
  const wasOpen = !!drawnFrameId();
  s.setFrameId(frameId);
  if (!wasOpen) s.setActiveTool("pen");
}

/** Back to all frames, with the one that was open picked. */
export function closeFrame(): void {
  const id = drawnFrameId();
  session().setFrameId(null);
  if (id) session().select("frame", id);
}

/** Brings a frame into view: among the others, or in place of the one being drawn on. */
export function showFrame(frameId: string): void {
  const s = session();
  if (s.scenesView === "table") s.setScenesView("list"); // the table covers the page
  if (drawnFrameId()) return openFrame(frameId);
  s.setTab("storyboards");
  s.setBoardView("frames");
  s.setFrameId(null);
  s.select("frame", frameId);
}

/** The frame before or after the one being drawn on. */
export function stepFrame(by: 1 | -1): void {
  const all = allFrames(project());
  const next = all[all.findIndex((frame) => frame.id === drawnFrameId()) + by];
  if (next) openFrame(next.id);
}

/** Shows the storyboard full screen, from a frame, the picked one, or the first. */
export function present(frameId?: string): void {
  const p = project();
  const { selection } = session();
  const picked = selection?.kind === "frame" ? selection.ids[0] : selection?.kind === "shot" ? framesOf(p, selection.ids[0]!)[0]?.id : undefined;
  const from = [frameId, drawnFrameId(), picked, allFrames(p)[0]?.id].find((id) => findFrame(p, id));
  if (from) session().setPresenting(from);
  else notify("There are no storyboard frames to present yet.");
}

/** Ends presenting on the frame last shown. */
export function endPresenting(): void {
  const id = session().presenting;
  session().setPresenting(null);
  if (id && findFrame(project(), id)) showFrame(id);
}

/* ---------- adding, moving, deleting ---------- */

/** After adding: the new frame is picked, or opened when one is being drawn on. */
function reveal(frameId: string): void {
  if (drawnFrameId()) openFrame(frameId);
  else session().select("frame", frameId);
}

/** Adds a blank frame, not linked to a shot, at a place in a scene or at its end. */
export function newFrame(sceneId: string, at?: number): void {
  const frame = createFrame();
  step(addFrame(sceneId, frame, at));
  reveal(frame.id);
}

/** Adds a blank frame before or after another. */
export function newFrameBeside(frameId: string, side: "before" | "after"): void {
  const found = findFrame(project(), frameId);
  if (found) newFrame(found.scene.id, found.frameIndex + (side === "after" ? 1 : 0));
}

/** Adds a blank frame after the one in use, else to the scene in use, or a new first scene. */
export function newFrameHere(): void {
  const { selection } = session();
  const near = findFrame(project(), drawnFrameId() ?? (selection?.kind === "frame" ? selection.ids[0] : undefined));
  if (near) return newFrameBeside(near.frame.id, "after");
  const scene = sceneInUse(project());
  if (scene) return newFrame(scene.id);
  const [first, frame] = [createScene(), createFrame()];
  step((p) => addFrame(first.id, frame)(addScene(first)(p)));
  reveal(frame.id);
}

/** Adds a frame of a shot, in shot order, and shows it. */
export function newFrameForShot(shotId: string): void {
  const frame = createFrame(shotId);
  step(addFrameForShot(frame));
  showFrame(frame.id);
}

export const boardShots = (sceneId?: string): void => step(framesForShots(sceneId));

export function copyFrame(frameId: string): void {
  const found = findFrame(project(), frameId);
  if (!found) return;
  const copy = copyOfFrame(found.frame);
  step(addFrame(found.scene.id, copy, found.frameIndex + 1));
  reveal(copy.id);
}

/** Puts copies of frames after the one in use, or at the end of the scene in use. Those of shots elsewhere come unlinked. */
export function pasteFrames(frames: Frame[]): void {
  const p = project();
  const { selection } = session();
  const near = findFrame(p, drawnFrameId() ?? (selection?.kind === "frame" ? selection.ids[0] : undefined));
  const scene = near?.scene ?? sceneInUse(p);
  if (!scene) return void session().flashNotice("Add a scene first, then paste the frame into it.");
  const copies = frames.map((frame) => {
    const { shotId, ...copy } = copyOfFrame(frame);
    return shotId && scene.shots.some((shot) => shot.id === shotId) ? { ...copy, shotId } : copy;
  });
  step((now) => copies.reduce((next, copy, i) => addFrame(scene.id, copy, near ? near.frameIndex + 1 + i : undefined)(next), now));
  const last = copies[copies.length - 1]!;
  if (drawnFrameId() || shownTab(p, session().tab) !== "storyboards") showFrame(last.id);
  else reveal(last.id);
}

/** Removes a frame, asking first when something is on it. The one after it, or before, is picked. */
export async function removeFrame(frameId: string): Promise<void> {
  const found = findFrame(project(), frameId);
  if (!found) return;
  const label = found.frame.shotId ? `frame ${frameLabel(project(), frameId)}` : "this frame";
  if (found.frame.marks.length > 0 && usePrefsStore.getState().confirmDeletes && !(await confirm(`Delete ${label} and everything on it?${found.frame.shotId ? " Its shot stays." : ""}`, "Delete", true))) return;
  const all = allFrames(project());
  const at = all.findIndex((frame) => frame.id === frameId);
  const near = all[at + 1] ?? all[at - 1];
  const wasOpen = drawnFrameId() === frameId;
  step(deleteFrame(frameId));
  if (wasOpen) session().setFrameId(near?.id ?? null);
  else if (near) session().select("frame", near.id);
  else session().clearSelection();
}

/** Moves a frame one place in its scene. */
export function shiftFrame(frameId: string, by: 1 | -1): void {
  const found = findFrame(project(), frameId);
  const at = found ? found.frameIndex + by : -1;
  if (found && at >= 0 && at < found.scene.frames!.length) step(moveFrame(frameId, found.scene.id, at));
}

/** Puts a frame where it was dropped. A linked one stays in the scene of its shot, and says so. */
export function dropFrame(frameId: string, sceneId: string, at: number): void {
  const p = project();
  const found = findFrame(p, frameId);
  if (!found) return;
  if (found.frame.shotId && found.scene.id !== sceneId) {
    session().flashNotice(`Frame ${frameLabel(p, frameId)} stays in scene ${sceneNumber(p, found.sceneIndex)}, with its shot. Unlink it to move it to another scene.`);
    return;
  }
  step(moveFrame(frameId, sceneId, at));
}

/** What deleting scenes also takes: "3 storyboard frames", or nothing. */
export function framesIn(scenes: Scene[]): { text: string; drawn: number } {
  const frames = scenes.flatMap((scene) => scene.frames ?? []);
  return { text: frames.length === 0 ? "" : `${frames.length} storyboard ${frames.length === 1 ? "frame" : "frames"}`, drawn: frames.filter((frame) => frame.marks.length > 0 || frame.caption).length };
}

/* ---------- shots ---------- */

export const setFrameShot = (frameId: string, shotId: string | undefined): void => step(linkFrame(frameId, shotId));

/** Makes a shot for a frame, and links the frame to it. */
export function makeShotForFrame(frameId: string): void {
  const shot = createShot(project());
  step(shotForFrame(frameId, shot));
  if (findShot(project(), shot.id)) session().flashNotice(`Shot ${frameLabel(project(), frameId)} added to the shot list.`);
}

/** Frames of a setup's shots, in frame order. */
export function framesOfSetup(p: Project, scene: Scene, setupId: string): Frame[] {
  const shots = new Set(shotsOf(scene, setupId).map((shot) => shot.id));
  return allFrames(p).filter((frame) => frame.shotId && shots.has(frame.shotId));
}

/** Picks a shot, without leaving the tab in front. */
export const selectShot = (shotId: string): void => session().select("shot", shotId);

/** Shows a setup's plan. */
export function showSetup(setupId: string): void {
  session().setTab("setups");
  session().select("setup", setupId);
}

/* ---------- look ---------- */

export const setStoryboardShape = (id: string): void => step(setFrameShape(id));
export const setStoryboardField = (id: string): void => step(toggleFrameField(id));

/** Picks what to draw with. A new width also goes to the marks that are selected. */
export function drawWith(ink: Ink, dragging = false): void {
  const before = session().ink;
  session().setInk(ink);
  if (ink.shade || ink.widthPt === before.widthPt) return;
  changeDrawn((mark) => (mark.kind === "text" || !mark.stroke ? mark : ({ ...mark, stroke: { ...mark.stroke, widthPt: ink.widthPt } } as Mark)), dragging);
}

/** Recolors what is selected on the frame. False when nothing there has a color. */
export function recolorDrawn(color: string, dragging = false): boolean {
  return changeDrawn((mark) => ({ ...mark, color: mark.kind === "shape" && mark.level === -1 && !isMoveBox(mark) ? shadeColor(color) : color }), dragging);
}

function changeDrawn(change: (mark: Exclude<Mark, ImageMark>) => Mark, dragging: boolean): boolean {
  const picked = selectedMarks().filter((mark) => mark.kind !== "image");
  if (!drawnFrameId() || picked.length === 0) return false;
  // While dragging in a color picker, the changes make one undo step.
  if (!dragging) breakUndoGroup();
  applyDrawing((p) => picked.reduce((next, { id }) => updateMark(id, (mark): Mark => (mark.kind === "image" ? mark : change(mark)))(next), p));
  if (!dragging) breakUndoGroup();
  return true;
}

/* ---------- pictures ---------- */

const PICTURES = ".jpg,.jpeg,.png,image/jpeg,image/png";

/** Gives a frame a picture that fills it, in place of the one it has. */
export async function setFramePicture(frameId: string, file: Blob & { name?: string }): Promise<void> {
  const asset = await storePicture(file);
  if (!asset) return;
  step((p) => setPicture(frameId, newPicture(asset.id, frameSize(p), asset.heightPx / Math.max(1, asset.widthPx)))({ ...p, assets: [...p.assets, asset] }));
}

/** Adds a frame with a picture on it, after the one in use. */
export async function newFrameWithPicture(file: File): Promise<void> {
  newFrameHere();
  const { selection } = session();
  if (selection?.kind === "frame") await setFramePicture(selection.ids[0]!, file);
}

export async function pickFramePicture(frameId: string): Promise<void> {
  const file = await pickFile(PICTURES);
  if (file) await setFramePicture(frameId, file);
}

export const removeFramePicture = (frameId: string): void => step(setPicture(frameId, undefined));

/** The frame a picture pasted or dropped now belongs to: the one open when it has none yet, or the one picked among all frames. */
export function frameWantingPicture(): string | undefined {
  const p = project();
  if (shownTab(p, session().tab) !== "storyboards" || session().boardView !== "frames") return undefined;
  const open = findFrame(p, drawnFrameId());
  if (open) return pictureOf(open.frame.marks) ? undefined : open.frame.id;
  const { selection } = session();
  return selection?.kind === "frame" ? findFrame(p, selection.ids[0])?.frame.id : undefined;
}

/* ---------- storyboard pages from a file ---------- */

/** The longer side of a page made from a picture, in points. */
const PAGE_LONG_PT = 792;

/** Adds the pages of a PDF, or a picture, as storyboard pages to box frames on. */
export async function importBoardPages(): Promise<void> {
  const file = await pickFile(`.pdf,application/pdf,${PICTURES}`);
  if (file) await addBoardPages(file);
}

export async function addBoardPages(file: File): Promise<void> {
  const added: { asset: Asset; widthPt: number; heightPt: number }[] = [];
  const busy = { text: `Reading ${file.name}…` };
  session().flashNotice(busy);
  try {
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const { pagePictures } = await import("../io/boardPdf");
      await pagePictures(file, ({ blob, widthPx, heightPx, widthPt, heightPt }, number) => {
        const asset: Asset = { id: newId(), name: `${file.name}, page ${number}`, type: "image/jpeg", widthPx, heightPx };
        putAsset(asset.id, blob);
        added.push({ asset, widthPt, heightPt });
      });
    } else {
      const asset = await storePicture(file);
      if (asset) {
        const k = PAGE_LONG_PT / Math.max(asset.widthPx, asset.heightPx);
        added.push({ asset, widthPt: asset.widthPx * k, heightPt: asset.heightPx * k });
      }
    }
  } catch (error) {
    notify(errorText(error, `${file.name} could not be read.`));
    return;
  } finally {
    session().clearNotice(busy);
  }
  if (added.length === 0) return;
  let first = "";
  step((p) => {
    let next: Project = { ...p, assets: [...p.assets, ...added.map(({ asset }) => asset)] };
    for (const [i, { asset, widthPt, heightPt }] of added.entries()) {
      const board = createBoard(next);
      const size = { widthPt, heightPt };
      const name = added.length > 1 ? `${file.name.replace(/\.[^.]+$/, "")} ${i + 1}` : file.name.replace(/\.[^.]+$/, "");
      first ||= board.id;
      next = addBoard({ ...board, name, sheet: { ...size, marks: [newPicture(asset.id, size, asset.heightPx / Math.max(1, asset.widthPx))] } })(next);
    }
    return next;
  });
  const s = session();
  s.setTab("storyboards");
  s.setBoardView("pages");
  s.setBoardId(first);
  s.setActiveTool("crop");
}

export type PageBox = { x: number; y: number; widthPt: number; heightPt: number };

/** A mark moved and scaled from a page into a frame. */
function scaled(mark: Mark, k: number, dx: number, dy: number): Mark {
  const at = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: p.x * k + dx, y: p.y * k + dy });
  const stroke = "stroke" in mark && mark.stroke ? { stroke: { ...mark.stroke, widthPt: mark.stroke.widthPt * k } } : {};
  if (mark.kind === "line") return { ...mark, ...stroke, points: mark.points.map(at) } as Mark;
  if (mark.kind === "text")
    return { ...at(mark), style: { ...mark.style, sizePt: mark.style.sizePt * k }, ...(mark.widthPt ? { widthPt: mark.widthPt * k } : {}), ...(mark.minHeightPt ? { minHeightPt: mark.minHeightPt * k } : {}) };
  if (mark.kind === "image") return { ...at(mark), widthPt: mark.widthPt * k };
  return { ...at(mark), ...stroke, widthPt: mark.widthPt * k, heightPt: mark.heightPt * k } as Mark;
}

/**
 * Makes a frame out of the box drawn on the open storyboard page: the piece of
 * the page's picture under it, and what is drawn inside it. The page stays as it is.
 */
export async function frameFromPage(box: PageBox, to: { shotId: string } | { sceneId: string }): Promise<void> {
  const p = project();
  const boardId = openBoardId(p, session().boardId);
  const ref = boardId ? boardSheet(boardId) : null;
  const sheet = findSheet(p, ref);
  if (!sheet) return;
  const size = frameSize(p);
  const frame = createFrame("shotId" in to ? to.shotId : undefined);
  const assets: Asset[] = [];

  const picture = pictureOf(sheet.marks);
  const source = picture && assetBlob(picture.assetId);
  if (picture && source) {
    const asset = p.assets.find((one) => one.id === picture.assetId)!;
    const px = asset.widthPx / picture.widthPt;
    const piece = await cropPicture(source, { x: (box.x - picture.x) * px, y: (box.y - picture.y) * px, width: box.widthPt * px, height: box.heightPt * px });
    if (piece) {
      const cut: Asset = { id: newId(), name: asset.name, type: asset.type, widthPx: piece.widthPx, heightPx: piece.heightPx };
      putAsset(cut.id, piece.blob);
      assets.push(cut);
      frame.marks.push({ ...newPicture(cut.id, size, piece.heightPx / piece.widthPx) });
    }
  }

  const k = Math.max(size.widthPt / box.widthPt, size.heightPt / box.heightPt);
  const view = sheetView(p, ref);
  const inside = sheet.marks.filter((mark) => {
    if (mark === picture) return false;
    const b = markBounds(view, mark);
    const [x, y] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
    return x >= box.x && x <= box.x + box.widthPt && y >= box.y && y <= box.y + box.heightPt;
  });
  frame.marks.push(...copyMarks(inside).map((mark) => scaled(mark, k, (size.widthPt - box.widthPt * k) / 2 - box.x * k, (size.heightPt - box.heightPt * k) / 2 - box.y * k)));

  // A frame of the shot with nothing on it yet is the one it was waiting for.
  const blank = "shotId" in to ? framesOf(p, to.shotId).find((one) => one.marks.length === 0) : undefined;
  if (blank) frame.id = blank.id;
  step((now) => {
    const withAssets = assets.length > 0 ? { ...now, assets: [...now.assets, ...assets] } : now;
    if (blank) return updateFrame(blank.id, (one) => ({ ...one, marks: frame.marks }))(withAssets);
    return ("shotId" in to ? addFrameForShot(frame) : addFrame(to.sceneId, frame))(withAssets);
  });
  const label = frameLabel(project(), frame.id);
  session().flashNotice({ text: "shotId" in to ? blank ? `The drawing is on frame ${label}.` : `Frame ${label} added.` : "Added to the frames, not linked to a shot.", over: true, action: { label: "Show it", run: () => showFrame(frame.id) } });
}

