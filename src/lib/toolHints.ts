import type { ActiveTool } from "../types/annotations";
import { isTwoEnded, type PlanTool } from "./planItems";

export type HintState = {
  tool: ActiveTool;
  /** What the plan tool places. */
  planKind?: PlanTool;
  /** Points placed so far on a Pen path being drawn, or corners of walls. */
  drawing: number;
  /** How many marks are selected. */
  selected: number;
  /** A point of the selected path is picked. */
  pointPicked: boolean;
  /** The one mark selected is a wall. */
  wall?: boolean;
  /** Drawing on a setup's plan or a storyboard page. */
  sheet?: boolean;
};

/** One line on what the active tool can do right now. */
export function toolHint({ tool, planKind = "camera", drawing, selected, pointPicked, sheet, wall }: HintState): string {
  if (tool === "plan") {
    if (planKind === "wall" && drawing > 0) return `${drawing >= 3 ? "Click the first corner to close the room. " : "Click the next corner. "}Double-click or Enter ends the walls. Backspace takes the last one back.`;
    if (planKind === "wall") return "Click from corner to corner, or drag out one wall. Ends join walls close by. Press V when the walls are done.";
    if (planKind === "room") return "Click for a room of the usual size, or drag from corner to corner. Hold Shift for equal sides.";
    if (planKind === "door" || planKind === "window") return "Click on a wall to put it there, or drag from one side to the other.";
    if (planKind === "furniture") return "Drag to draw it, or click for the usual size.";
    if (isTwoEnded(planKind)) return "Drag from one end to the other.";
    return "Click where it goes.";
  }
  if (tool === "line") return sheet ? "Drag to draw a line. Hold Shift to keep it straight." : "Drag to draw a line. Hold Ctrl to give it a new shot.";
  if (tool === "eraser") return "Drag across lines and shapes to remove them. Notes, pictures and locked marks stay.";
  if (tool === "arrow") return "Drag to where the arrow should point. Hold Shift to keep it straight.";
  if (tool === "push") return "Drag a box around what the camera ends on. It keeps the shape of the frame.";
  if (tool === "pull") return "Drag a box around where the camera starts. It keeps the shape of the frame.";
  if (tool === "crop") return "Drag a box around one drawing to make it a frame, then choose its shot.";
  if (tool === "text") return "Click where the note should go.";
  if (tool === "shape") return "Drag to draw the shape, or click for the usual size. Hold Shift for equal sides.";
  if (tool === "pen") return "Drag to draw freely. Hold Shift for a straight piece.";
  if (tool === "image") return "Click where the picture should go, then choose the file.";
  if (tool === "polygon") {
    if (drawing === 0) return "Click to place sharp points, or click and drag for curves.";
    const finish = drawing >= 3 ? "Click the first point to close the shape, or Enter to finish." : drawing === 2 ? "Enter to finish." : "";
    return `C switches the point between sharp and curved. Backspace removes it. ${finish}`.trim();
  }
  if (pointPicked) return "Drag or use the arrow keys to move the point. Double-click it for sharp or curved. Delete removes it.";
  if (selected > 1) return "Drag any of them to move them all. Shift+click adds or removes one.";
  if (selected === 1 && wall) return "Drag the wall in or out, or a corner. Double-click it to add a corner, then push either part.";
  if (selected === 1) return "Arrow keys nudge it. Right-click for more.";
  return "Click a mark to select it, or drag a box around several.";
}
