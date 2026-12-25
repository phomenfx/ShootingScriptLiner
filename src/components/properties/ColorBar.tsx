/*
 * The color bar above Properties. It shows the color of what is selected, and
 * clicking a swatch recolors that as one undo step. With nothing selected it is
 * the color new shots and marks start with.
 * A mark locked to its shot's color recolors the shot.
 */
import { Lock, LockOpen, Pipette } from "lucide-react";
import { ColorInput } from "../ColorInput";
import * as commands from "../../commands";
import * as edits from "../../model/edits";
import { frameIdOf } from "../../model/sheets";
import { recolor } from "../../model/recolor";
import type { ImageMark, Mark, Project } from "../../model/types";
import { applyDrawing, drawing, useDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";

export const SWATCHES = [
  "#E53935",
  "#FB8C00",
  "#FDD835",
  "#43A047",
  "#00897B",
  "#1E88E5",
  "#3949AB",
  "#8E24AA",
  "#D81B60",
  "#6D4C41",
  "#757575",
  "#212121",
];

type Selection = ReturnType<typeof useSessionStore.getState>["selection"];

/** The colors of what is selected, each once. Empty when nothing selected has a color. */
export function selectedColors(project: Project, selection: Selection): string[] {
  if (!selection) return [];
  const ids = new Set(selection.ids);
  const colors =
    selection.kind === "mark"
      ? project.marks.flatMap((m) => (ids.has(m.id) && m.kind !== "image" ? [m.color ?? edits.findShot(project, m.shotId)?.shot.color ?? project.settings.general.newShotColor] : []))
      : selection.kind === "shot" || selection.kind === "scene"
        ? project.scenes.flatMap((scene) => scene.shots.filter((shot) => ids.has(shot.id) || ids.has(scene.id)).map((shot) => shot.color))
        : [];
  return [...new Set(colors.map((color) => color.toUpperCase()))];
}

/** Recolors the selection. With nothing selected, sets the color new shots and marks start with (on a storyboard frame, the color drawn with). */
export function applyColor(color: string, dragging = false): void {
  const { selection, ink } = useSessionStore.getState();
  const onFrame = !!commands.drawnFrameId();
  if (onFrame && selection?.kind !== "mark") return commands.drawWith({ ...ink, color }, dragging);
  if (onFrame && commands.recolorDrawn(color, dragging)) return;
  const recolors = selectedColors(drawing(), selection).length > 0;
  const edit: edits.Edit = (project: Project) =>
    // Marks locked to their shot recolor the shot, like any other locked field.
    recolors && selection && selection.kind !== "setup" && selection.kind !== "frame"
      ? recolor(project, { kind: selection.kind, ids: selection.ids }, color)
      : edits.updateSettings((s) => ({ ...s, general: { ...s.general, newShotColor: color } }))(project);
  // While dragging in the picker, the changes merge into one undo step.
  if (!dragging) breakUndoGroup();
  // Shots and scenes recolor their marks on the script; marks are recolored where they are.
  if (selection?.kind === "mark") applyDrawing(edit);
  else useProjectStore.getState().apply(edit);
  if (!dragging) breakUndoGroup();
}

/** Selected lines, notes and shapes that have a shot whose color they could follow. */
function linkedMarks(project: Project, selection: ReturnType<typeof useSessionStore.getState>["selection"]) {
  if (selection?.kind !== "mark") return [];
  const ids = new Set(selection.ids);
  return project.marks.filter((m): m is Exclude<Mark, ImageMark> => ids.has(m.id) && m.kind !== "image" && !!edits.findShot(project, m.shotId));
}

/** Locks the selected marks to their shot's color, or gives each its own (starting from the shot's). */
function setFollowsShot(follow: boolean): void {
  breakUndoGroup();
  applyDrawing((project) => {
    let next = project;
    for (const mark of linkedMarks(project, useSessionStore.getState().selection)) {
      const shotColor = edits.findShot(project, mark.shotId)!.shot.color;
      next = edits.updateMark(mark.id, (m) => {
        if (m.kind === "image") return m;
        if (!follow) return m.color === undefined ? { ...m, color: shotColor } : m;
        const { color: _gone, ...rest } = m;
        return rest as typeof m;
      })(next);
    }
    return next;
  });
  breakUndoGroup();
}

/** Tools that draw in the color picked here. */
const COLORED: readonly string[] = ["line", "text", "shape", "pen", "polygon"];

export function ColorBar() {
  const newShotColor = useProjectStore((s) => s.project.settings.general.newShotColor);
  // On a storyboard frame it is the color drawn with.
  const sheet = useSheetRef();
  const onFrame = !!frameIdOf(sheet);
  const tool = useSessionStore((s) => s.activeTool);
  const ink = useSessionStore((s) => s.ink.color);
  const project = useDrawing();
  const selection = useSessionStore((s) => s.selection);
  const picked = onFrame && selection?.kind !== "mark" ? [] : selectedColors(project, selection);
  // On the drawing tabs there is often nothing to color: floor plan items come in their own colors.
  if (sheet !== null && !onFrame && picked.length === 0 && !COLORED.includes(tool)) return null;
  const current = picked[0] ?? (onFrame ? ink : newShotColor);
  const mixed = picked.length > 1;
  const linked = linkedMarks(project, selection);
  const follows = linked.length > 0 && linked.every((m) => m.color === undefined);
  const lockTitle =
    linked.length === 0
      ? "Select a line, note or shape linked to a shot to lock its color to the shot"
      : follows
        ? "Follows the shot's color (swatches recolor the shot). Click to give it its own color."
        : "Has its own color. Click to follow the shot's color again.";
  const target = selection?.kind === "shot" ? "the selected shot" : selection?.kind === "scene" ? "the scene's shots" : selection?.kind === "mark" ? "the selection" : null;
  const hint = (color: string) =>
    picked.length > 0 && target ? `${color}: recolors ${target}` : onFrame ? `${color}: draws on this frame` : `${color}: default for new shots and marks`;
  return (
    <div className="color-bar" role="toolbar" aria-label="Color">
      <button
        type="button"
        className={`color-bar-lock${follows ? " is-locked" : ""}`}
        disabled={linked.length === 0}
        aria-pressed={follows}
        title={lockTitle}
        aria-label={lockTitle}
        onClick={() => setFollowsShot(!follows)}
      >
        {follows ? <Lock size={13} strokeWidth={1.75} /> : <LockOpen size={13} strokeWidth={1.75} />}
      </button>
      <label className="color-bar-current" title={mixed ? "Several colors. Pick one for all of them." : hint(current)}>
        <span className="color-bar-chip" style={{ background: mixed ? `linear-gradient(135deg, ${picked[0]} 50%, ${picked[1]} 50%)` : current }} />
        <Pipette size={13} strokeWidth={1.75} aria-hidden="true" />
        <ColorInput aria-label="Pick any color" value={current} onChange={(color) => applyColor(color.toUpperCase(), true)} />
      </label>
      {/* 12 swatches: one row, or two rows of 6, or three of 4, so wrapped rows stay even. */}
      <div className="color-bar-swatches">
      {SWATCHES.map((color) => (
        <button
          key={color}
          type="button"
          className={!mixed && color.toLowerCase() === current.toLowerCase() ? "color-bar-swatch on" : "color-bar-swatch"}
          style={{ background: color }}
          title={hint(color)}
          aria-label={hint(color)}
          onClick={() => applyColor(color)}
        />
      ))}
      </div>
    </div>
  );
}
