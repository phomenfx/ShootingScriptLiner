import type { LineStroke } from "../types/annotations";

const STROKE_OPTIONS: { value: LineStroke; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "dashed_2_2", label: "Dashed (2-2)" },
  { value: "dashed_3_3", label: "Dashed (3-3)" },
  { value: "dashed_4_4", label: "Dashed (4-4)" },
  { value: "dashed_4_3_2_3", label: "Dashed (4-3-2-3)" },
  { value: "dashed_4_3_16_3", label: "Dashed (4-3-16-3)" },
  { value: "dashed_8_4_4_4", label: "Dashed (8-4-4-4)" },
  { value: "dotted", label: "Dotted" },
];

/** Migrate legacy stroke names */
export function normalizeStroke(raw: string): LineStroke {
  if (raw === "dashed") return "dashed_4_4";
  if (raw === "dotted") return "dotted";
  if (STROKE_OPTIONS.some((o) => o.value === raw)) return raw as LineStroke;
  return "solid";
}
