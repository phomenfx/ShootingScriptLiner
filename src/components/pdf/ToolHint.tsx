import { toolHint } from "../../lib/toolHints";
import { useDrawing, useSheetRef } from "../../stores/drawing";
import { useSessionStore } from "../../stores/sessionStore";

/** The line of help under the script for the tool in use. */
export function ToolHint() {
  const tool = useSessionStore((s) => s.activeTool);
  const planKind = useSessionStore((s) => s.planKind);
  const drawing = useSessionStore((s) => s.pathDrawing);
  const selected = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.length : 0));
  const pointPicked = useSessionStore((s) => s.pathPoint !== null);
  const sheet = useSheetRef() !== null;
  const { marks } = useDrawing();
  const picked = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids[0] : undefined));
  const mark = sheet && picked ? marks.find((one) => one.id === picked) : undefined;
  const text = toolHint({ tool, planKind, drawing, selected, pointPicked, sheet, wall: mark?.kind === "shape" && mark.shape === "wall" });
  return (
    <p className="script-hint" title={text}>
      {text}
    </p>
  );
}
