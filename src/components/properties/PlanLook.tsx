/* The look of floor plan items, one or several at once: line, fill, outline and cone, then what is written beside them. */
import { CONE_OPACITY_PCT, hasFill, hasLabel, hasLine, labelColor, labelStyle, lineWidth, planFill, usualLightCaption } from "../../lib/planDrawing";
import { coneOf, radiusOf } from "../../lib/planItems";
import { shapeColor } from "../../lib/shapeGeometry";
import * as edits from "../../model/edits";
import { recolor } from "../../model/recolor";
import type { PlanInfo, PlanStyle, Project, ShapeMark } from "../../model/types";
import { applyDrawing } from "../../stores/drawing";
import { LookRow, Opacity, OutlineRow, Thickness } from "./drawnParts";
import { ColorField, FooterButton, Group, NumberInput } from "./parts";
import { LinkedOrCustom, TextStyleFields } from "./textParts";

type Props = { project: Project; shapes: ShapeMark[] };

/** Changes the items `which` is about. */
function change(shapes: ShapeMark[], which: (shape: ShapeMark) => boolean, recipe: (shape: ShapeMark) => ShapeMark): void {
  const ids = new Set(shapes.filter(which).map((shape) => shape.id));
  applyDrawing((p) => ({ ...p, marks: p.marks.map((mark) => (mark.kind === "shape" && ids.has(mark.id) ? recipe(mark) : mark)) }));
}

/** Changes a part of their look; each keeps the rest of its own. */
const restyle = (shapes: ShapeMark[], which: (shape: ShapeMark) => boolean, look: (shape: ShapeMark) => PlanStyle) => change(shapes, which, (shape) => edits.withLook(shape, look(shape)));

const hasArea = (shape: ShapeMark) => !!coneOf(shape) || radiusOf(shape) !== undefined;

type StyleKey = keyof PlanStyle;
const LOOK: StyleKey[] = ["stroke", "fill", "outline", "coneOpacityPct"];
const TEXT: StyleKey[] = ["textStyle", "textColor"];

/** Takes these parts of the look back to what new items of the kind start with. Shown once something differs. */
function ResetButton({ project, shapes, keys, title }: Props & { keys: StyleKey[]; title: string }) {
  const usual = (shape: ShapeMark): PlanStyle => Object.fromEntries(keys.map((key) => [key, structuredClone(project.settings.markDefaults.plan?.[shape.shape]?.[key])]));
  const now = (shape: ShapeMark): PlanStyle => Object.fromEntries(keys.map((key) => [key, { ...shape.plan, ...shape }[key as "stroke"]]));
  const differs = (shape: ShapeMark) => JSON.stringify(now(shape)) !== JSON.stringify(usual(shape));
  if (!shapes.some(differs)) return null;
  return (
    <button type="button" className="pf-reset" title={title} onClick={() => restyle(shapes, differs, usual)}>
      Reset to default
    </button>
  );
}

function withSwitch(shape: ShapeMark, key: "noFill" | "sides", on: boolean): ShapeMark {
  const { [key]: _before, ...plan }: PlanInfo = shape.plan ?? {};
  return { ...shape, plan: on ? { ...plan, [key]: true } : plan };
}

/** A row for each thing the items have, showing the first one's values. */
export function PlanLook({ project, shapes }: Props) {
  const first = shapes[0]!;
  const [lined, filled, area] = [hasLine, hasFill, hasArea].map((has) => shapes.find(has));
  const fill = filled && planFill(filled, shapeColor(project, filled));
  const gap = shapes.every((shape) => shape.shape === "door");
  const cone = area && coneOf(area) ? "Cone" : "Circle";
  return (
    <>
      <LookRow name={lined ? "Line" : "Color"}>
        <ColorField label="Color" color={shapeColor(project, lined ?? first)} onChange={(color) => applyDrawing((p) => recolor(p, { kind: "mark", ids: shapes.map((shape) => shape.id) }, color))} />
        {lined && <Thickness label="Line thickness" max={12} value={lineWidth(lined)} onChange={(widthPt) => restyle(shapes, hasLine, () => ({ stroke: { pattern: "straight", widthPt } }))} />}
      </LookRow>
      {fill && (
        <LookRow name={gap ? "Gap" : "Fill"} hint={gap ? "Covers the wall where the door is." : undefined}>
          <ColorField label="Fill color" color={fill.color} onChange={(color) => restyle(shapes, hasFill, (s) => ({ fill: { opacityPct: 100, ...s.fill, color } }))} />
          <Opacity label="Fill opacity" value={fill.opacityPct} onChange={(opacityPct) => restyle(shapes, hasFill, (s) => ({ fill: { ...s.fill, opacityPct } }))} />
        </LookRow>
      )}
      <OutlineRow value={shapes.find((shape) => shape.outline)?.outline} onChange={(outline) => restyle(shapes, () => true, () => ({ outline }))} />
      {area && (
        <LookRow name={cone}>
          <div className="pf-checks">
            <label className="pf-check">
              <input type="checkbox" checked={!area.plan?.noFill} onChange={(e) => change(shapes, hasArea, (s) => withSwitch(s, "noFill", !e.target.checked))} />
              Fill
            </label>
            <label className="pf-check" title={cone === "Cone" ? "Lines along both sides, open at the front and back." : undefined}>
              <input type="checkbox" checked={!!area.plan?.sides} onChange={(e) => change(shapes, hasArea, (s) => withSwitch(s, "sides", e.target.checked))} />
              Edge
            </label>
          </div>
          {!area.plan?.noFill && (
            <NumberInput
              label={`${cone} opacity`}
              title={`${cone} opacity`}
              value={area.plan?.coneOpacityPct ?? CONE_OPACITY_PCT}
              min={0}
              max={100}
              step={2}
              unit="%"
              onChange={(coneOpacityPct) => coneOpacityPct !== undefined && restyle(shapes, hasArea, () => ({ coneOpacityPct }))}
            />
          )}
        </LookRow>
      )}
      <ResetButton project={project} shapes={shapes} keys={LOOK} title="Back to the default line, fill and outline. The color stays." />
    </>
  );
}

