/* What a storyboard frame is drawn with: a few tools, colors and widths. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowUpRight, ChevronDown, ChevronLeft, Eraser, ImagePlus, Layers2, Maximize2, Minimize2, MousePointer2, Pencil, PenTool, Slash, Type } from "lucide-react";
import * as commands from "../../commands";
import { useShortcutKeys } from "../../hooks/useShortcutKeys";
import { INK_COLORS, INK_WIDTHS } from "../../lib/ink";
import { SHAPE_KINDS } from "../../lib/shapeGeometry";
import { formatToolKeyDisplay } from "../../lib/toolKeybinds";
import { choiceLabel } from "../../model/registry";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import type { ActiveTool, ScriptTool } from "../../types/annotations";
import { SHAPE_ICONS } from "./ScriptToolbar";

const ICON = { size: 17, strokeWidth: 1.75 } as const;

const TOOLS: { id: ActiveTool; label: string; Icon: typeof Pencil; key?: ScriptTool }[] = [
  { id: "select", label: "Select", Icon: MousePointer2, key: "select" },
  { id: "pen", label: "Pen", Icon: Pencil, key: "pen" },
  { id: "eraser", label: "Eraser", Icon: Eraser, key: "eraser" },
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { id: "push", label: "Push in: a box around where the camera ends", Icon: Minimize2 },
  { id: "pull", label: "Pull out: a box around where the camera starts", Icon: Maximize2 },
  { id: "text", label: "Text", Icon: Type, key: "text" },
  { id: "image", label: "Picture", Icon: ImagePlus, key: "image" },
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
    { key: "polygon", label: "Curve, point by point", Icon: PenTool, on: tool === "polygon", pick: () => setActiveTool("polygon") },
    ...SHAPE_KINDS.map((kind) => ({ key: kind, label: choiceLabel("shape", kind), Icon: SHAPE_ICONS[kind]!, on: tool === "shape" && shapeKind === kind, pick: () => setShapeKind(kind) })),
  ];
  return (
    <div className="script-toolbar frame-toolbar" role="toolbar" aria-label="Frame drawing tools">
      <button type="button" className="tool-btn" title="Back to all frames (Esc)" onClick={commands.closeFrame}>
        <ChevronLeft size={14} strokeWidth={2} />
        All frames
      </button>
      <span className="script-sep" />
      {TOOLS.map(({ id, label, Icon, key }) => (
        <button key={id} type="button" className={tool === id ? "script-tool on" : "script-tool"} aria-pressed={tool === id} aria-label={label} title={key ? `${label} (${formatToolKeyDisplay(binds[key])})` : label} onClick={() => setActiveTool(id)}>
          <Icon {...ICON} />
        </button>
      ))}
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
      <span className="script-sep" />
      <span className="ink-group" role="group" aria-label="Color">
        {INK_COLORS.map(({ color, label }) => (
          <button key={color} type="button" className={color === ink.color ? "ink-color on" : "ink-color"} aria-pressed={color === ink.color} aria-label={label} title={label} onClick={() => commands.drawWith({ ...ink, color })}>
            <span style={{ background: color }} />
          </button>
        ))}
        <label className={INK_COLORS.some(({ color }) => color === ink.color) ? "ink-color ink-any" : "ink-color ink-any on"} title="Any color">
          <span style={INK_COLORS.some(({ color }) => color === ink.color) ? undefined : { background: ink.color }} />
          <input type="color" aria-label="Any color" value={ink.color} onChange={(e) => commands.drawWith({ ...ink, color: e.target.value.toUpperCase() }, true)} />
        </label>
      </span>
      <span className="script-sep" />
      <span className="ink-group" role="group" aria-label="Width">
        {INK_WIDTHS.map(({ label, widthPt, shade }) => (
          <button key={label} type="button" className={widthPt === ink.widthPt ? "script-tool ink-width on" : "script-tool ink-width"} aria-pressed={widthPt === ink.widthPt} aria-label={label} title={shade ? "Shade: wide and light, behind the lines" : label} onClick={() => commands.drawWith({ color: ink.color, widthPt, ...(shade ? { shade } : {}) })}>
            <span style={{ height: Math.min(12, widthPt * 1.5), opacity: shade ? 0.4 : 1 }} />
          </button>
        ))}
      </span>
      <span className="script-spacer" />
      <button type="button" className={trace ? "plan-tool on" : "plan-tool"} aria-pressed={trace} title="Shows the frame before this one faintly, to draw over" onClick={() => setTraceFrame(!trace)}>
        <Layers2 size={15} strokeWidth={1.75} />
        <span>Trace last</span>
      </button>
    </div>
  );
}
