/*
 * The color bar above Properties. It shows the color of what is selected, and
 * clicking a swatch recolors that as one undo step. With nothing selected it is
 * the color new shots, lines and shapes start with, the same one as in Settings.
 * The lock says whether that color is passed down, from scene to setup to shot
 * to line. A mark locked to its shot's color recolors the shot.
 */
import { Lock, LockOpen, Pipette } from "lucide-react";
import { ColorInput } from "../ColorInput";
import * as commands from "../../commands";
import * as edits from "../../model/edits";
import { frameIdOf } from "../../model/sheets";
import { sceneColor, setupColor } from "../../model/colors";
import { colorSource, followColor, recolor } from "../../model/recolor";
import { findSetup } from "../../model/setups";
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
      : project.scenes.flatMap((scene) => [
          ...(selection.kind === "scene" && ids.has(scene.id) ? [sceneColor(project, scene)] : []),
          ...(selection.kind === "setup" ? (scene.setups ?? []).filter((setup) => ids.has(setup.id)).map((setup) => setupColor(project, scene, setup)) : []),
          ...(selection.kind === "shot" ? scene.shots.filter((shot) => ids.has(shot.id)).map((shot) => shot.color) : []),
        ]);
  return [...new Set(colors.map((color) => color.toUpperCase()))];
}

/** Recolors the selection. With nothing selected, sets the color new scenes and marks start with (on a storyboard frame, the color drawn with). */
export function applyColor(color: string, dragging = false): void {
  const { selection, ink } = useSessionStore.getState();
  const onFrame = !!commands.drawnFrameId();
  if (onFrame && selection?.kind !== "mark") return commands.drawWith({ ...ink, color }, dragging);
  if (onFrame && commands.recolorDrawn(color, dragging)) return;
  const recolors = selectedColors(drawing(), selection).length > 0;
  const edit: edits.Edit = (project: Project) =>
    // Marks locked to their shot recolor the shot, like any other locked field.
    recolors && (selection?.kind === "mark" || selection?.kind === "shot" || selection?.kind === "setup" || selection?.kind === "scene")
      ? recolor(project, { kind: selection.kind, ids: selection.ids }, color)
      : edits.updateSettings((s) => ({ ...s, general: { ...s.general, newShotColor: color } }))(project);
  // While dragging in the picker, the changes merge into one undo step.
  if (!dragging) breakUndoGroup();
  // Shots, setups and scenes recolor their marks on the script; marks are recolored where they are.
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

/** Locks what is selected to the color passed down to it, or gives each its own (starting from that one). */
function setFollows(follow: boolean): void {
  breakUndoGroup();
  const { selection } = useSessionStore.getState();
  if (selection?.kind === "setup" || selection?.kind === "shot") {
    const { kind, ids } = selection;
    useProjectStore.getState().apply((project) => followColor(project, { kind, ids }, follow));
    return breakUndoGroup();
  }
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

export function ColorBar() {
  const newShotColor = useProjectStore((s) => s.project.settings.general.newShotColor);
  // On a storyboard frame it is the color drawn with.
  const sheet = useSheetRef();
  const onFrame = !!frameIdOf(sheet);
  const ink = useSessionStore((s) => s.ink.color);
  const project = useDrawing();
  const selection = useSessionStore((s) => s.selection);
  const picked = onFrame && selection?.kind !== "mark" ? [] : selectedColors(project, selection);
  const current = picked[0] ?? (onFrame ? ink : newShotColor);
  const mixed = picked.length > 1;
  // A line has its shot's color, a shot its setup's or scene's, and a setup its scene's.
  const linked = linkedMarks(project, selection);
  const kind = !onFrame && (selection?.kind === "setup" || selection?.kind === "shot") ? selection.kind : null;
  const from = kind && colorSource(project, kind, selection!.ids[0]!);
  const canFollow = linked.length > 0 || !!from;
  const follows = from ? selection!.ids.every((id) => (kind === "setup" ? findSetup(project, id)?.setup.color === undefined : edits.findShot(project, id)?.shot.followsColor)) : linked.length > 0 && linked.every((m) => m.color === undefined);
  const lockTitle =
    from
      ? follows
        ? `Follows the ${from}'s color. Click, or pick a color, to give it its own.`
        : `Has its own color. Click to follow the ${from}'s color.`
      : linked.length === 0
      ? selection?.kind === "scene"
        ? "Setups and shots follow the scene's color until they get their own"
        : "Select a setup, a shot or something linked to a shot to lock its color to what it belongs to"
      : follows
        ? "Follows the shot's color (swatches recolor the shot). Click to give it its own color."
        : "Has its own color. Click to follow the shot's color again.";
  const target = selection?.kind === "shot" ? "the selected shot" : selection?.kind === "setup" ? "the setup, and the shots that follow it" : selection?.kind === "scene" ? "the scene, and what follows it" : selection?.kind === "mark" ? "the selection" : null;
  const hint = (color: string) =>
    picked.length > 0 && target ? `${color}: recolors ${target}` : onFrame ? `${color}: draws on this frame` : `${color}: sets the default color for new scenes, lines and shapes`;
  return (
    <div className="color-bar" role="toolbar" aria-label="Color">
      <button
        type="button"
        className={`color-bar-lock${follows ? " is-locked" : ""}`}
        disabled={!canFollow}
        aria-pressed={follows}
        title={lockTitle}
        aria-label={lockTitle}
        onClick={() => setFollows(!follows)}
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
