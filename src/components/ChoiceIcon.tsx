/* The icon of a status or priority, the same in every list and table. */
import { createElement } from "react";
import { ArrowDown, Ban, Check, Circle, CircleDot, Equal, Flag, Hourglass, Pause, RotateCcw, Star, X, type LucideIcon } from "lucide-react";

const ICONS: Record<"status" | "priority", Record<string, LucideIcon>> = {
  status: { planned: Circle, shot: Check, pickup: RotateCcw, cut: Ban },
  priority: { normal: Equal, nice: Star, must: Star, low: ArrowDown },
};

/** Statuses and priorities a project adds have no icon of their own, so what they are called picks one. */
function iconFor(field: "status" | "priority", name: string): LucideIcon {
  if (/hold|wait|pause/i.test(name)) return Pause;
  if (/time|later/i.test(name)) return Hourglass;
  if (/drop|omit|skip/i.test(name)) return X;
  return field === "status" ? CircleDot : Flag;
}

type ChoiceIconProps = { field: "status" | "priority"; value: string; /** What it is called. */ label: string; size?: number; strokeWidth?: number };

export function ChoiceIcon({ field, value, label, size = 14, strokeWidth = 1.75 }: ChoiceIconProps) {
  return createElement(ICONS[field][value] ?? iconFor(field, label), { size, strokeWidth, fill: value === "must" ? "currentColor" : "none" });
}
