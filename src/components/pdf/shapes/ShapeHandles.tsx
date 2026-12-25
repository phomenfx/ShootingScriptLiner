/* Drawn around what is selected: outlines, and the handles that size, turn and shape it. */
import type { ReactNode } from "react";
import { endsOf, goodSide, planHandles, positionsOf, turnSpot } from "../../../lib/planItems";
import { handlesAt, pointKind } from "../../../lib/pathPoints";
import { markBounds } from "../../../lib/markBounds";
import { pagePath, shapeCenter, shapeHandles } from "../../../lib/shapeGeometry";
import { roomOf, setupsInRoom, whereIs } from "../../../model/rooms";
import type { ShapeMark } from "../../../model/types";
import { useSessionStore } from "../../../stores/sessionStore";
import type { Pt } from "./newShape";
import type { ShapeHits } from "./shapeHits";
import type { PathPoints } from "./usePathPoints";
import { HANDLE_PX, type ShapePage } from "./useShapePage";

const BLUE = "#4a9eff";

/** Items with handles of their own: a camera turns, a wall has two ends. */
export const ownHandles = (shape: ShapeMark) => !!shape.plan && shape.shape !== "furniture";
/** Room for a handle in the middle of a wall, clear of its ends. */
export const hasPush = (wall: ShapeMark, k: number) => wall.widthPt * k >= HANDLE_PX * 8;

/** Corners of a shape's box, without the handles between them. */
export const cornerHandles = (shape: ShapeMark) => shapeHandles(shape, 0).flatMap(({ handle, at }) => (handle.kind === "resize" && handle.sx !== 0 && handle.sy !== 0 ? [{ handle, at }] : []));

/** An SVG `points` list around a shape's box, some way out from it. */
export function outlinePoints(shape: ShapeMark, k: number, by = 0): string {
  const c = shapeCenter(shape);
  const turn = (p: Pt) => Math.atan2(p.y - c.y, p.x - c.x);
  return cornerHandles({ ...shape, x: shape.x - by, y: shape.y - by, widthPt: shape.widthPt + by * 2, heightPt: shape.heightPt + by * 2 })
    .map((corner) => corner.at)
    .sort((a, b) => turn(a) - turn(b))
    .map((p) => `${p.x * k},${p.y * k}`)
    .join(" ");
}

const Outline = ({ shape, k, by, thick = 1 }: { shape: ShapeMark; k: number; by?: number; thick?: number }) => (
  <polygon points={outlinePoints(shape, k, by)} fill="none" stroke={BLUE} strokeWidth={thick} strokeDasharray="4 3" />
);
const Dot = ({ at, k, filled }: { at: Pt; k: number; filled?: boolean }) => (
  <circle cx={at.x * k} cy={at.y * k} r={HANDLE_PX} fill={filled ? BLUE : "#ffffff"} stroke={filled ? "#ffffff" : BLUE} strokeWidth={1.5} />
);
const Square = ({ at, k }: { at: Pt; k: number }) => (
  <rect x={at.x * k - HANDLE_PX} y={at.y * k - HANDLE_PX} width={HANDLE_PX * 2} height={HANDLE_PX * 2} fill="#ffffff" stroke={BLUE} strokeWidth={1.5} />
);

/** A point's curve handles: a line out to a dot on each side. */
export function CurveHandles({ at, handles, k }: { at: Pt; handles: { in?: Pt; out?: Pt }; k: number }) {
  return (
    <>
      {[handles.in, handles.out].map(
        (h, i) =>
          h && (
            <g key={i}>
              <line x1={at.x * k} y1={at.y * k} x2={h.x * k} y2={h.y * k} stroke="#ff9f1c" strokeWidth={1.25} />
              <circle cx={h.x * k} cy={h.y * k} r={HANDLE_PX - 1} fill="#ffffff" stroke="#ff9f1c" strokeWidth={1.5} />
            </g>
          )
      )}
    </>
  );
}

