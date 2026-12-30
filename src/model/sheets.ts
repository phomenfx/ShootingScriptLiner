/*
 * Sheets: blank pages to draw on besides the script. A setup can have one (its
 * plan), and each storyboard frame is one.
 *
 * Drawing works on a "view" of the project where the sheet stands in for the
 * script: its marks, its one page and its guide lines. So a sheet's marks never
 * mix with the script's, and never count toward pages or coverage.
 */
import { shotCaption } from "./captions";
import { findShot, unlinkMark, type Edit } from "./edits";
import { planOf, roomOf, writePlan } from "./rooms";
import { allFrames, findFrame, frameSize, updateFrame } from "./frames";
import { findSetup } from "./setups";
import type { Mark, Project, Sheet } from "./types";

/** Which page is being drawn on: `setup:ID`, `frame:ID`, or null for the script. */
export type SheetRef = `setup:${string}` | `frame:${string}` | null;

export const setupSheet = (setupId: string): SheetRef => `setup:${setupId}`;
export const frameSheet = (frameId: string): SheetRef => `frame:${frameId}`;

const idOf = (ref: string) => ref.slice(ref.indexOf(":") + 1);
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
    if (!isFrameSheet(ref)) return writePlan(idOf(ref), sheet, next)(project);
    return updateFrame(idOf(ref), ({ guides: _before, ...frame }) => ({ ...frame, marks: next.marks, ...(next.guides ? { guides: next.guides } : {}) }))(project);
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

/** Everything drawn on in the project: rooms, plans of setups, then frames. */
const allSheets = (project: Project): Pick<Sheet, "marks">[] => [
  ...(project.rooms ?? []).map((room) => room.sheet),
  ...project.scenes.flatMap((scene) => (scene.setups ?? []).flatMap((setup) => (setup.plan ? [setup.plan] : []))),
  ...allFrames(project),
];

/** Every mark anywhere, on the script or a sheet. For what marks need, such as fonts and pictures. */
export const everyMark = (project: Project): Mark[] => [...project.marks, ...allSheets(project).flatMap((sheet) => sheet.marks)];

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
    ...allFrames(after).map((frame) => frameSheet(frame.id)),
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
  if (!ref) return [];
  const setup = findSetup(project, idOf(ref))?.setup;
  return setup ? [setup.plan, setup.hidden, roomOf(project, setup)?.sheet] : [];
}

const withoutPlans = (project: Project) =>
  project.scenes.map((scene) => ({
    ...scene,
    setups: scene.setups?.map(({ plan: _plan, hidden: _hidden, ...setup }) => setup),
    frames: scene.frames?.map(({ marks: _marks, guides: _guides, ...frame }) => frame),
  }));
