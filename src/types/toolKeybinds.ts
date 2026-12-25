import type { ScriptTool } from "./annotations";

export type ToolKeybinds = {
  select: string;
  line: string;
  text: string;
  shape: string;
  pen: string;
  polygon: string;
  image: string;
  eraser: string;
};

export const DEFAULT_TOOL_KEYBINDS: ToolKeybinds = {
  select: "v",
  line: "f",
  text: "t",
  shape: "r",
  pen: "b",
  polygon: "g",
  image: "i",
  eraser: "e",
};

export const TOOL_KEYBIND_ORDER: ScriptTool[] = ["select", "line", "text", "shape", "pen", "polygon", "image", "eraser"];

export const TOOL_KEYBIND_LABELS: Record<ScriptTool, string> = {
  select: "Select",
  line: "Line",
  text: "Text",
  shape: "Shape",
  pen: "Freehand",
  polygon: "Pen",
  image: "Image",
  eraser: "Eraser",
};