/** A path's points: square when sharp, round when curved; the picked one is filled in. */
function PointHandles({ shape, active, k }: { shape: ShapeMark; active: number | null; k: number }) {
  const line = pagePath(shape);
  return (
    <>
      {active !== null && <CurveHandles at={line.points[active]!} handles={handlesAt(line, active)} k={k} />}
      {line.points.map((c, i) => {
        const look = { fill: i === active ? "#ff9f1c" : BLUE, stroke: "#ffffff", strokeWidth: 1.5 };
        const r = HANDLE_PX - 0.5;
        return pointKind(c, line.smooth) === "corner" ? (
          <rect key={i} x={c.x * k - r} y={c.y * k - r} width={r * 2} height={r * 2} {...look} />
        ) : (
          <circle key={i} cx={c.x * k} cy={c.y * k} r={r} {...look} />
        );
      })}
    </>
  );
}

/** A link beside a picked item that other setups have too. */
function SharedBadge({ page: { project, found, isTied, k }, shape }: { page: ShapePage; shape: ShapeMark }) {
  const room = found && roomOf(project, found.setup);
  if (!room || setupsInRoom(project, room.id).length < 2 || whereIs(project, found.setup, shape.id) !== "room" || isTied(shape)) return null;
  const box = markBounds(project, shape);
  return (
    <g transform={`translate(${box.right * k + 12} ${box.top * k - 12})`}>
      <title>Shared with the room</title>
      <circle r={9} fill={BLUE} />
      <g transform="translate(-6 -6) scale(0.5)" fill="none" stroke="#ffffff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </g>
    </g>
  );
}

/** On a wall: where the next corner goes, and two arrows across it to drag it in or out. */
function WallHandles({ wall, k, still }: { wall: ShapeMark; k: number; still: boolean }) {
  const spot = useSessionStore((s) => s.wallSpot);
  const [a, b] = endsOf(wall);
  const c = shapeCenter(wall);
  return (
    <>
      {spot?.id === wall.id && still && (
        <rect className="wall-spot" transform={`translate(${(a.x + (b.x - a.x) * spot.share) * k} ${(a.y + (b.y - a.y) * spot.share) * k}) rotate(${wall.rotation + 45})`} x={-4.5} y={-4.5} width={9} height={9} />
      )}
      {hasPush(wall, k) && (
        <g className="wall-push" transform={`translate(${c.x * k} ${c.y * k}) rotate(${wall.rotation})`}>
          <circle r={HANDLE_PX + 5} />
          <path d={`M0 ${-HANDLE_PX - 2}l3.5 4h-7zM0 ${HANDLE_PX + 2}l3.5 -4h-7z`} />
        </g>
      )}
    </>
  );
}

/** Around the name or caption of the picked item, with a line to the item once it was moved. */
function CaptionOutline({ shape, hits, k }: { shape: ShapeMark; hits: ShapeHits; k: number }) {
  const box = shape.plan && !shape.locked ? hits.captionBox(shape) : null;
  const moved = shape.plan?.caption?.offset;
  if (!box || (shape.shape === "furniture" && !moved)) return null;
  const c = shapeCenter(shape);
  const near = { x: Math.max(box.x, Math.min(box.x + box.w, c.x)), y: Math.max(box.y, Math.min(box.y + box.h, c.y)) };
  return (
    <g className="shape-handles" pointerEvents="none" fill="none" stroke={BLUE} strokeWidth={1}>
      {moved && <line x1={c.x * k} y1={c.y * k} x2={near.x * k} y2={near.y * k} strokeDasharray="3 3" />}
      <rect x={box.x * k - 3} y={box.y * k - 1} width={box.w * k + 6} height={box.h * k + 2} strokeDasharray="2 3" />
    </g>
  );
}

const Handles = ({ children }: { children: ReactNode }) => (
  <g className="shape-handles" pointerEvents="none">
    {children}
  </g>
);

