/*
 * A page's drawing with nothing to click, one unit per point: frames in the
 * storyboard, on the full screen, and the one being traced.
 */
import { Fragment, memo, useMemo } from "react";
import { annotationsForPage, isTextShown, textAnnotationsForPage } from "../../lib/annotationUtils";
import { useAssetStore } from "../../lib/assetStore";
import { imageHeightPt } from "../../lib/markBounds";
import { toLegacyProject } from "../../legacy/legacyView";
import { frameSheet, sheetView } from "../../model/sheets";
import { levelOf, levelsIn, stackOrder } from "../../model/stacking";
import type { Frame, ImageMark, Project, ShapeMark } from "../../model/types";
import { LineGraphic } from "./LineGraphic";
import { placeLine, placeNote, useFontsLoaded, type Placing } from "./placeMarks";
import { ScriptTextBlock } from "./ScriptTextBlock";
import { ShapeGraphic } from "./ShapeGraphic";

const isHighlight = (shape: ShapeMark) => shape.shape === "highlight";

/** A picture, or its place while the file is missing. */
export function PictureGraphic({ project, image, k }: { project: Project; image: ImageMark; k: number }) {
  const url = useAssetStore((s) => s.urls[image.assetId]);
  const box = { x: image.x * k, y: image.y * k, width: image.widthPt * k, height: imageHeightPt(project, image) * k };
  return url ? (
    <image href={url} {...box} preserveAspectRatio="none" />
  ) : (
    <rect {...box} fill="#9e9e9e" fillOpacity={0.25} stroke="#9e9e9e" strokeDasharray="4 3" />
  );
}

/** Everything on the page `view` is of. */
function SheetMarks({ view }: { view: Project }) {
  const legacy = useMemo(() => toLegacyProject(view), [view]);
  const fonts = useFontsLoaded();
  const page = view.script?.pages[0];
  if (!page) return null;
  const placing: Placing = { project: legacy, settings: view.settings, width: page.widthPt, height: page.heightPt, labelScale: 1, fonts };
  const byId = new Map(view.marks.map((mark) => [mark.id, mark]));
  const images = view.marks.filter((mark): mark is ImageMark => mark.kind === "image");
  const shapes = view.marks.filter((mark): mark is ShapeMark => mark.kind === "shape");
  const lines = annotationsForPage(legacy, 1).map((line) => ({ line, mark: byId.get(line.id), ...placeLine(line, byId.get(line.id), placing) }));
  const notes = textAnnotationsForPage(legacy, 1)
    .filter((text) => isTextShown(legacy, text))
    .map((text) => ({ mark: byId.get(text.id), ...placeNote(text, byId.get(text.id), placing) }));
  const drawn = view.marks.filter((mark) => !(mark.kind === "image" && mark.picture) && !(mark.kind === "shape" && isHighlight(mark)));
  return (
    <>
      {images.filter((image) => image.picture).map((image) => (
        <PictureGraphic key={image.id} project={view} image={image} k={1} />
      ))}
      <g style={{ mixBlendMode: "multiply" }}>
        {shapes.filter(isHighlight).map((shape) => (
          <ShapeGraphic key={shape.id} project={view} shape={shape} k={1} />
        ))}
      </g>
      {levelsIn(drawn).map((level) => (
        <Fragment key={level}>
          {images.filter((image) => !image.picture && levelOf(image) === level).map((image) => (
            <PictureGraphic key={image.id} project={view} image={image} k={1} />
          ))}
          {(stackOrder(shapes.filter((shape) => !isHighlight(shape) && levelOf(shape) === level)) as ShapeMark[]).map((shape) => (
            <ShapeGraphic key={shape.id} project={view} shape={shape} k={1} />
          ))}
          {lines.filter(({ mark }) => levelOf(mark) === level).map(({ line, mark, style, labels }) => (
            <Fragment key={line.id}>
              <LineGraphic line={line} mark={mark?.kind === "line" ? mark : undefined} style={style} width={page.widthPt} height={page.heightPt} scale={1} selected={false} segment={null} />
              {labels.map((label) => (
                <ScriptTextBlock key={label.which} frame={label.frame} runs={label.runs} fill={label.fill} fontFamily={label.fontFamily} bold={label.bold} italic={label.italic} selected={false} align={label.align} anchor={label.anchor} halo={label.halo} />
              ))}
            </Fragment>
          ))}
          {notes.filter(({ mark }) => levelOf(mark) === level).map((note) => (
            <ScriptTextBlock key={note.text.id} frame={note.frame} runs={note.runs} fill={note.fill} fontFamily={note.fontFamily} bold={note.bold} italic={note.italic} selected={false} halo={note.halo} />
          ))}
        </Fragment>
      ))}
    </>
  );
}

type Props = { project: Project; frame: Frame };

/** Only what is drawn on a frame, its pictures and the settings change how it looks. */
const looksSame = (a: Props, b: Props) => a.frame.marks === b.frame.marks && a.frame.id === b.frame.id && a.project.settings === b.project.settings && a.project.assets === b.project.assets;

export const FrameMarks = memo(function FrameMarks({ project, frame }: Props) {
  return <SheetMarks view={sheetView(project, frameSheet(frame.id))} />;
}, looksSame);
