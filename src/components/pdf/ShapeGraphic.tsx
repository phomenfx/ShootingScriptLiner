import { memo } from "react";
import { isMoveBox, moveArrows } from "../../lib/ink";
import { planParts, type WallEdges } from "../../lib/planDrawing";
import { renderLineCap } from "../../lib/lineCaps";
import {
  outlineStrands,
  shapeColor,
  shapeFill,
  shapeHalo,
  shapeHasStroke,
  shapeOutline,
  stampFill,
  stampScalePercent,
  stampTip,
} from "../../lib/shapeGeometry";
import type { Project, ShapeMark } from "../../model/types";
import type { LineCap } from "../../types/annotations";

type Props = {
  project: Project;
  shape: ShapeMark;
  k: number;
  /** Cameras on a floor plan: what goes under them, and whether they cross a 180° line. */
  caption?: string;
  over?: boolean;
  /** Walls with a look of their own: their outline, cut to fit the walls they meet. */
  edges?: WallEdges;
};

/** SVG for one shape, in page pixels at `k` pixels per point. Drawn again only when something about it changed. */
export const ShapeGraphic = memo(function ShapeGraphic({ project, shape, k, caption, over, edges }: Props) {
  const color = shapeColor(project, shape);
  if (shape.plan) {
    return (
      <g data-plan-item={shape.shape}>
        {over && <title>Over the 180° line</title>}
        {planParts(shape, color, { caption, over, edges }).map((part, i) => {
          if ("text" in part)
            return (
              <text key={i} x={part.at.x * k} y={part.at.y * k} fontSize={part.sizePt * k} fontWeight={part.bold ? 700 : 400} fontStyle={part.italic ? "italic" : undefined} textDecoration={part.underline ? "underline" : undefined} fill={part.color} stroke={part.halo?.color} strokeWidth={part.halo && part.halo.widthPt * 2 * k} strokeLinejoin="round" paintOrder="stroke" textAnchor="middle" dominantBaseline="central" fontFamily={part.font ?? "Arial, Helvetica, sans-serif"}>
                {part.text}
              </text>
            );
          const look = {
            points: part.points.map((p) => `${p.x * k},${p.y * k}`).join(" "),
            fill: part.fill ?? "none",
            fillOpacity: part.opacity,
            stroke: part.stroke ?? "none",
            strokeWidth: (part.widthPt ?? 0) * k,
            strokeDasharray: part.dash?.map((d) => d * k).join(" "),
            strokeLinejoin: "round" as const,
          };
          return part.closed ? <polygon key={i} {...look} /> : <polyline key={i} {...look} />;
        })}
      </g>
    );
  }
  if (shape.shape === "stamp") {
    const ending = { cap: (shape.stamp ?? "arrow") as LineCap, scalePercent: stampScalePercent(shape), filled: !!shape.fill };
    const widthPt = shape.stroke?.widthPt ?? 2;
    const angle = (shape.rotation * Math.PI) / 180;
    const fill = stampFill(project, shape);
    const cap = renderLineCap(ending, color, widthPt * k, angle, false, k, fill);
    const halo = shapeHalo(shape);
    // The ending drawn again underneath, in the outline color and thicker.
    const under = halo ? renderLineCap(ending, halo.color, (widthPt + (halo.widthPt * 2.5)) * k, angle, false, k, { color: halo.color, opacity: fill.opacity < 1 ? 0 : 1 }) : null;
    const tip = stampTip(shape);
    return cap ? (
      <g transform={`translate(${tip.x * k}, ${tip.y * k})`}>
        {under?.elements}
        {cap.elements}
      </g>
    ) : null;
  }
  const outline = shapeOutline(shape);
  if (!outline) return null;
  const fill = shapeFill(project, shape);
  const points = outline.points.map((p) => `${p.x * k},${p.y * k}`).join(" ");
  const stroke = shapeHasStroke(shape) ? shape.stroke! : null;
  const halo = shapeHalo(shape);
  const strands = stroke ? outlineStrands(outline, stroke) : [];
  const drawStrands = (ink: string, extraPt: number, key: string) =>
    strands.map((strand, index) => (
      <polyline
        key={`${key}-${index}`}
        points={strand.points.map((p) => `${p.x * k},${p.y * k}`).join(" ")}
        fill="none"
        stroke={ink}
        strokeWidth={(strand.widthPt + extraPt) * k}
        strokeDasharray={strand.dash?.map((part) => part * k).join(" ")}
        strokeOpacity={strand.opacity}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    ));
  return (
    <g>
      {/* A fill with no stroke still gets its outline around the edge. */}
      {halo && !stroke && fill && outline.closed && (
        <polygon points={points} fill="none" stroke={halo.color} strokeWidth={halo.widthPt * 2 * k} strokeLinejoin="round" />
      )}
      {fill && outline.closed && <polygon points={points} fill={fill.color} fillOpacity={fill.opacity} stroke="none" />}
      {halo && drawStrands(halo.color, halo.widthPt * 2, "halo")}
      {drawStrands(color, 0, "stroke")}
      {isMoveBox(shape) &&
        project.script?.pages[shape.page - 1] &&
        moveArrows(shape, project.script.pages[shape.page - 1]!).map(({ from, to, head }, i) => (
          <g key={`move-${i}`}>
            <line x1={from.x * k} y1={from.y * k} x2={to.x * k} y2={to.y * k} stroke={color} strokeWidth={(stroke?.widthPt ?? 2) * k} strokeLinecap="round" />
            <polygon points={head.map((p) => `${p.x * k},${p.y * k}`).join(" ")} fill={color} />
          </g>
        ))}
    </g>
  );
},
(a, b) => a.shape === b.shape && a.k === b.k && a.caption === b.caption && a.over === b.over && JSON.stringify(a.edges) === JSON.stringify(b.edges) && a.project.scenes === b.project.scenes && a.project.settings === b.project.settings && (!isMoveBox(a.shape) || a.project.script === b.project.script));