/** Handles of a floor plan item. */
function PlanHandles({ page, shape, edgeAt, still }: { page: ShapePage; shape: ShapeMark; edgeAt: (shape: ShapeMark) => Pt; still: boolean }) {
  const { k, turnGap, isTied, widthPt, heightPt } = page;
  return (
    <Handles>
      {shape.shape === "axis" && <polygon points={goodSide(shape, { widthPt, heightPt }).map((p) => `${p.x * k},${p.y * k}`).join(" ")} fill="#43a047" fillOpacity={0.1} />}
      <Outline shape={shape} k={k} />
      {!isTied(shape) && !shape.locked && planHandles(shape, turnGap).map(({ handle, at }, i) => <Dot key={i} at={handle.kind === "radius" ? edgeAt(shape) : at} k={k} filled={handle.kind === "turn"} />)}
      {shape.shape === "wall" && !shape.locked && <WallHandles wall={shape} k={k} still={still} />}
      <SharedBadge page={page} shape={shape} />
    </Handles>
  );
}

/** Handles of any other shape: its box, the turning handle above it, and the points of a path. */
function BoxHandles({ page, shape, points }: { page: ShapePage; shape: ShapeMark; points: PathPoints }) {
  const { k, turnGap } = page;
  const handles = shapeHandles(shape, turnGap);
  const rotate = handles.find((h) => h.handle.kind === "rotate")!.at;
  const top = handles.find((h) => h.handle.kind === "resize" && h.handle.sx === 0 && h.handle.sy === -1)!.at;
  return (
    <Handles>
      <Outline shape={shape} k={k} />
      <line x1={top.x * k} y1={top.y * k} x2={rotate.x * k} y2={rotate.y * k} stroke={BLUE} strokeWidth={1} />
      {handles.map((h, i) => (h.handle.kind === "rotate" ? <Dot key={i} at={h.at} k={k} /> : <Square key={i} at={h.at} k={k} />))}
      {points.editable && <PointHandles shape={points.editable} active={points.activeIndex} k={k} />}
      <SharedBadge page={page} shape={shape} />
    </Handles>
  );
}

/** The picked further position of an item: its outline, and what turns it. */
function StopHandles({ page: { k, turnGap }, shape, index }: { page: ShapePage; shape: ShapeMark; index: number }) {
  const at = positionsOf(shape)[index + 1]!;
  const spot = turnSpot(at, turnGap);
  return (
    <Handles>
      <Outline shape={at} k={k} by={3 / k} />
      {spot && <Dot at={spot} k={k} filled />}
    </Handles>
  );
}

export function SelectionHandles({
  page,
  selectedIds,
  hits,
  points,
  edgeAt,
  still,
}: {
  page: ShapePage;
  /** Every selected mark; with several, each selected shape gets a dashed box. */
  selectedIds: string[];
  hits: ShapeHits;
  points: PathPoints;
  /** Where along the edge of a light's circle its handle is. */
  edgeAt: (shape: ShapeMark) => Pt;
  /** No wall is being dragged. */
  still: boolean;
}) {
  const { k, shapes, images, imageBox, selected, selectedImage } = page;
  const several = selectedIds.length > 1 ? [...shapes, ...images.map(imageBox)].filter((shape) => selectedIds.includes(shape.id)) : [];
  if (several.length > 0)
    return (
      <g className="shape-multi" pointerEvents="none">
        {several.map((shape) => (
          <Outline key={shape.id} shape={shape} k={k} thick={1.25} />
        ))}
      </g>
    );
  if (selected && points.stopIndex !== null) return <StopHandles page={page} shape={selected} index={points.stopIndex} />;
  if (selected)
    return (
      <>
        <CaptionOutline shape={selected} hits={hits} k={k} />
        {ownHandles(selected) ? <PlanHandles page={page} shape={selected} edgeAt={edgeAt} still={still} /> : <BoxHandles page={page} shape={selected} points={points} />}
      </>
    );
  if (!selectedImage) return null;
  // Images are sized from their corners only, keeping their proportions.
  const box = imageBox(selectedImage);
  return (
    <Handles>
      <Outline shape={box} k={k} />
      {cornerHandles(box).map((h, i) => (
        <Square key={i} at={h.at} k={k} />
      ))}
    </Handles>
  );
}
