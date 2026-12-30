/* Sizes on a floor plan that is drawn to scale: how they are written, typed and used for new items. */
import type { PlanScale } from "../model/types";
import { toPoints, type LengthUnit } from "./units";

/** What a scale starts at: a quarter inch to the foot, or half an inch to the meter. */
export const PLAN_SCALES: Record<PlanScale["unit"], PlanScale> = { ft: { unit: "ft", pt: 18 }, m: { unit: "m", pt: 36 } };

const FEET_PER_METER = 1 / 0.3048;

/** How much bigger the set is drawn than at a quarter inch to the foot, which its usual sizes are for. */
export const sizeFactor = (scale?: PlanScale): number => (scale ? (scale.unit === "ft" ? scale.pt : scale.pt / FEET_PER_METER) / PLAN_SCALES.ft.pt : 1);

/** The slider for how long one foot or meter is on the page, in points. It stops at round lengths of the unit that lengths are shown in. */
export function scaleSlider(unit: PlanScale["unit"], shownIn: LengthUnit): { min: number; max: number; step: number } {
  const step = shownIn === "in" ? toPoints(1 / 32, "in") : toPoints(1, shownIn);
  const [least, most] = unit === "ft" ? [4.5, 72] : [9, 180];
  return { min: Math.ceil(least / step) * step, max: Math.floor(most / step) * step, step };
}

/** A length on the plan as people write it: 10' 6" or 3.20 m. */
export function formatSize(pt: number, scale: PlanScale): string {
  if (scale.unit === "m") return `${(pt / scale.pt).toFixed(2)} m`;
  const inches = Math.round((pt / scale.pt) * 12);
  const [feet, rest] = [Math.floor(inches / 12), inches % 12];
  return feet === 0 ? `${rest}"` : rest === 0 ? `${feet}'` : `${feet}' ${rest}"`;
}

/** How large a room is: 24 × 23 ft, or 10' 6" × 9' when it isn't in whole feet. */
export function formatRoom([w, h]: [number, number], scale: PlanScale): string {
  if (scale.unit === "m") return `${(w / scale.pt).toFixed(2)} × ${(h / scale.pt).toFixed(2)} m`;
  const feet = [w, h].map((pt) => Math.round((pt / scale.pt) * 12) / 12);
  return feet.every(Number.isInteger) ? `${feet.join(" × ")} ft` : [w, h].map((pt) => formatSize(pt, scale)).join(" × ");
}

const NUMBER = String.raw`(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)`;
const FEET = new RegExp(String.raw`^${NUMBER}\s*(?:'|ft|feet|foot)\s*(?:${NUMBER}\s*(?:"|''|in|inch|inches)?)?$`);
const INCHES = new RegExp(String.raw`^${NUMBER}\s*(?:"|''|in|inch|inches)$`);
const METRIC = new RegExp(String.raw`^${NUMBER}\s*(mm|cm|m)$`);
const PLAIN = new RegExp(String.raw`^(\d+(?:[.,]\d+)?)(?:\s+(\d+(?:[.,]\d+)?))?$`);

/** "6", "6.5", "6,5", "1/2" or "6 1/2". */
function amount(text: string): number {
  return text
    .replace(",", ".")
    .split(/\s+/)
    .reduce((sum, part) => {
      const [top, bottom] = part.split("/");
      return sum + (bottom === undefined ? Number(top) : Number(top) / Number(bottom));
    }, 0);
}

/** A typed length in points of page, or null when it can't be read. A bare number is in the plan's unit, and "10 6" is feet and inches. */
export function parseSize(typed: string, scale: PlanScale): number | null {
  const text = typed.trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″“]/g, '"');
  let feet: number | null = null;
  let match: RegExpMatchArray | null;
  if ((match = text.match(FEET))) feet = amount(match[1]!) + (match[2] ? amount(match[2]) / 12 : 0);
  else if ((match = text.match(INCHES))) feet = amount(match[1]!) / 12;
  else if ((match = text.match(METRIC))) feet = (amount(match[1]!) / { mm: 1000, cm: 100, m: 1 }[match[2] as "mm"]) * FEET_PER_METER;
  else if ((match = text.match(PLAIN)) && (scale.unit === "ft" || !match[2])) feet = scale.unit === "ft" ? amount(match[1]!) + (match[2] ? amount(match[2]) / 12 : 0) : amount(match[1]!) * FEET_PER_METER;
  if (feet === null || !Number.isFinite(feet) || feet <= 0) return null;
  return scale.unit === "ft" ? feet * scale.pt : (feet / FEET_PER_METER) * scale.pt;
}
