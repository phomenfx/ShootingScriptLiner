/**
 * The project being edited, with undo and redo.
 *
 * Every change goes through `apply` with a pure edit from `model/edits`.
 * Undo steps are grouped: changes that follow each other quickly (a drag,
 * typing in a field) make one step. `breakUndoGroup` ends a group early.
 */
import { keepColors } from "../model/colors";
import { stampRevisions, tagShots } from "../model/revisions";
import { keepDays } from "../model/schedule";
import { create } from "zustand";
import { temporal } from "zundo";
import { createProject } from "../model/defaults";
import { namedProfileEdit } from "../model/profiles";
import type { Project as NewProject } from "../model/types";
import { usePrefsStore } from "./prefsStore";
import type { Edit } from "../model/edits";
import type { Project } from "../model/types";

/** A pause this long between changes starts a new undo step. */
const UNDO_GROUP_MS = 400;
const UNDO_LIMIT = 200;

type ProjectState = {
  project: Project;
  /** The project as last saved or opened. The project is unsaved when it differs. */
  savedProject: Project;
  /** When it was last saved to a file, since it was opened. */
  savedAt?: Date;
  /** With `revised`, those shots count as changed for the revision, not the ones the edit touches. */
  apply: (edit: Edit, revised?: string[]) => void;
};

let groupTimer: ReturnType<typeof setTimeout> | undefined;

let held = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => (held = true), true);
  for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, () => (held = false), true);
}
/** Whether a button, finger or pen is down, so a drag may be going on. */
export const pointerHeld = (): boolean => held;

/** Closes the step after a pause, but not while a drag is held still. */
const closeGroupLater = (): void => {
  clearTimeout(groupTimer);
  groupTimer = setTimeout(() => (held ? closeGroupLater() : (groupTimer = undefined)), UNDO_GROUP_MS);
};

/** Makes the next change its own undo step, however soon it comes. */
export function breakUndoGroup(): void {
  clearTimeout(groupTimer);
  groupTimer = undefined;
}

/** A new project with the settings of the profile new ones start with. */
export function freshProject(): NewProject {
  const { profiles, newProfile } = usePrefsStore.getState();
  return namedProfileEdit(profiles, newProfile)?.(createProject()) ?? createProject();
}

export const useProjectStore = create<ProjectState>()(
  temporal(
    (set) => {
      const project = freshProject();
      return {
        project,
        savedProject: project,
        apply: (edit, revised) =>
          set((state) => {
            // Colors pass down from scenes and setups, and the schedule follows
            // shots that come, go or change setup. While revisions are tracked, changed shots get the current revision's tag.
            const edited = keepDays(state.project, keepColors(state.project, edit(state.project)));
            const next = revised ? tagShots(edited, new Set(revised)) : stampRevisions(state.project, edited);
            return next === state.project ? state : { project: next };
          }),
      };
    },
    {
      limit: UNDO_LIMIT,
      partialize: (state) => ({ project: state.project }),
      equality: (past, current) => past.project === current.project,
      // Record the state before the first change of a burst and skip the rest.
      handleSet: (record) => (pastState, replace, currentState, deltaState) => {
        const inGroup = groupTimer !== undefined;
        closeGroupLater();
        if (!inGroup) {
          (record as (...args: unknown[]) => void)(pastState, replace, currentState, deltaState);
        }
      },
    }
  )
);

const history = () => useProjectStore.temporal.getState();

/** Replaces the whole project (New, Open). Clears undo history; the result counts as saved. */
export function replaceProject(project: Project): void {
  history().pause();
  useProjectStore.setState({ project, savedProject: project, savedAt: undefined });
  history().resume();
  history().clear();
  breakUndoGroup();
}

/**
 * Applies an edit that is not something to undo, such as recording which
 * script PDF was imported. Clears undo history, since older steps would
 * bring back the state before it.
 */
export function applyWithoutUndo(edit: Edit): void {
  history().pause();
  useProjectStore.getState().apply(edit);
  history().resume();
  history().clear();
  breakUndoGroup();
}

/**
 * Applies an edit as part of the last undo step: undoing that step also undoes
 * this. For follow-ups that finish a gesture, like trimming a drawn line.
 */
export function applyIntoLastStep(edit: Edit): void {
  history().pause();
  useProjectStore.getState().apply(edit);
  history().resume();
}

/** Marks the open project as not saved to a file (restored autosave). */
export function markProjectUnsaved(): void {
  history().pause();
  useProjectStore.setState((state) => ({ savedProject: { ...state.savedProject } }));
  history().resume();
}

export function markProjectSaved(): void {
  history().pause();
  useProjectStore.setState((state) => ({ savedProject: state.project, savedAt: new Date() }));
  history().resume();
}

export function undoProject(): void {
  breakUndoGroup();
  history().undo();
}

export function redoProject(): void {
  breakUndoGroup();
  history().redo();
}

export function isProjectUnsaved(state: Pick<ProjectState, "project" | "savedProject">): boolean {
  return state.project !== state.savedProject;
}
