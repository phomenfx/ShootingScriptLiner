/* The shapes and images of a page, drawn. The page layer puts lines, captions and notes between them. */
import { useAssetStore } from "../../../lib/assetStore";
import { cameraCaption } from "../../../model/cameraCaption";
import { allFrames, pictureOf } from "../../../model/frames";
import { roomOf, setupsInRoom } from "../../../model/rooms";
import { findSetup } from "../../../model/setups";
import { frameIdOf } from "../../../model/sheets";
import { levelOf, stackOrder } from "../../../model/stacking";
import type { ShapeMark } from "../../../model/types";
import { useSessionStore } from "../../../stores/sessionStore";
import { ShapeGraphic } from "../ShapeGraphic";
import { FrameMarks, PictureGraphic } from "../SheetMarks";
import { isHighlight, type ShapePage } from "./useShapePage";

/** The images, then shapes, of one level. */
export function ShapeLevel({ page: { project, shapes, images, imageBox, extras, k }, level }: { page: ShapePage; level: number }) {
  const urls = useAssetStore((s) => s.urls);
  return (
    <g className="shape-layer">
      {images.filter((img) => levelOf(img) === level).map((img) => {
        const box = imageBox(img);
        const at = { x: box.x * k, y: box.y * k, width: box.widthPt * k, height: box.heightPt * k };
        const url = urls[img.assetId];
        // Without the picture file, its place stays visible.
        return url ? <image key={img.id} href={url} {...at} preserveAspectRatio="none" /> : <rect key={img.id} {...at} fill="#9e9e9e" fillOpacity={0.25} stroke="#9e9e9e" strokeDasharray="4 3" />;
      })}
      {(stackOrder(shapes.filter((shape) => !isHighlight(shape) && levelOf(shape) === level)) as ShapeMark[]).map((shape) => (
        <ShapeGraphic key={shape.id} project={project} shape={shape} k={k} {...extras(shape)} />
      ))}
    </g>
  );
}

/** The page's own picture, under everything, and cut off at the edges of the page. Clicks go through it. */
export function PictureLayer({ page: { project, width, widthPt, heightPt, k } }: { page: ShapePage }) {
  const picture = pictureOf(project.marks);
  return picture ? (
    <svg className="picture-layer" width={width} height={width * (heightPt / widthPt)} aria-hidden="true">
      <PictureGraphic project={project} image={picture} k={k} />
    </svg>
  ) : null;
}

/**
 * Highlights get their own layer just above the page image. The whole layer
 * multiplies with the page, so the script text stays dark under the color.
 */
export function HighlightLayer({ page: { project, shapes, width, widthPt, heightPt, k }, preview }: { page: ShapePage; preview: ShapeMark | null }) {
  const highlights = [...(stackOrder(shapes.filter(isHighlight)) as ShapeMark[]), ...(preview && isHighlight(preview) ? [preview] : [])];
  return highlights.length > 0 ? (
    <svg className="highlight-layer" width={width} height={width * (heightPt / widthPt)} aria-hidden="true">
      {highlights.map((shape) => (
        <ShapeGraphic key={shape.id} project={project} shape={shape} k={k} />
      ))}
    </svg>
  ) : null;
}

/** Faintly, under what is drawn: the frame before, to trace, or what the other setups in the room have of their own. */
export function GhostLayer({ page: { project, found, ref, onFrame, k } }: { page: ShapePage }) {
  const traced = useSessionStore((s) => onFrame && s.traceFrame);
  const showOthers = useSessionStore((s) => s.showOthers);
  const frames = traced ? allFrames(project) : [];
  const before = frames[frames.findIndex((frame) => frame.id === frameIdOf(ref)) - 1];
  if (before)
    return (
      <g opacity={0.25} pointerEvents="none" transform={`scale(${k})`}>
        <FrameMarks project={project} frame={before} />
      </g>
    );
  const room = showOthers && found && roomOf(project, found.setup);
  if (!room) return null;
  return (
    <g className="plan-others" opacity={0.3} pointerEvents="none">
      {setupsInRoom(project, room.id)
        .filter((setup) => setup !== found.setup)
        .map((setup) => findSetup(project, setup.id)!)
        .flatMap((other) =>
          (stackOrder((other.setup.plan?.marks ?? []).filter((mark) => mark.kind === "shape" && !mark.from && !isHighlight(mark))) as ShapeMark[]).map((shape) => (
            <ShapeGraphic key={`${other.setup.id}/${shape.id}`} project={project} shape={shape} k={k} caption={shape.shape === "camera" ? cameraCaption(project, other, shape) : undefined} />
          ))
        )}
    </g>
  );
}
