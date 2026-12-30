import { toolHint } from "../../lib/toolHints";
import { useDrawing, useSheetRef } from "../../stores/drawing";
import { useLineDraft } from "../../stores/lineDraft";
import { useSessionStore } from "../../stores/sessionStore";

/** The line of help under the script for the tool in use. */
export function ToolHint() {
  const tool = useSessionStore((s) => s.activeTool);
  const planKind = useSessionStore((s) => s.planKind);
  const drawing = useSessionStore((s) => s.pathDrawing);
  const selected = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.length : 0));
  const pointPicked = useSessionStore((s) => s.pathPoint !== null);
  const several = useSessionStore((s) => s.placeSeveral);
  const ref = useSheetRef();
  const sheet = ref !== null;
  const turningTo = useLineDraft((s) => s.turningTo);
  const { marks } = useDrawing();
  const picked = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids[0] : undefined));
  const mark = sheet && picked ? marks.find((one) => one.id === picked) : undefined;
  const text = turningTo ? `Hold here to go on to page ${turningTo}.` : toolHint({ tool, planKind, drawing, selected, pointPicked, sheet, plan: ref?.startsWith("setup:"), several, item: mark?.kind === "shape" && mark.plan ? mark.shape : undefined });
  return (
    <p className="script-hint" title={text}>
      {text}
    </p>
  );
}
