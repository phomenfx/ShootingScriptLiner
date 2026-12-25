/*
 * Sheets: blank pages to draw on besides the script. A setup can have one (its
 * plan), a project has any number of storyboard pages, and each storyboard frame
 * is one.
 *
 * Drawing works on a "view" of the project where the sheet stands in for the
 * script: its marks, its one page and its guide lines. So a sheet's marks never
 * mix with the script's, and never count toward pages or coverage.
 */
import { newId } from "../lib/ids";
import { shotCaption } from "./captions";
import { copySheet, findShot, unlinkMark, type Edit } from "./edits";
import { blankSheet, planOf, roomOf, writePlan } from "./rooms";
import { findFrame, frameSize, updateFrame } from "./frames";
import { findSetup } from "./setups";
import type { Board, Mark, Project, Sheet } from "./types";

/** Which page is being drawn on: `setup:ID`, `board:ID`, `frame:ID`, or null for the script. */
export type SheetRef = `setup:${string}` | `board:${string}` | `frame:${string}` | null;

export const setupSheet = (setupId: string): SheetRef => `setup:${setupId}`;
export const boardSheet = (boardId: string): SheetRef => `board:${boardId}`;
export const frameSheet = (frameId: string): SheetRef => `frame:${frameId}`;

const idOf = (ref: string) => ref.slice(ref.indexOf(":") + 1);
const isSetup = (ref: string) => ref.startsWith("setup:");
export const isFrameSheet = (ref: SheetRef): boolean => !!ref?.startsWith("frame:");
/** The frame a page is, if it is one. */
export const frameIdOf = (ref: SheetRef): string | undefined => (ref && isFrameSheet(ref) ? idOf(ref) : undefined);

/** Page sizes offered, upright. */
export const PAGE_SIZES = [
  { id: "letter", label: "Letter", widthPt: 612, heightPt: 792 },
  { id: "legal", label: "Legal", widthPt: 612, heightPt: 1008 },
  { id: "tabloid", label: "Tabloid", widthPt: 792, heightPt: 1224 },
  { id: "a4", label: "A4", widthPt: 595.28, heightPt: 841.89 },
  { id: "a3", label: "A3", widthPt: 841.89, heightPt: 1190.55 },
] as const;

/** Which of the sizes a page has, if any, and which way it lies. */
export function pageShape({ widthPt, heightPt }: Pick<Sheet, "widthPt" | "heightPt">) {
  const [short, long] = [Math.min(widthPt, heightPt), Math.max(widthPt, heightPt)];
  return { short, long, wide: widthPt > heightPt, size: PAGE_SIZES.find((s) => Math.abs(s.widthPt - short) < 1 && Math.abs(s.heightPt - long) < 1) };
}

/** The sheet, or undefined when what it belongs to is gone. A setup's shows what it shares with its room too. */
export function findSheet(project: Project, ref: SheetRef): Sheet | undefined {
  if (!ref) return undefined;
  if (isFrameSheet(ref)) {
    const frame = findFrame(project, idOf(ref))?.frame;
    return frame && { ...frameSize(project), marks: frame.marks, ...(frame.guides ? { guides: frame.guides } : {}) };
  }
  if (!isSetup(ref)) return project.boards?.find((board) => board.id === idOf(ref))?.sheet;
  const found = findSetup(project, idOf(ref));
  return found ? planOf(project, found.setup) : undefined;
}

const views = new WeakMap<Project, Map<string, Project>>();

/** The project as the drawing tools see it: itself on the script, or with the sheet in the script's place. */
export function sheetView(project: Project, ref: SheetRef): Project {
  if (!ref) return project;
  let known = views.get(project);
  if (!known) views.set(project, (known = new Map()));
  let view = known.get(ref);
  if (!view) {
    const sheet = findSheet(project, ref);
    const { guides: _guides, script: _script, ...rest } = project;
    view = {
      ...rest,
      marks: sheet?.marks ?? [],
      ...(sheet ? { script: { fileName: "", pageCount: 1, pages: [{ widthPt: sheet.widthPt, heightPt: sheet.heightPt, rotation: 0 }], fingerprint: "" } } : {}),
      ...(sheet?.guides ? { guides: sheet.guides } : {}),
    };
    known.set(ref, view);
  }
  return view;
}