type Written = NonNullable<PlanInfo["caption"]>;

/** Changes what is written beside an item. A part given as undefined goes back to the usual. */
function withCaption(shape: ShapeMark, patch: { [K in keyof Written]: Written[K] | undefined }): ShapeMark {
  const caption = Object.fromEntries(Object.entries({ ...shape.plan?.caption, ...patch }).filter(([, value]) => value !== undefined));
  const { caption: _before, ...plan } = shape.plan ?? {};
  return { ...shape, plan: Object.keys(caption).length > 0 ? { ...plan, caption } : plan };
}

/** The Text section: the name or caption of the items, in a style of its own. Nothing when none have one. */
export function PlanText({ project, shapes, cameraText = "" }: Props & { cameraText?: string }) {
  const labelled = shapes.filter(hasLabel);
  const first = labelled[0];
  if (!first) return null;
  const captioned = first.shape === "camera" || first.shape === "light";
  const what = shapes.length > 1 ? "text" : captioned ? "caption" : first.shape === "north" ? "N" : "name";
  const { hide, text, offset } = first.plan?.caption ?? {};
  const style = first.plan?.textStyle;
  const edit = (patch: Parameters<typeof withCaption>[1]) => change(labelled, () => true, (shape) => withCaption(shape, patch));
  const write = (patch: NonNullable<PlanInfo["textStyle"]>) =>
    restyle(labelled, () => true, (shape) => ({ textStyle: Object.fromEntries(Object.entries({ ...shape.plan?.textStyle, ...patch }).filter(([, value]) => value !== undefined)) }));
  return (
    <Group name="plan-text" title="Text" note={labelled.length < shapes.length ? `${labelled.length} of ${shapes.length}` : undefined}>
      <label className="pf-check">
        <input type="checkbox" checked={!hide} onChange={(e) => edit({ hide: e.target.checked ? undefined : true })} />
        Show the {what}
      </label>
      {!hide && (
        <>
          {captioned && shapes.length === 1 && (
            <LinkedOrCustom
              label="Caption"
              source={first.shape === "camera" ? "its setup and shots" : "its name, model and kind"}
              linkedCaption={first.shape === "camera" ? cameraText : usualLightCaption(first)}
              text={text}
              onChange={(text) => edit({ text })}
            />
          )}
          <TextStyleFields style={labelStyle(first)} onChange={write} />
          <LookRow name="Color">
            <ColorField label="Text color" color={labelColor(first, shapeColor(project, first))} onChange={(textColor) => restyle(labelled, () => true, () => ({ textColor }))} />
          </LookRow>
          <OutlineRow value={style?.outline} onChange={(outline) => write({ outline })} />
          {offset ? (
            <FooterButton onClick={() => edit({ offset: undefined })}>Reset {what} position</FooterButton>
          ) : first.shape === "furniture" && shapes.length === 1 ? (
            <FooterButton title="Then drag it anywhere" onClick={() => edit({ offset: { x: 0, y: belowBox(first) } })}>
              Move the name below
            </FooterButton>
          ) : null}
          <ResetButton project={project} shapes={labelled} keys={TEXT} title="Back to the default font, size, color and outline." />
        </>
      )}
    </Group>
  );
}

/** How far down from its middle the name of a piece of furniture is clear of it. */
function belowBox(shape: ShapeMark): number {
  const turn = (shape.rotation * Math.PI) / 180;
  return Math.round((Math.abs(shape.widthPt * Math.sin(turn)) + Math.abs(shape.heightPt * Math.cos(turn))) / 2 + 10);
}
