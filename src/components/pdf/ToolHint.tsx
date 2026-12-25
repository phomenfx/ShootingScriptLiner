import { toolHint } from "../../lib/toolHints";
import { useSheetRef } from "../../stores/drawing";
import { useSessionStore } from "../../stores/sessionStore";

/** The line of help under the script for the tool in use. */
export function ToolHint() {
  const tool = useSessionStore((s) => s.activeTool);
  const drawing = useSessionStore((s) => s.pathDrawing);
  const selected = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.length : 0));
  const pointPicked = useSessionStore((s) => s.pathPoint !== null);
  const sheet = useSheetRef() !== null;
  const text = toolHint({ tool, drawing, selected, pointPicked, sheet });
  return (
    <p className="script-hint" title={text}>
      {text}
    </p>
  );
}