/** A mark as a sheet keeps it: on its one page, with no link to a shot. It keeps the look and text it had. */
export function sheetMark(project: Project, mark: Mark): Mark {
  const found = mark.kind === "image" ? null : findShot(project, mark.shotId);
  let next = mark;
  if (mark.kind !== "image" && mark.shotId) {
    next = unlinkMark(project, mark);
    if (found && next.kind === "text" && mark.kind === "text" && mark.text === undefined) next = { ...next, text: shotCaption(project, found, mark.own) };
    if (found && next.kind === "line" && mark.kind === "line" && mark.caption.text === undefined)
      next = { ...next, caption: { ...next.caption, text: shotCaption(project, found, mark.own) } };
  }
  return next.page === 1 ? next : ({ ...next, page: 1 } as Mark);
}

/** Changes a sheet itself, such as its size. A setup in a room changes the room's. A frame's size is not its own. */
export const updateSheet =
  (ref: SheetRef, recipe: (sheet: Sheet) => Sheet): Edit =>
  (project) => {
    const sheet = findSheet(project, ref);
    if (!ref || !sheet) return project;
    const next = recipe(sheet);
    if (next === sheet) return project;
    if (isSetup(ref)) return writePlan(idOf(ref), sheet, next)(project);
    if (isFrameSheet(ref))
      return updateFrame(idOf(ref), ({ guides: _before, ...frame }) => ({ ...frame, marks: next.marks, ...(next.guides ? { guides: next.guides } : {}) }))(project);
    return { ...project, boards: project.boards!.map((board) => (board.id === idOf(ref) ? { ...board, sheet: next } : board)) };
  };

/** Runs an edit on the view of a sheet, and puts what it did to marks and guide lines back in the sheet. */
export const onSheet =
  (ref: SheetRef, edit: Edit): Edit =>
  (project) => {
    if (!ref) return edit(project);
    const view = sheetView(project, ref);
    const next = edit(view);
    if (next === view) return project;
    const { marks, guides, script: _view, ...rest } = next;
    const after: Project = {
      ...rest,
      marks: project.marks,
      ...(project.script ? { script: project.script } : {}),
      ...(project.guides ? { guides: project.guides } : {}),
    };
    if (marks === view.marks && guides === view.guides) return after;
    return updateSheet(ref, (sheet) => {
      const { guides: _before, ...kept } = sheet;
      return {
        ...kept,
        marks: marks.map((mark) => sheetMark(next, mark)),
        ...(guides?.length ? { guides: guides.map(({ page: _page, ...guide }) => guide) } : {}),
      };
    })(after);
  };

/** Everything drawn on in the project: rooms, plans of setups, frames, then storyboard pages. */
const allSheets = (project: Project): Pick<Sheet, "marks">[] => [
  ...(project.rooms ?? []).map((room) => room.sheet),
  ...project.scenes.flatMap((scene) => (scene.setups ?? []).flatMap((setup) => (setup.plan ? [setup.plan] : []))),
  ...project.scenes.flatMap((scene) => scene.frames ?? []),
  ...(project.boards ?? []).map((board) => board.sheet),
];

/** Every mark anywhere, on the script or a sheet. For what marks need, such as fonts and pictures. */
export const everyMark = (project: Project): Mark[] => [...project.marks, ...allSheets(project).flatMap((sheet) => sheet.marks)];

/* ---------- storyboard pages ---------- */

/** The next free name: Page 1, Page 2… */
function nextBoardName(project: Project): string {
  const names = new Set((project.boards ?? []).map((board) => board.name));
  let n = names.size + 1;
  while (names.has(`Page ${n}`)) n += 1;
  return `Page ${n}`;
}

