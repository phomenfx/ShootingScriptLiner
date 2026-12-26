/* The right-click menus of a page: for a mark, several marks, a guide line, or an empty spot. */
import type { MouseEvent } from "react";
import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import * as edits from "../../model/edits";
import { sceneNumber } from "../../model/numbering";
import { hiddenItems } from "../../model/rooms";
import { shotIdLabel } from "../../model/shotList";
import type { GuideLine, Mark, Project } from "../../model/types";
import { applyDrawing } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { NormalizedPoint } from "../../types/annotations";
import { arrangeLists } from "../arrangeMenu";
import { boardLinks } from "../boardMenus";
import { openContextMenu, type ContextMenuItem } from "../ContextMenu";
import type { Point } from "../../lib/geometry";
import { newItemMenu, planActions } from "../planMenu";

/** `at`: where the pointer is on the page, in points. */
type Page = { project: Project; pageNum: number; at: Point; onScript: boolean; onFrame: boolean };

const arrangeItems = (count: number): ContextMenuItem[] => arrangeLists(count).map(({ label, items }) => ({ label, sub: items }));

/** What a floor plan offers for these marks, with a line under it. */
const planItems = (marks: Mark[]): ContextMenuItem[] => {
  const actions = planActions(marks);
  return actions.length > 0 ? [...actions.map(({ label, onSelect }) => ({ label, onSelect })), "separator"] : [];
};

function pasteItems(pageNum: number): ContextMenuItem[] {
  const disabled = !useSessionStore.getState().clipboard?.length;
  return [
    { label: "Paste", shortcut: keysFor("paste"), disabled, onSelect: () => commands.paste(pageNum) },
    { label: "Paste in place", shortcut: keysFor("pasteInPlace"), disabled, onSelect: () => commands.paste(pageNum, true) },
  ];
}
const editItems = (pageNum: number, locked: boolean): ContextMenuItem[] => [
  { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
  { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
  ...pasteItems(pageNum),
  { label: "Duplicate", shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
  { label: locked ? "Unlock position" : "Lock in place", shortcut: keysFor("lock"), onSelect: commands.toggleLockSelection },
];
const showHidden = (): ContextMenuItem => ({ label: "Show everything hidden", shortcut: keysFor("showAll"), onSelect: commands.showAllHidden });
const deleteItem = (): ContextMenuItem => ({ label: "Delete", shortcut: "Del", danger: true, onSelect: commands.deleteSelection });

export function openGuideMenu(e: MouseEvent, guide: GuideLine, { pageNum, onScript }: Page): void {
  const { page: _only, ...everywhere } = guide;
  const step = (edit: edits.Edit) => {
    breakUndoGroup();
    applyDrawing(edit);
    breakUndoGroup();
  };
  const where: ContextMenuItem =
    guide.page === undefined
      ? { label: "Only on this page", onSelect: () => step(edits.putGuide({ ...guide, page: pageNum })) }
      : { label: "Show on every page", onSelect: () => step(edits.putGuide(everywhere)) };
  openContextMenu(e, [
    ...(onScript ? [where, "separator" as const] : []),
    { label: "Delete guide line", danger: true, onSelect: () => step(edits.removeGuides(guide.id)) },
    { label: "Delete all guide lines", danger: true, onSelect: commands.clearGuides },
  ]);
}

/** Right-click where nothing is. */
export function openEmptyMenu(e: MouseEvent, { project, pageNum, at }: Page): void {
  const setup = commands.planSetup();
  const hidden = setup ? hiddenItems(project, setup).length : 0;
  openContextMenu(e, [
    ...newItemMenu(at),
    ...pasteItems(pageNum),
    ...(hidden > 0 ? ["separator" as const, { label: hidden === 1 ? "Show 1 hidden item" : `Show ${hidden} hidden items`, onSelect: commands.showHiddenHere }] : []),
  ]);
}

/** Right-click on one of several selected marks: every entry is for all of them. */
export function openMarksMenu(e: MouseEvent, marks: Mark[], { pageNum, onScript }: Page): void {
  openContextMenu(e, [
    ...editItems(pageNum, commands.selectionLocked()),
    "separator",
    ...arrangeItems(marks.length),
    "separator",
    ...planItems(marks),
    ...(onScript ? [{ label: "Hide shots", shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot }, showHidden()] : []),
    deleteItem(),
  ]);
}

/** What the shot of a mark offers. */
function shotItems(project: Project, shotId: string | undefined): ContextMenuItem[] {
  const found = edits.findShot(project, shotId);
  if (!found) return [];
  const label = shotIdLabel(project, found.sceneIndex, found.shotIndex);
  const scene = sceneNumber(project, found.sceneIndex);
  return [
    "separator",
    { label: `Select shot ${label}`, onSelect: () => useSessionStore.getState().select("shot", found.shot.id) },
    // The same as the shot's eye in the Scenes list: all its lines, notes and shapes hide.
    { label: `Hide shot ${label}`, shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
    { label: `Hide scene ${scene}`, shortcut: keysFor("hideScene"), onSelect: commands.hideSelectedScene },
    { label: `Go to start of scene ${scene}`, onSelect: () => void commands.jumpToScene(found.scene.id) },
    "separator",
    ...boardLinks(project, found.shot.id),
  ];
}

/** Right-click on one mark. `spot` is where on a line, and `first` goes on top. */
export function openMarkMenu(e: MouseEvent, mark: Mark, { project, pageNum, at, onScript, onFrame }: Page, { spot, first }: { spot?: { index: number; at: NormalizedPoint }; first: ContextMenuItem[] }): void {
  openContextMenu(e, [
    ...newItemMenu(at),
    ...first,
    ...editItems(pageNum, !!mark.locked),
    ...arrangeItems(1),
    ...(mark.kind !== "image" && (!onFrame || mark.kind === "text") ? [{ label: "Set as default", onSelect: commands.setSelectionAsDefault }] : []),
    ...(mark.kind === "line"
      ? [
          "separator" as const,
          { label: "Split here", onSelect: () => commands.splitSelection(spot?.index, spot?.at) },
          { label: "Rejoin", disabled: mark.points.length < 3, onSelect: commands.rejoinSelection },
        ]
      : []),
    ...shotItems(project, edits.markShotId(mark)),
    "separator",
    ...planItems([mark]),
    ...(onScript ? [showHidden()] : []),
    deleteItem(),
  ]);
}
