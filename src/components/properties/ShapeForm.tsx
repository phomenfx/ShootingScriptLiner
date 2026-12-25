import { recolor } from "../../model/recolor";
import { X } from "lucide-react";
import * as commands from "../../commands";
import { isFillable, MAX_CORNER_HANDLES, pagePath, SHAPE_KINDS, withPagePath } from "../../lib/shapeGeometry";
import { pointKind, removePoint, setPointKind, type PathLine } from "../../lib/pathPoints";
import { POINT_KINDS } from "../../lib/pointKinds";
import { patternFields, tuneLabel } from "../../lib/strokeGeometry";
import { shotName } from "../../model/captions";
import * as edits from "../../model/edits";
import { choiceLabel } from "../../model/registry";
import { editStrokeTune, tunePercent } from "../../model/segments";
import { listScenes } from "../../model/shotList";
import type { Project, ShapeMark, Stroke } from "../../model/types";
import { applyDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { SHAPE_ICONS } from "../pdf/ScriptToolbar";
import { EndingPicker } from "./EndingPicker";
import { ColorField, Field, Footer, FooterButton, Group, NumberInput, Segmented, Select } from "./parts";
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
/** A white halo reads well on a script page. */
const DEFAULT_OUTLINE = { color: "#FFFFFF", widthPt: 1.5 };

/** Properties of a box shape: link, kind, color, stroke, fill and size. */
export function ShapeInspector({ project, shape }: { project: Project; shape: ShapeMark }) {
  const onScript = useSheetRef() === null;
  const linked = edits.findShot(project, shape.shotId);
  const update = (recipe: (shape: ShapeMark) => ShapeMark) =>
    apply(edits.updateMark(shape.id, (m) => (m.kind === "shape" ? recipe(m) : m)));
  const stroke = shape.stroke ?? DEFAULT_STROKE;
  const setStroke = (next: Stroke) => update((s) => ({ ...s, stroke: next }));
  const hasStroke = shape.shape !== "highlight";
  const fillable = isFillable(shape) || shape.shape === "stamp";

  const shotOptions = [
    { value: "", label: "Not linked" },
    ...listScenes(project).flatMap((l) =>
      l.shots.map((item) => ({
        value: item.shot.id,
        label: shotName(project, { scene: l.scene, shot: item.shot, sceneIndex: l.sceneIndex, shotIndex: item.shotIndex }),
      }))
    ),
  ];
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

  const useAsDefault = commands.setSelectionAsDefault;
  // Frames are drawn on in the ink picked there, not in the styles marks on the script start with.
  const onFrame = isFrameSheet(useSheetRef());
  const paper = project.script?.pages[shape.page - 1];
  /** The box of a camera move keeps the shape of the page. */
  const across = isMoveBox(shape) && paper ? paper.widthPt / paper.heightPt : 0;

  return (
    <>
      <div className="pf-scroll">
        {onScript && <Group name="mark-link" title="Link">
          <div className="pf-wide pf-link">
            <Select label="Linked shot" value={shape.shotId ?? ""} options={shotOptions} onChange={link} />
            {shape.shotId && (
              <button type="button" className="pf-icon-btn" title="Unlink" aria-label="Unlink from shot" onClick={() => link("")}>
                <X size={13} strokeWidth={1.75} />
              </button>
            )}
          </div>
        </Group>}

        <Group name="shape-kind" title={shape.shape === "path" ? "Path" : "Shape"}>
          {shape.shape === "path" && shape.path && (
            <Field label="Ends" wide>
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
            <Field label="Path Defaults" wide>
              <Segmented
                label="Path edges"
                value={shape.path.points.some((p) => p.kind) ? "mixed" : shape.path.smooth ? "smooth" : "straight"}
                options={[
                  { value: "straight", label: "Straight" },
                  { value: "smooth", label: "Smooth curve" },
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
            <Field label="Camera" wide>
              <Segmented
                label="Camera move"
                value={shape.shape}
                options={["push", "pull"].map((value) => ({ value, label: choiceLabel("shape", value) }))}
                onChange={setKind}
              />
            </Field>
          )}
          {shape.shape !== "path" && !isMoveBox(shape) && (
          <div className="pf-wide pf-shape-kinds" role="radiogroup" aria-label="Shape">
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
          {shape.shape === "polygon" && (
            <Field label="Sides">
              <NumberInput label="Sides" value={shape.sides ?? 6} min={3} max={64} onChange={(sides) => sides && update((s) => ({ ...s, sides }))} />
            </Field>
          )}
          {shape.shape === "star" && (
            <>
              <Field label="Points">
                <NumberInput label="Star points" value={shape.points ?? 5} min={3} max={64} onChange={(points) => points && update((s) => ({ ...s, points }))} />
              </Field>
              <Field label="Inner depth">
                <NumberInput
                  label="Star inner depth"
                  value={shape.innerDepthPct ?? 50}
                  min={0}
                  max={95}
                  step={5}
                  unit="%"
                  onChange={(innerDepthPct) => innerDepthPct !== undefined && update((s) => ({ ...s, innerDepthPct }))}
                />
              </Field>
            </>
          )}
          {shape.shape === "stamp" && (
            <Field label="Stamp" wide>
              <EndingPicker
                label="Stamp shape"
                value={{ type: shape.stamp ?? "arrow", sizePct: 100, filled: !!shape.fill }}
                onChange={(stamp) => update((s) => ({ ...s, stamp }))}
              />
            </Field>
          )}
        </Group>

        <Group name="shape-look" title={hasStroke ? "Stroke" : "Color"}>
          <Field label="Color">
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
          </Field>
          {hasStroke && (
            <Field label="Thickness">
              <NumberInput
                label="Stroke thickness"
                value={stroke.widthPt}
                min={0.25}
                step={0.25}
                unit="len"
                onChange={(widthPt) => widthPt && setStroke({ ...stroke, widthPt })}
              />
            </Field>
          )}
          {hasStroke && shape.shape !== "stamp" && (
            <>
              <Field label="Pattern" wide>
                <PatternPicker value={stroke.pattern} onChange={(pattern) => setStroke({ ...stroke, pattern })} />
              </Field>
              {patternFields(stroke.pattern)
                .filter((field) => field !== "side")
                .map((field) => (
                  <Field key={field} label={tuneLabel(stroke.pattern, field)}>
                    <NumberInput
                      label={tuneLabel(stroke.pattern, field)}
                      value={tunePercent(stroke, field)}
                      min={25}
                      step={5}
                      unit="%"
                      onChange={(value) => value && setStroke(editStrokeTune(stroke, field, value))}
                    />
                  </Field>
                ))}
            </>
          )}
        </Group>

        {fillable && (
          <Group
            name="shape-fill"
            title="Fill"
            enabled={shape.shape === "highlight" || !!shape.fill}
            onEnabledChange={
              shape.shape === "highlight"
                ? undefined
                : (on) =>
                    update((s) => {
                      if (on) return { ...s, fill: { opacityPct: s.shape === "stamp" ? 100 : 25 } };
                      const { fill: _removed, ...rest } = s;
                      return rest;
                    })
            }
          >
            {shape.shape !== "stamp" && (shape.fill || shape.shape === "highlight") && (
              <Field label="Opacity">
                <NumberInput
                  label="Fill opacity"
                  value={shape.fill?.opacityPct ?? 100}
                  min={0}
                  max={100}
                  step={5}
                  unit="%"
                  onChange={(opacityPct) => opacityPct !== undefined && update((s) => ({ ...s, fill: { ...s.fill, opacityPct } }))}
                />
              </Field>
            )}
          </Group>
        )}

        {shape.shape !== "highlight" && (
          <Group
            name="shape-outline"
            title="Outline"
            enabled={!!shape.outline}
            onEnabledChange={(on) =>
              update((s) => {
                if (on) return { ...s, outline: s.outline ?? { ...DEFAULT_OUTLINE } };
                const { outline: _removed, ...rest } = s;
                return rest;
              })
            }
          >
            {shape.outline && (
              <>
                <Field label="Color">
                  <ColorField
                    label="Outline color"
                    color={shape.outline.color}
                    onChange={(color) => update((s) => (s.outline ? { ...s, outline: { ...s.outline, color } } : s))}
                  />
                </Field>
                <Field label="Width">
                  <NumberInput
                    label="Outline width"
                    value={shape.outline.widthPt}
                    min={0.25}
                    max={6}
                    step={0.25}
                    unit="len"
                    onChange={(widthPt) => widthPt && update((s) => (s.outline ? { ...s, outline: { ...s.outline, widthPt } } : s))}
                  />
                </Field>
              </>
            )}
          </Group>
        )}

        <Group name="shape-box" title="Size">
          <Field label="Width">
            <NumberInput label="Width" value={Math.round(shape.widthPt)} min={4} unit="len" onChange={(widthPt) => widthPt && update((s) => ({ ...s, widthPt, ...(across ? { heightPt: widthPt / across } : {}) }))} />
          </Field>
          <Field label="Height">
            <NumberInput label="Height" value={Math.round(shape.heightPt)} min={4} unit="len" onChange={(heightPt) => heightPt && update((s) => ({ ...s, heightPt, ...(across ? { widthPt: heightPt * across } : {}) }))} />
          </Field>
          <Field label="Rotation">
            <NumberInput
              label="Rotation"
              value={Math.round(shape.rotation)}
              min={-360}
              max={360}
              step={5}
              unit="°"
              onChange={(rotation) => rotation !== undefined && update((s) => ({ ...s, rotation: ((rotation % 360) + 360) % 360 }))}
            />
          </Field>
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
  if (!shape.path || !point) return <p className="pf-empty pf-wide">Click a point on the path to shape its curve. Double-click the path to add one.</p>;
  return (
    <>
      <Field label={`Point ${picked + 1} of ${shape.path.points.length}`} wide>
        <Segmented
          label="Point kind"
          value={pointKind(point, shape.path.smooth)}
          options={POINT_KINDS}
          onChange={(kind) => change((line) => setPointKind(line, picked, kind))}
        />
      </Field>
      <div className="pf-wide">
        <button
          type="button"
          className="tool-btn"
          disabled={shape.path.points.length <= 2}
          onClick={() => {
            change((line) => removePoint(line, picked));
            useSessionStore.getState().setPathPoint(null);
          }}
        >
          Delete point
        </button>
      </div>
    </>
  );
}
