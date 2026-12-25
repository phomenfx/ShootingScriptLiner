import { recolor } from "../../model/recolor";
import * as commands from "../../commands";
import { isFillable, MAX_CORNER_HANDLES, pagePath, SHAPE_KINDS, shapeColor, withPagePath } from "../../lib/shapeGeometry";
import { pointKind, removePoint, setPointKind, type PathLine } from "../../lib/pathPoints";
import { POINT_KINDS } from "../../lib/pointKinds";
import { patternFields, tuneLabel } from "../../lib/strokeGeometry";
import * as edits from "../../model/edits";
import { capSupportsFill, type LineCap } from "../../types/annotations";
import { choiceLabel } from "../../model/registry";
import { editStrokeTune, tunePercent } from "../../model/segments";
import type { Project, ShapeMark, Stroke } from "../../model/types";
import { applyDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { SHAPE_ICONS } from "../pdf/ScriptToolbar";
import { stampOptions } from "./EndingPicker";
import { LookRow, Opacity, OutlineRow, PickList, ShotRow, SizeGroup, Thickness } from "./drawnParts";
import { ColorField, Field, Footer, FooterButton, Group, Segmented, SizeRow } from "./parts";
import { PatternPicker } from "./PatternPicker";
import { isMoveBox } from "../../lib/ink";
import { isFrameSheet } from "../../model/sheets";

const apply = applyDrawing;
function step(edit: edits.Edit) {
  breakUndoGroup();
  apply(edit);
  breakUndoGroup();
}

const DEFAULT_STROKE: Stroke = { pattern: "straight", widthPt: 2 };

/** A shape: its shot and kind, its size, then its line, fill and outline. */
export function ShapeInspector({ project, shape }: { project: Project; shape: ShapeMark }) {
  const onScript = useSheetRef() === null;
  const linked = edits.findShot(project, shape.shotId);
  const update = (recipe: (shape: ShapeMark) => ShapeMark) =>
    apply(edits.updateMark(shape.id, (m) => (m.kind === "shape" ? recipe(m) : m)));
  const stroke = shape.stroke ?? DEFAULT_STROKE;
  const setStroke = (next: Stroke) => update((s) => ({ ...s, stroke: next }));
  const hasStroke = shape.shape !== "highlight";
  const fillable = isFillable(shape) || (shape.shape === "stamp" && capSupportsFill((shape.stamp ?? "arrow") as LineCap));

  const link = (shotId: string) =>
    step(
      edits.updateMark(shape.id, (m) => {
        if (m.kind !== "shape") return m;
        if (!shotId) return edits.unlinkMark(project, m);
        const { color: _color, ...rest } = m;
        return { ...rest, shotId };
      })
    );

  /** Switching kind keeps the box; settings only the new kind uses get their usual starting values. */
  const setKind = (kind: string) =>
    step(
      edits.updateMark(shape.id, (m) => {
        if (m.kind !== "shape") return m;
        const next: ShapeMark = { ...m, shape: kind };
        if (kind === "polygon" && next.sides === undefined) next.sides = 6;
        if (kind === "star") {
          next.points ??= 5;
          next.innerDepthPct ??= 50;
        }
        if (kind === "stamp" && next.stamp === undefined) next.stamp = "arrow";
        if (kind === "highlight" && !next.fill) next.fill = { opacityPct: 100 };
        return next;
      })
    );

  const opacity = <Opacity label="Fill opacity" value={shape.fill?.opacityPct ?? 100} onChange={(opacityPct) => update((s) => ({ ...s, fill: { ...s.fill, opacityPct } }))} />;
  const useAsDefault = commands.setSelectionAsDefault;
  // Frames are drawn on in the ink picked there, not in the styles marks on the script start with.
  const onFrame = isFrameSheet(useSheetRef());
  const paper = project.script?.pages[shape.page - 1];
  /** The box of a camera move keeps the shape of the page. */
  const across = isMoveBox(shape) && paper ? paper.widthPt / paper.heightPt : 0;

  return (
    <>
      <div className="pf-scroll pf-drawn">
        <Group name="shape-kind" title={shape.shape === "path" ? "Path" : "Shape"}>
          {onScript && <ShotRow project={project} shotId={shape.shotId ?? ""} onChange={link} />}
          {shape.shape === "path" && shape.path && (
            <Field label="Ends">
              <Segmented
                label="Path ends"
                value={shape.path.closed ? "closed" : "open"}
                options={[
                  { value: "open", label: "Open" },
                  { value: "closed", label: "Closed" },
                ]}
                onChange={(v) => update((s) => (s.path ? { ...s, path: { ...s.path, closed: v === "closed" } } : s))}
              />
            </Field>
          )}
          {shape.shape === "path" && shape.path && shape.path.points.length >= 3 && (
            <Field label="Edges">
              <Segmented
                label="Path edges"
                value={shape.path.points.some((p) => p.kind) ? "mixed" : shape.path.smooth ? "smooth" : "straight"}
                options={[
                  { value: "straight", label: "Straight" },
                  { value: "smooth", label: "Smooth" },
                ]}
                onChange={(v) =>
                  update((s) => {
                    if (!s.path) return s;
                    // Every point starts over: all corners, or all auto.
                    const { smooth: _off, ...rest } = s.path;
                    const path = { ...rest, points: rest.points.map(({ x, y }) => ({ x, y })) };
                    return { ...s, path: v === "smooth" ? { ...path, smooth: true } : path };
                  })
                }
              />
            </Field>
          )}
          {shape.shape === "path" && shape.path && !shape.locked && shape.path.points.length <= MAX_CORNER_HANDLES && (
            <PathPointFields shape={shape} />
          )}
          {isMoveBox(shape) && (
            <Field label="Camera">
              <Segmented
                label="Camera move"
                value={shape.shape}
                options={["push", "pull"].map((value) => ({ value, label: choiceLabel("shape", value) }))}
                onChange={setKind}
              />
            </Field>
          )}
          {shape.shape !== "path" && !isMoveBox(shape) && (
            <div className="pf-shape-kinds" role="radiogroup" aria-label="Shape">
              {SHAPE_KINDS.map((kind) => {
                const Icon = SHAPE_ICONS[kind]!;
                return (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={shape.shape === kind}
                    className={shape.shape === kind ? "on" : undefined}
                    title={choiceLabel("shape", kind)}
                    onClick={() => setKind(kind)}
                  >
                    <Icon size={16} strokeWidth={1.75} />
                  </button>
                );
              })}
            </div>
          )}
          {shape.shape === "polygon" && <SizeRow name="Sides" label="Sides" value={shape.sides ?? 6} min={3} max={64} top={16} onChange={(sides) => sides && update((s) => ({ ...s, sides }))} />}
          {shape.shape === "star" && (
            <div className="pf-sizes">
              <SizeRow name="Points" label="Star points" value={shape.points ?? 5} min={3} max={64} top={24} onChange={(points) => points && update((s) => ({ ...s, points }))} />
              <SizeRow
                name="Depth"
                label="Star inner depth"
                hint="How far in it goes between the points."
                value={shape.innerDepthPct ?? 50}
                min={0}
                max={95}
                top={95}
                step={5}
                unit="%"
                onChange={(innerDepthPct) => innerDepthPct !== undefined && update((s) => ({ ...s, innerDepthPct }))}
              />
            </div>
          )}
          {shape.shape === "stamp" && <PickList label="Stamp" value={shape.stamp ?? "arrow"} options={stampOptions(!!shape.fill)} onChange={(stamp) => update((s) => ({ ...s, stamp }))} />}
        </Group>

        <SizeGroup>
          <SizeRow name="Width" label="Width" value={Math.round(shape.widthPt)} min={4} top={612} unit="len" onChange={(widthPt) => widthPt && update((s) => ({ ...s, widthPt, ...(across ? { heightPt: widthPt / across } : {}) }))} />
          <SizeRow name="Height" label="Height" value={Math.round(shape.heightPt)} min={4} top={792} unit="len" onChange={(heightPt) => heightPt && update((s) => ({ ...s, heightPt, ...(across ? { widthPt: heightPt * across } : {}) }))} />
          <SizeRow
            name="Rotation"
            label="Rotation"
            value={Math.round(shape.rotation)}
            min={-360}
            max={360}
            top={359}
            unit="°"
            wraps
            onChange={(rotation) => rotation !== undefined && update((s) => ({ ...s, rotation: ((rotation % 360) + 360) % 360 }))}
          />
        </SizeGroup>

        <Group name="look" title="Look">
          <LookRow name={hasStroke ? "Line" : "Fill"}>
            <ColorField
              label="Shape color"
              color={shape.color ?? linked?.shot.color ?? project.settings.general.newShotColor}
              follows={linked ? shape.color === undefined : undefined}
              onChange={(color) => apply((p) => recolor(p, { kind: "mark", ids: [shape.id] }, color))}
              onFollowChange={(follows) =>
                update((s) => {
                  if (!follows) return { ...s, color: linked?.shot.color ?? project.settings.general.newShotColor };
                  const { color: _removed, ...rest } = s;
                  return rest;
                })
              }
            />
            {hasStroke ? <Thickness label="Line thickness" value={stroke.widthPt} onChange={(widthPt) => setStroke({ ...stroke, widthPt })} /> : opacity}
          </LookRow>
          {hasStroke && shape.shape !== "stamp" && (
            <>
              <PatternPicker value={stroke.pattern} onChange={(pattern) => setStroke({ ...stroke, pattern })} />
              {patternFields(stroke.pattern)
                .filter((field) => field !== "side")
                .map((field) => (
                  <SizeRow
                    key={field}
                    name={tuneLabel(stroke.pattern, field)}
                    label={tuneLabel(stroke.pattern, field)}
                    value={tunePercent(stroke, field)}
                    min={25}
                    top={300}
                    step={5}
                    unit="%"
                    onChange={(value) => value && setStroke(editStrokeTune(stroke, field, value))}
                  />
                ))}
            </>
          )}
          {fillable && hasStroke && (
            <LookRow
              name="Fill"
              on={!!shape.fill}
              onToggle={(on) =>
                update((s) => {
                  if (on) return { ...s, fill: { opacityPct: s.shape === "stamp" ? 100 : 25 } };
                  const { fill: _removed, ...rest } = s;
                  return rest;
                })
              }
            >
              <ColorField label="Fill color" color={shape.fill?.color ?? shapeColor(project, shape)} onChange={(color) => update((s) => ({ ...s, fill: { opacityPct: 25, ...s.fill, color } }))} />
              {opacity}
            </LookRow>
          )}
          {hasStroke && <OutlineRow value={shape.outline} onChange={(outline) => update((s) => edits.withLook(s, { outline }))} />}
        </Group>
      </div>
      <Footer>
        {!onFrame && (
          <FooterButton title="New shapes start with this style (Settings > Mark defaults)" onClick={useAsDefault}>
            Set as default
          </FooterButton>
        )}
        <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
        <FooterButton danger onClick={commands.deleteSelection}>
          Delete
        </FooterButton>
      </Footer>
    </>
  );
}

/** The picked point of a pen path: its kind, or how to pick one. */
function PathPointFields({ shape }: { shape: ShapeMark }) {
  const picked = useSessionStore((s) => (s.pathPoint?.markId === shape.id ? s.pathPoint.index : -1));
  const point = shape.path?.points[picked];
  const change = (edit: (line: PathLine) => PathLine) =>
    step(edits.updateMark(shape.id, (m) => (m.kind === "shape" && m.path ? withPagePath(m, edit(pagePath(m))) : m)));
  if (!shape.path || !point) return <p className="pf-none">Click a point on the path to shape its curve. Double-click the path to add one.</p>;
  return (
    <>
      <Field label={`Point ${picked + 1}`} hint={`Point ${picked + 1} of ${shape.path.points.length}`}>
        <Segmented
          label="Point kind"
          value={pointKind(point, shape.path.smooth)}
          options={POINT_KINDS}
          onChange={(kind) => change((line) => setPointKind(line, picked, kind))}
        />
      </Field>
      <FooterButton
        disabled={shape.path.points.length <= 2}
        onClick={() => {
          change((line) => removePoint(line, picked));
          useSessionStore.getState().setPathPoint(null);
        }}
      >
        Delete point
      </FooterButton>
    </>
  );
}
