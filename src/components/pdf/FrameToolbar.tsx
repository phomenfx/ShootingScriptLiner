/* What a storyboard frame is drawn with: a few tools and widths. The color is picked in the color bar above Properties. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowUpRight, ChevronDown, ChevronLeft, Eraser, Ghost, ImagePlus, Maximize2, Minimize2, MousePointer2, Pencil, PenTool, Slash, Type } from "lucide-react";
import * as commands from "../../commands";
import { useShortcutKeys } from "../../hooks/useShortcutKeys";
import { INK_WIDTHS } from "../../lib/ink";
import { SHAPE_KINDS } from "../../lib/shapeGeometry";
import { formatToolKeyDisplay } from "../../lib/toolKeybinds";
import { choiceLabel } from "../../model/registry";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { ActiveTool, ScriptTool } from "../../types/annotations";
import { SHAPE_ICONS } from "./ScriptToolbar";

const ICON = { size: 17, strokeWidth: 1.75 } as const;

// Tools the script's toolbar has too are in the same order as there.
const FIRST: { id: ActiveTool; label: string; Icon: typeof Pencil; key?: ScriptTool; /** What the icon alone would not say. */ hint?: string }[] = [
  { id: "select", label: "Select", Icon: MousePointer2, key: "select" },
  { id: "text", label: "Text", Icon: Type, key: "text" },
];
const TOOLS: typeof FIRST = [
  { id: "pen", label: "Freehand", Icon: Pencil, key: "pen" },
  { id: "image", label: "Image", Icon: ImagePlus, key: "image" },
  { id: "eraser", label: "Eraser", Icon: Eraser, key: "eraser" },
];

/** For what the camera and people do. Only frames have them. */
const MOVES: typeof TOOLS = [
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { id: "push", label: "Push in", hint: "A box around where the camera ends", Icon: Minimize2 },
  { id: "pull", label: "Pull out", hint: "A box around where the camera starts", Icon: Maximize2 },
];

export function FrameToolbar() {
  useShortcutKeys(); // redraw when a key changes
  const tool = useSessionStore((s) => s.activeTool);
  const shapeKind = useSessionStore((s) => s.shapeKind);
  const ink = useSessionStore((s) => s.ink);
  const trace = useSessionStore((s) => s.traceFrame);
  const binds = usePrefsStore((s) => s.toolKeybinds);
  const { setActiveTool, setShapeKind, setTraceFrame } = useSessionStore.getState();
  const moreOn = tool === "line" || tool === "polygon" || tool === "shape";
  const ShapeIcon = SHAPE_ICONS[shapeKind]!;
  const MoreIcon = tool === "line" ? Slash : tool === "polygon" ? PenTool : ShapeIcon;
  const more: { key: string; label: string; Icon: typeof Pencil; on: boolean; pick: () => void }[] = [
    { key: "line", label: "Line", Icon: Slash, on: tool === "line", pick: () => setActiveTool("line") },
    { key: "polygon", label: "Pen", Icon: PenTool, on: tool === "polygon", pick: () => setActiveTool("polygon") },
    ...SHAPE_KINDS.map((kind) => ({ key: kind, label: choiceLabel("shape", kind), Icon: SHAPE_ICONS[kind]!, on: tool === "shape" && shapeKind === kind, pick: () => setShapeKind(kind) })),
  ];
  const buttons = (tools: typeof TOOLS) =>
    tools.map(({ id, label, Icon, key, hint }) => (
      <button key={id} type="button" className={[hint ? "plan-tool" : "script-tool", tool === id && "on"].filter(Boolean).join(" ")} aria-pressed={tool === id} aria-label={label} title={hint ? `${label}: ${hint}` : key ? `${label} (${formatToolKeyDisplay(binds[key])})` : label} onClick={() => setActiveTool(id)}>
        <Icon {...ICON} />
        {hint && <span>{label}</span>}
      </button>
    ));
  return (
    <div className="script-toolbar frame-toolbar" role="toolbar" aria-label="Frame drawing tools">
      <button type="button" className="tool-btn" title="Back to all frames (Esc)" onClick={commands.closeFrame}>
        <ChevronLeft size={14} strokeWidth={2} />
        All frames
      </button>
      <span className="script-sep" />
      {buttons(FIRST)}
      <Dropdown.Root modal={false}>
        <Dropdown.Trigger className={moreOn ? "script-tool frame-more on" : "script-tool frame-more"} aria-label="Lines and shapes" title="Lines and shapes">
          <MoreIcon {...ICON} />
          <ChevronDown size={12} strokeWidth={2} />
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content className="menu" align="start" sideOffset={4}>
            {more.map(({ key, label, Icon, on, pick }) => (
              <Dropdown.Item key={key} className="menu-item" role="menuitemradio" aria-checked={on} onSelect={pick}>
                <span className="menu-mark menu-mark-radio">{on ? "●" : ""}</span>
                <Icon size={15} strokeWidth={1.75} />
                <span className="menu-text">{label}</span>
              </Dropdown.Item>
            ))}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      {buttons(TOOLS)}
      {buttons(MOVES)}
      <span className="script-sep" />
      <span className="ink-group" role="group" aria-label="Width">
        {INK_WIDTHS.map(({ label, widthPt, shade }) => (
          <button key={label} type="button" className={widthPt === ink.widthPt ? "script-tool ink-width on" : "script-tool ink-width"} aria-pressed={widthPt === ink.widthPt} aria-label={label} title={shade ? "Shade: wide and light, behind the lines" : label} onClick={() => commands.drawWith({ color: ink.color, widthPt, ...(shade ? { shade } : {}) })}>
            <span style={{ height: Math.min(12, widthPt * 1.5), opacity: shade ? 0.4 : 1 }} />
          </button>
        ))}
      </span>
      <span className="script-spacer" />
      <label className="ghost-check" title="Shows the frame before this one faintly, to draw over">
        <input type="checkbox" aria-label="Show the frame before faintly" checked={trace} onChange={(e) => setTraceFrame(e.target.checked)} />
        <Ghost {...ICON} aria-hidden="true" />
        <span>Ghost</span>
      </label>
    </div>
  );
}
