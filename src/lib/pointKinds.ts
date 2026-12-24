import type { PathPointKind } from "../model/types";

/** The kinds of path point, as offered in Properties and the right-click menu. */
export const POINT_KINDS: { value: PathPointKind; label: string; title: string }[] = [
  { value: "corner", label: "Corner", title: "A sharp corner, no handles" },
  { value: "smooth", label: "Smooth", title: "A curve whose two handles stay in line" },
  { value: "free", label: "Free", title: "Each handle moves by itself, for a sharp turn between curves" },
  { value: "auto", label: "Auto", title: "Curves by itself as you move the points around it" },
];
