import type { PlanScale } from "../model/types";
import type { LengthUnit } from "./units";

/** The ruler has its own unit, so reading a page in inches leaves line widths in points. */
export type RulerUnit = LengthUnit | "cm";

export const RULER_UNITS: { value: RulerUnit; label: string }[] = [
  { value: "in", label: "Inches" },
  { value: "cm", label: "Centimeters" },
  { value: "mm", label: "Millimeters" },
  { value: "pt", label: "Points" },
];

export const isRulerUnit = (value: unknown): value is RulerUnit => RULER_UNITS.some((u) => u.value === value);

/** PDF points are real lengths: 72 to the inch. */
const POINTS: Record<RulerUnit, number> = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4 };

/** Spacing of a ruler's numbers in its unit, and how many parts each is split into, finest first. */
const STEPS: Record<RulerUnit, [number, number][]> = {
  pt: [[10, 10], [20, 4], [50, 10], [100, 10], [200, 4], [500, 10]],
  // Like a paper ruler: whole inches are numbered, with finer fractions as there is room.
  in: [[1, 32], [1, 16], [1, 8], [1, 4], [2, 4], [5, 10]],
  cm: [[1, 10], [1, 5], [2, 4], [5, 10], [10, 10]],
  mm: [[5, 5], [10, 10], [20, 4], [50, 10], [100, 10]],
};
/** On a plan drawn to scale the rulers count feet or meters. */
const SCALE_STEPS: Record<PlanScale["unit"], [number, number][]> = {
  ft: [[1, 12], [1, 4], [2, 4], [5, 5], [10, 10], [20, 4], [50, 10], [100, 10]],
  m: [[1, 10], [1, 4], [2, 4], [5, 5], [10, 10], [20, 4], [50, 10], [100, 10]],
};
/** Numbers closer than this (screen pixels) would run together, and ticks closer than this would blur. */
const MIN_LABEL_GAP_PX = 28;
const MIN_TICK_GAP_PX = 4;

/** `size` is how far the tick reaches: numbered, halfway between numbers, a quarter of the way, or the small ones. */
export type Tick = { px: number; size: "number" | "half" | "quarter" | "small"; label?: string };

/** The ticks along a page edge `lengthPt` long, at `pxPerPt` screen pixels per point. */
export function rulerTicks(lengthPt: number, pxPerPt: number, unit: RulerUnit | PlanScale): Tick[] {
  if (!(pxPerPt > 0) || !(lengthPt > 0)) return [];
  const scaled = typeof unit === "object";
  const perUnit = (scaled ? unit.pt : POINTS[unit]) * pxPerPt;
  const steps = scaled ? SCALE_STEPS[unit.unit] : STEPS[unit];
  const [major, parts] =
    steps.find(([size, parts]) => size * perUnit >= MIN_LABEL_GAP_PX && (size * perUnit) / parts >= MIN_TICK_GAP_PX) ?? steps[steps.length - 1]!;
  const ticks: Tick[] = [];
  const count = Math.floor((lengthPt * pxPerPt) / ((major / parts) * perUnit) + 1e-6);
  for (let i = 0; i <= count; i += 1) {
    const at = (i * major) / parts;
    const px = at * perUnit;
    if (i % parts === 0) ticks.push({ px, size: "number", label: String(Number(at.toFixed(2))) });
    else ticks.push({ px, size: (i * 2) % parts === 0 ? "half" : (i * 4) % parts === 0 ? "quarter" : "small" });
  }
  return ticks;
}

/** A page's size as people say it: "8.5 × 11 in". */
export function pageSizeLabel(widthPt: number, heightPt: number, unit: RulerUnit | PlanScale): string {
  if (typeof unit === "object") return `${Math.round((widthPt / unit.pt) * 10) / 10} × ${Math.round((heightPt / unit.pt) * 10) / 10} ${unit.unit}`;
  const decimals = unit === "in" ? 2 : unit === "cm" ? 1 : 0;
  const show = (pt: number) => String(Number((pt / POINTS[unit]).toFixed(decimals)));
  return `${show(widthPt)} × ${show(heightPt)} ${unit}`;
}
