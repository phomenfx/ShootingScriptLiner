/** Storyboard frames: adding, opening, linking, pictures, and showing them full screen. */
import { cutPage, type BoardPage } from "../io/boardPages";
import { cropPicture } from "../lib/cropPicture";
import type { Quad } from "../lib/findBoxes";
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
  moveFrames,
  newDrawing,
  newPicture,
  pictureOf,
  sceneFrames,
  setFrameShape,
  setPicture,
  shotForFrame,
  toggleFrameField,
  UNORGANIZED,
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
import { confirm, errorText, notify, pickFile, pickFiles, PICTURES, project, session } from "./shared";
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

/** Shows the storyboard full screen, from a frame, the picked one, or the first. Frames in no scene are left out. */
export function present(frameId?: string): void {
  const p = project();
  const frames = sceneFrames(p);
  const { selection } = session();
  const picked = selection?.kind === "frame" ? selection.ids[0] : selection?.kind === "shot" ? framesOf(p, selection.ids[0]!)[0]?.id : undefined;
  const from = [frameId, drawnFrameId(), picked, frames[0]?.id].find((id) => frames.some((frame) => frame.id === id));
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
export function newFrame(home: string, at?: number): void {
  const frame = createFrame();
  step(addFrame(home, frame, at));
  reveal(frame.id);
}

/** Adds a blank frame before or after another. */
export function newFrameBeside(frameId: string, side: "before" | "after"): void {
  const found = findFrame(project(), frameId);
  if (found) newFrame(found.home, found.frameIndex + (side === "after" ? 1 : 0));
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

/** Duplicates frames, each right after itself. */
export function copyFrames(frameIds: string[]): void {
  const copies = framesNamed(frameIds).map((frame) => ({ of: frame.id, copy: copyOfFrame(frame) }));
  if (copies.length === 0) return;
  step((p) =>
    copies.reduce((next, { of, copy }) => {
      const { home, frameIndex } = findFrame(next, of)!;
      return addFrame(home, copy, frameIndex + 1)(next);
    }, p)
  );
  revealAll(copies.map(({ copy }) => copy.id));
}

/** Frames by id, in the order they are in. */
const framesNamed = (frameIds: string[]): Frame[] => allFrames(project()).filter((frame) => frameIds.includes(frame.id));

function revealAll(frameIds: string[]): void {
  if (frameIds.length === 1) reveal(frameIds[0]!);
  else session().selectMany("frame", frameIds);
}

/** The frame last picked on its own, where a Shift-click starts from. */
let pickedFrom: string | undefined;

/** Picks a frame. Shift picks all from the last one, and Ctrl adds or takes away one. */
export function pickFrame(frameId: string, { shift = false, toggle = false } = {}): void {
  const { selection, select, selectMany } = session();
  const now = selection?.kind === "frame" ? selection.ids : [];
  const all = allFrames(project()).map((frame) => frame.id);
  const from = shift ? all.indexOf(pickedFrom && now.includes(pickedFrom) ? pickedFrom : now[0] ?? "") : -1;
  if (from >= 0) {
    const to = all.indexOf(frameId);
    return selectMany("frame", all.slice(Math.min(from, to), Math.max(from, to) + 1));
  }
  pickedFrom = frameId;
  if (toggle) selectMany("frame", now.includes(frameId) ? now.filter((id) => id !== frameId) : [...now, frameId]);
  else select("frame", frameId);
}

/** Copies frames. Cut ones stay where they are until they are pasted. */
export function clipFrames(frameIds: string[], cut = false): void {
  const frames = framesNamed(frameIds);
  if (frames.length > 0) session().setOutlineClipboard({ kind: "frames", frames: structuredClone(frames), ...(cut ? { cut } : {}) });
}

/** Cut frames that weren't pasted are only copied after all. */
export function keepCutFrames(): void {
  const clip = session().outlineClipboard;
  if (clip?.kind === "frames" && clip.cut) session().setOutlineClipboard({ kind: "frames", frames: clip.frames });
}

/** Pastes frames onto the shot picked, after the frame in use, or at the end of the scene in use. Copies of shots elsewhere come unlinked. */
export function pasteFrames({ frames, cut }: { frames: Frame[]; cut?: boolean }): void {
  const p = project();
  const { selection } = session();
  const near = findFrame(p, drawnFrameId() ?? (selection?.kind === "frame" ? selection.ids[selection.ids.length - 1] : undefined));
  const scene = near ? near.scene : sceneInUse(p);
  const home = near?.home ?? scene?.id;
  const shotId = selection?.kind === "shot" && !near ? selection.ids[0] : undefined;
  if (!home) return void session().flashNotice("Add a scene first, then paste the frame into it.");
  const moving = cut ? framesNamed(frames.map((frame) => frame.id)).map((frame) => frame.id) : [];
  if (moving.length > 0) {
    moveFramesTo(moving, shotId ? { shotId } : { home, before: near?.frames[near.frameIndex + 1]?.id });
    return keepCutFrames();
  }
  const copies = frames.map((frame) => {
    const { shotId: linked, ...copy } = copyOfFrame(frame);
    return linked && !shotId && scene?.shots.some((shot) => shot.id === linked) ? { ...copy, shotId: linked } : copy;
  });
  const ids = copies.map((copy) => copy.id);
  step((now) =>
    shotId
      ? moveFrames(ids, { shotId })(copies.reduce((next, copy) => addFrame(UNORGANIZED, copy)(next), now))
      : copies.reduce((next, copy, i) => addFrame(home, copy, near ? near.frameIndex + 1 + i : undefined)(next), now)
  );
  if (drawnFrameId() || shownTab(p, session().tab) !== "storyboards") showFrame(ids[ids.length - 1]!);
  else revealAll(ids);
}

/** Removes frames, asking first when something is on them. The one after them, or before, is picked. */
export async function removeFrames(frameIds: string[]): Promise<void> {
  const frames = framesNamed(frameIds);
  if (frames.length === 0) return;
  const linked = frames.filter((frame) => frame.shotId).length;
  const [one] = frames;
  const what = frames.length > 1 ? `these ${frames.length} frames and everything on them` : `${linked ? `frame ${frameLabel(project(), one!.id)}` : "this frame"} and everything on it`;
  const stays = linked === 0 ? "" : linked === 1 ? " Its shot stays." : " Their shots stay.";
  if (frames.some((frame) => frame.marks.length > 0) && usePrefsStore.getState().confirmDeletes && !(await confirm(`Delete ${what}?${stays}`, "Delete", true))) return;
  const all = allFrames(project());
  const at = all.indexOf(frames[0]!);
  const near = all.slice(at).find((frame) => !frames.includes(frame)) ?? all[at - 1];
  const wasOpen = frames.some((frame) => frame.id === drawnFrameId());
  step((p) => frames.reduce((next, { id }) => deleteFrame(id)(next), p));
  if (wasOpen) session().setFrameId(near?.id ?? null);
  else if (near) session().select("frame", near.id);
  else session().clearSelection();
}

/** Moves a frame one place among those of its scene. */
export function shiftFrame(frameId: string, by: 1 | -1): void {
  const found = findFrame(project(), frameId);
  if (!found || !found.frames[found.frameIndex + by]) return;
  step(moveFrames([frameId], { home: found.home, before: found.frames[found.frameIndex + (by > 0 ? 2 : -1)]?.id }));
}

/** Where frames can be sent: a place in a scene or in Unorganized, a shot, or a new shot of a scene. */
export type FrameTarget = { home: string; before?: string } | { shotId: string } | { newShotIn: string };

/**
 * Moves frames, and says where they went when that is another scene or a shot. They
 * stay picked, except when they were sent `away` from here: then so does what is on
 * screen, for the next ones, and the notice leads to them.
 */
export function moveFramesTo(frameIds: string[], to: FrameTarget, away = false): void {
  const before = project();
  const moving = framesNamed(frameIds);
  if (moving.length === 0) return;
  const homes = (p: Project) => moving.map((frame) => findFrame(p, frame.id)!.home).join();
  step(moveFrames(frameIds, "newShotIn" in to ? { home: to.newShotIn, newShot: createShot(before) } : to));
  const p = project();
  if (p === before) return;
  const first = findFrame(p, moving[0]!.id)!;
  const labels = moving.map((frame) => frameLabel(p, frame.id)).join(", ");
  const left = homes(p) !== homes(before);
  let text = "";
  if ("newShotIn" in to) text = `Shot ${frameLabel(p, moving[0]!.id)} added to the shot list.`;
  else if ("shotId" in to) text = moving.length > 1 ? `Linked as frames ${labels}.` : `Linked as frame ${labels}.`;
  else if (left) {
    const lost = moving.some((frame) => frame.shotId) ? ", not linked to a shot" : "";
    text = first.scene ? `Moved to scene ${sceneNumber(p, first.sceneIndex)}${lost}.` : `Moved to Unorganized${lost}.`;
  }
  const goneFrom = away && left && !drawnFrameId();
  if (text) session().flashNotice({ text, over: true, ...(goneFrom ? { action: { label: "Show it", run: () => showFrame(first.frame.id) } } : {}) });
  if (goneFrom) session().clearSelection();
  else if (!drawnFrameId()) session().selectMany("frame", moving.map((frame) => frame.id));
}

/** What deleting scenes also takes: "3 storyboard frames", or nothing. */
export function framesIn(scenes: Scene[]): { text: string; drawn: number } {
  const frames = scenes.flatMap((scene) => scene.frames ?? []);
  return { text: frames.length === 0 ? "" : `${frames.length} storyboard ${frames.length === 1 ? "frame" : "frames"}`, drawn: frames.filter((frame) => frame.marks.length > 0 || frame.caption).length };
}

/* ---------- shots ---------- */

/** Links a frame to a shot of any scene, or to none. */
export const setFrameShot = (frameId: string, shotId: string | undefined): void => step(shotId ? moveFrames([frameId], { shotId }) : linkFrame(frameId, undefined));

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

/* ---------- boards drawn on paper ---------- */

/** Opens the window that cuts pictures or PDFs of storyboards into frames, asking for the files first. */
export async function importBoards(files?: File[]): Promise<void> {
  const chosen = files ?? (await pickFiles(`${PICTURES},.pdf,application/pdf`));
  if (chosen.length > 0) session().setBoardFiles(chosen);
}

/** Makes a frame in Unorganized of every box on some pages, in one undo step. False when it could not be done. */
export async function addBoards(pages: (BoardPage & { boxes: Quad[] })[]): Promise<boolean> {
  const added: { frame: Frame; asset: Asset }[] = [];
  const size = frameSize(project());
  try {
    for (const page of pages) {
      if (page.boxes.length === 0) continue;
      for (const { blob, widthPx, heightPx } of await cutPage(page, page.boxes)) {
        const asset: Asset = { id: newId(), name: page.name, type: "image/jpeg", widthPx, heightPx };
        putAsset(asset.id, blob);
        added.push({ asset, frame: { ...createFrame(), marks: [newDrawing(asset.id, size, heightPx / widthPx)] } });
      }
    }
  } catch (error) {
    notify(errorText(error, "The drawings could not be cut out."));
    return false;
  }
  step((p) => added.reduce((next, { frame }) => addFrame(UNORGANIZED, frame)(next), { ...p, assets: [...p.assets, ...added.map(({ asset }) => asset)] }));
  const s = session();
  s.setTab("storyboards");
  s.setBoardView("frames");
  s.setFrameId(null);
  s.selectMany("frame", added.slice(0, 1).map(({ frame }) => frame.id));
  s.flashNotice({ text: `${added.length} ${added.length === 1 ? "frame" : "frames"} added to Unorganized. Drag them to their scenes and shots.`, over: true });
  return true;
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
export async function frameFromPage(box: PageBox, to: { shotId: string } | { home: string }): Promise<void> {
  const p = project();
  const boardId = openBoardId(p, session().boardId);
  const ref = boardId ? boardSheet(boardId) : null;
  const sheet = findSheet(p, ref);
  if (!sheet) return;
  const size = frameSize(p);
  const frame = createFrame();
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

  step((now) => moveFrames([frame.id], to)(addFrame(UNORGANIZED, frame)({ ...now, assets: [...now.assets, ...assets] })));
  session().flashNotice({ text: "shotId" in to ? `Frame ${frameLabel(project(), frame.id)} added.` : "Added to the frames, not linked to a shot.", over: true, action: { label: "Show it", run: () => showFrame(frame.id) } });
}

