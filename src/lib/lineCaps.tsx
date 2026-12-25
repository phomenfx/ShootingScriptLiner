import type { ReactNode } from "react";
import { endingGeometry, type EndingPrimitive } from "./geometry";
import type { LineCap, LineEnding } from "../types/annotations";

const CAP_OPTIONS: { value: LineCap; label: string }[] = [
  { value: "none", label: "None" },
  { value: "square", label: "Square" },
  { value: "circle", label: "Circle" },
  { value: "diamond", label: "Diamond" },
  { value: "arrow", label: "Arrow" },
  { value: "butt", label: "Butt" },
  { value: "arrowReversed", label: "Arrow (reversed)" },
  { value: "slash", label: "Slash" },
  { value: "bracket", label: "Bracket" },
  { value: "doubleArrow", label: "Double arrow" },
  { value: "dot", label: "Dot" },
];

export function lineAngleRad(x1: number, y1: number, x2: number, y2: number): number {
  return Math.atan2(y2 - y1, x2 - x1);
}

export type CapFill = { color: string; opacity: number };

export function renderLineCap(
  ending: LineEnding,
  color: string,
  strokeWidth: number,
  angleRad: number,
  atStart: boolean,
  pxPerPt = 1,
  /** What a filled one is filled with. Missing: its own color. */
  fill: CapFill = { color, opacity: 1 }
): { elements: ReactNode; key: string } | null {
  const widthPt = pxPerPt > 0 ? strokeWidth / pxPerPt : strokeWidth;
  const geo = endingGeometry(ending, widthPt);
  if (!geo) return null;

  const rot = (atStart ? angleRad + Math.PI : angleRad) * (180 / Math.PI);
  const key = `${ending.cap}-${ending.scalePercent}-${ending.filled}`;

  return {
    key,
    elements: (
      <g
        transform={`rotate(${rot}) scale(${pxPerPt})`}
        stroke={color}
        strokeWidth={geo.strokePt}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {renderPrimitive(geo.primitive, fill)}
      </g>
    ),
  };
}

function renderPrimitive(primitive: EndingPrimitive, { color, opacity }: CapFill): ReactNode {
  if (primitive.kind === "circle") {
    return <circle cx={0} cy={0} r={primitive.r} fill={primitive.filled ? color : "none"} fillOpacity={opacity < 1 ? opacity : undefined} />;
  }
  if (primitive.kind === "path") {
    return <path d={primitive.d} fill={primitive.filled ? color : "none"} fillOpacity={opacity < 1 ? opacity : undefined} />;
  }
  return primitive.segments.map(([a, b], index) => (
    <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
  ));
}

export function migrateCapName(raw: string): LineCap {
  switch (raw) {
    case "box":
      return "square";
    case "arrow":
      return "arrow";
    case "openArrow":
    case "closedArrow":
      return "arrow";
    case "openArrowReversed":
    case "closedArrowReversed":
      return "arrowReversed";
    case "slant":
      return "slash";
    default:
      if (CAP_OPTIONS.some((c) => c.value === raw)) return raw as LineCap;
      return "none";
  }
}