export const createBoard = (project: Project, like?: Sheet): Board => ({
  id: newId(),
  name: nextBoardName(project),
  sheet: like ? { ...blankSheet(), widthPt: like.widthPt, heightPt: like.heightPt } : blankSheet(),
});

/** Adds a page after another one, or at the end. */
export const addBoard =
  (board: Board, afterId?: string): Edit =>
  (project) => {
    const boards = [...(project.boards ?? [])];
    const at = boards.findIndex((b) => b.id === afterId);
    boards.splice(at < 0 ? boards.length : at + 1, 0, board);
    return { ...project, boards };
  };

/** A copy of a page, right after it. */
export const duplicateBoard =
  (boardId: string, newBoardId: string): Edit =>
  (project) => {
    const board = project.boards?.find((b) => b.id === boardId);
    return board ? addBoard({ id: newBoardId, name: nextBoardName(project), sheet: copySheet(board.sheet) }, boardId)(project) : project;
  };

export const renameBoard =
  (boardId: string, name: string): Edit =>
  (project) => {
    const text = name.trim();
    const board = project.boards?.find((b) => b.id === boardId);
    if (!board || !text || board.name === text) return project;
    return { ...project, boards: project.boards!.map((b) => (b === board ? { ...b, name: text } : b)) };
  };

export const deleteBoard =
  (boardId: string): Edit =>
  (project) => {
    if (!project.boards?.some((b) => b.id === boardId)) return project;
    const { boards, ...rest } = project;
    const kept = boards!.filter((b) => b.id !== boardId);
    return kept.length > 0 ? { ...rest, boards: kept } : rest;
  };

/* ---------- finding a change ---------- */

/**
 * The page whose drawing differs between two versions of a project, when that is
 * all that differs: what an undo should bring into view. Undefined: none, or more than a drawing.
 * A change to a room shows in several setups; `open` is the one to stay on.
 */
export function changedDrawing(before: Project, after: Project, open?: SheetRef): { ref: SheetRef } | undefined {
  const same = (a: Project, b: Project) => JSON.stringify(withoutPlans(a)) === JSON.stringify(withoutPlans(b));
  if (before.scenes !== after.scenes && !same(before, after)) return undefined;
  if (before.marks !== after.marks) return { ref: null };
  const refs: SheetRef[] = [
    ...after.scenes.flatMap((scene) => (scene.setups ?? []).map((setup) => setupSheet(setup.id))),
    ...after.scenes.flatMap((scene) => (scene.frames ?? []).map((frame) => frameSheet(frame.id))),
    ...(after.boards ?? []).map((board) => boardSheet(board.id)),
  ];
  // A page that came back counts too: it had no sheet before.
  const differs = (ref: SheetRef) => drawnOn(after, ref).some((part, i) => part !== drawnOn(before, ref)[i]);
  const changed = open && refs.includes(open) && differs(open) ? open : refs.find(differs);
  return changed ? { ref: changed } : undefined;
}

/** What a page is made of, each as it is stored. */
function drawnOn(project: Project, ref: SheetRef): unknown[] {
  if (ref && isFrameSheet(ref)) {
    const frame = findFrame(project, idOf(ref))?.frame;
    return [frame?.marks, frame?.guides];
  }
  if (!ref || !isSetup(ref)) return [findSheet(project, ref)];
  const setup = findSetup(project, idOf(ref))?.setup;
  return setup ? [setup.plan, setup.hidden, roomOf(project, setup)?.sheet] : [];
}

const withoutPlans = (project: Project) =>
  project.scenes.map((scene) => ({
    ...scene,
    setups: scene.setups?.map(({ plan: _plan, hidden: _hidden, ...setup }) => setup),
    frames: scene.frames?.map(({ marks: _marks, guides: _guides, ...frame }) => frame),
  }));
