import { memo } from "react";
import { legacyEnding } from "../../legacy/legacyView";
import { normalizedToPx } from "../../lib/coords";
import { endingGeometry, shaftEnds } from "../../lib/geometry";
import { lineAngleRad, renderLineCap } from "../../lib/lineCaps";
import { polylineStrands, segmentStrands, smoothSpan, trimPolyline } from "../../lib/strokeGeometry";
import { segmentLook } from "../../model/segments";
import type { LineMark } from "../../model/types";
import type { LineAnnotation, LineStyle } from "../../types/annotations";

type Props = {
  line: LineAnnotation;
  /** The saved line behind it: segment looks, middle endings, outline. */
  mark: LineMark | undefined;
  style: LineStyle;
  width: number;
  height: number;
  /** Page pixels per point. */
  scale: number;
  selected: boolean;
  /** The segment picked on this line, if any. */
  segment: number | null;
};

/** One script line with its endings. Drawn again only when something about it changed. */
export const LineGraphic = memo(function LineGraphic({ line, mark, style, width, height, scale, selected, segment }: Props) {
  const pts = line.points.map((point) => normalizedToPx(point, width, height));
  const last = pts.length - 1;
  if (last < 1) return null;
  const strokePx = style.widthPt * scale;
  const startInset = (endingGeometry(style.start, style.widthPt)?.shaftInsetPt ?? 0) * scale;
  const endInset = (endingGeometry(style.end, style.widthPt)?.shaftInsetPt ?? 0) * scale;
  const startAng = lineAngleRad(pts[0]!.x, pts[0]!.y, pts[1]!.x, pts[1]!.y);
  const endAng = lineAngleRad(pts[last - 1]!.x, pts[last - 1]!.y, pts[last]!.x, pts[last]!.y);
  const smooth = !!mark?.smooth && last > 1;
  // Outline: a halo under the whole line (every segment, strand and ending), drawn before the line itself.
  const halo = mark?.outline && mark.outline.widthPt > 0 ? mark.outline : null;
  const haloStrokePx = halo ? strokePx + halo.widthPt * 2.5 * scale : 0;
  const capsFor = (color: string, width: number) => {
    const startCap = renderLineCap(style.start, color, width, startAng, true, scale);
    const endCap = renderLineCap(style.end, color, width, endAng, false, scale);
    // Mid markers sit on each split point, pointing along the segment that arrives there
    // (on a smooth line, along the curve).
    const midEnding = mark?.mid ? legacyEnding(mark.mid) : null;
    return (
      <>
        {startCap && <g transform={`translate(${pts[0]!.x}, ${pts[0]!.y})`}>{startCap.elements}</g>}
        {endCap && <g transform={`translate(${pts[last]!.x}, ${pts[last]!.y})`}>{endCap.elements}</g>}
        {midEnding &&
          pts.slice(1, -1).map((point, index) => {
            const before = pts[index]!;
            const after = smooth ? pts[index + 2]! : point;
            const cap = renderLineCap(midEnding, color, width, lineAngleRad(before.x, before.y, after.x, after.y), false, scale);
            return cap && <g key={`mid-${index}`} transform={`translate(${point.x}, ${point.y})`}>{cap.elements}</g>;
          })}
      </>
    );
  };
  const ptsPt = pts.map((p) => ({ x: p.x / scale, y: p.y / scale }));
  const segments = pts.slice(0, -1).map((start, index) => {
    const end = pts[index + 1]!;
    const look = mark
      ? segmentLook(mark, index)
      : { pattern: style.stroke === "solid" ? "straight" : style.stroke, widthPt: style.widthPt };
    const [shaftStart, shaftEnd] = shaftEnds(start, end, index === 0 ? startInset : 0, index === last - 1 ? endInset : 0);
    // A smooth line curves through its points; each segment keeps its own pattern along its part of the curve.
    const curve = smooth
      ? trimPolyline(smoothSpan(ptsPt, index, false), index === 0 ? startInset / scale : 0, index === last - 1 ? endInset / scale : 0)
      : null;
    const strands = curve
      ? polylineStrands(curve, look.pattern, look.widthPt, look)
      : segmentStrands(
          { x: shaftStart.x / scale, y: shaftStart.y / scale },
          { x: shaftEnd.x / scale, y: shaftEnd.y / scale },
          look.pattern,
          look.widthPt,
          look
        );
    return { index, look, shaftStart, shaftEnd, strands, curve };
  });
  const strandLines = (color: string, extraPt: number, key: string) =>
    segments.flatMap(({ index, strands }) =>
      strands.map((strand, strandIndex) => (
        <polyline
          key={`${key}-${index}-${strandIndex}`}
          points={strand.points.map((point) => `${point.x * scale},${point.y * scale}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth={(strand.widthPt + extraPt) * scale}
          strokeDasharray={strand.dash?.map((part) => part * scale).join(" ")}
          strokeOpacity={strand.opacity}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))
    );

  return (
    <g className={selected ? "line-selected" : undefined}>
      {segments.map(({ index, look, shaftStart, shaftEnd, curve }) =>
        last > 1 && segment === index && curve ? (
          <polyline
            key={`sel-${index}`}
            points={curve.map((p) => `${p.x * scale},${p.y * scale}`).join(" ")}
            fill="none"
            stroke="#4a9eff"
            strokeWidth={look.widthPt * scale + 6}
            strokeOpacity={0.45}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : last > 1 && segment === index ? (
          <line
            key={`sel-${index}`}
            x1={shaftStart.x}
            y1={shaftStart.y}
            x2={shaftEnd.x}
            y2={shaftEnd.y}
            stroke="#4a9eff"
            strokeWidth={look.widthPt * scale + 6}
            strokeOpacity={0.45}
            strokeLinecap="round"
          />
        ) : null
      )}
      {halo && (
        <g className="line-halo">
          {strandLines(halo.color, halo.widthPt * 2, "halo")}
          {capsFor(halo.color, haloStrokePx)}
        </g>
      )}
      {strandLines(style.color, 0, "stroke")}
      {capsFor(style.color, strokePx)}
    </g>
  );
});
