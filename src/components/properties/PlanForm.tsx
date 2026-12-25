/* The form of a floor plan item: a camera, an actor, a light, a wall… */
import * as commands from "../../commands";
import { camerasOver, coneOf, isTwoEnded, lightTurns, itemName, lineActors, MAX_CONE_DEGREES, PLAN_NAMES, radiusOf, withEnds, endsOf, type PlanKind } from "../../lib/planItems";
import { carrying, isJoined, wallSizes } from "../../lib/planWalls";
import * as edits from "../../model/edits";
import { shapeCenter, shapeColor } from "../../lib/shapeGeometry";
import { recolor } from "../../model/recolor";
import { findSetup } from "../../model/setups";
import { findSheet } from "../../model/sheets";
import { suggestionsFor } from "../../model/suggestions";
import type { PlanInfo, PlanScale, Project, ShapeMark } from "../../model/types";
import { applyDrawing, useSheetRef } from "../../stores/drawing";
import { ColorField, Field, Footer, FooterButton, Group, NumberInput, Segmented, Select, TextInput } from "./parts";

const LIGHTS = ["LED panel", "Softbox", "Fresnel", "HMI", "Tube", "Practical", "China ball", "Sunlight", "Bounce", "Flag"];

const LABELS: Partial<Record<PlanKind, string>> = { camera: "Camera", actor: "Name", light: "Name", furniture: "Name" };

/** A length on the plan: in feet or meters when it has a scale, else as on the page. */
function LengthField({ label, value, min, scale, onChange }: { label: string; value: number; min: number; scale?: PlanScale; onChange: (pt: number) => void }) {
  if (!scale) return <NumberInput label={label} value={Math.round(value)} min={min} unit="len" onChange={(v) => v !== undefined && onChange(v)} />;
  return <NumberInput label={label} value={Math.round((value / scale.pt) * 100) / 100} min={0} step={0.5} unit={scale.unit} onChange={(v) => v !== undefined && v * scale.pt >= min && onChange(v * scale.pt)} />;
}

export function PlanInspector({ project, shape }: { project: Project; shape: ShapeMark }) {
  const ref = useSheetRef();
  const kind = shape.shape as PlanKind;
  const plan = shape.plan ?? {};
  const scale = findSheet(project, ref)?.scale;
  const setup = ref?.startsWith("setup:") ? findSetup(project, ref.slice("setup:".length))?.setup : undefined;
  const update = (recipe: (s: ShapeMark) => ShapeMark) => applyDrawing(carrying(edits.updateMark(shape.id, (m) => (m.kind === "shape" ? recipe(m) : m))));
  const set = (patch: Partial<PlanInfo>) =>
    update((s) => ({ ...s, plan: Object.fromEntries(Object.entries({ ...s.plan, ...patch }).filter(([, value]) => value !== undefined && value !== "" && value !== false)) as PlanInfo }));
  const cone = coneOf(shape);
  const radius = radiusOf(shape);
  const tied = lineActors(project.marks, shape) !== null;
  const actors = [...new Set(project.marks.flatMap((m) => (m.kind === "shape" && m.shape === "actor" && m.plan?.label ? [m.plan.label] : [])))].map((name) => ({ value: name, label: name }));
  const rows = (setup?.defaults.cameras ?? []).map((row) => row.name).filter(Boolean);
  const stops = plan.stops?.length ?? 0;
  const joined = kind === "wall" && isJoined(project.marks, shape);
  /** With nothing to it but its looks, those are all the form has. */
  const plain = ["move", "wall", "window", "north"].includes(kind);
  /** A box resized around its middle, so typing a size doesn't move it. */
  const resize = (widthPt: number, heightPt: number) => {
    const c = shapeCenter(shape);
    update((s) => ({ ...s, x: c.x - widthPt / 2, y: c.y - heightPt / 2, widthPt, heightPt }));
  };

  return (
    <>
      <div className="pf-scroll">
        {!plain && <Group name="plan-item" title={itemName(shape)} note={itemName(shape) === PLAN_NAMES[kind] ? undefined : PLAN_NAMES[kind].toLowerCase()}>
          {LABELS[kind] && (
            <Field label={LABELS[kind]!}>
              <TextInput
                label={LABELS[kind]!}
                value={plan.label ?? ""}
                placeholder={kind === "light" ? "Key" : kind === "furniture" ? "Table" : undefined}
                suggestions={kind === "actor" ? suggestionsFor(project, "cast", {}) : kind === "camera" ? rows : undefined}
                onChange={(label) => set({ label })}
              />
            </Field>
          )}
          {kind === "light" && (
            <Field label="Type" hint="How it is drawn on the plan follows from this.">
              <TextInput label="Type of light" value={plan.light ?? ""} placeholder="HMI" suggestions={LIGHTS} onChange={(light) => set({ light })} />
            </Field>
          )}
          {kind === "light" && (
            <Field label="Falls as" wide>
              <Segmented
                label="How the light falls"
                value={plan.beam ?? "cone"}
                options={[
                  { value: "cone", label: "Cone" },
                  { value: "circle", label: "Circle" },
                  { value: "none", label: "Not shown" },
                ]}
                onChange={(beam) => set({ beam: beam === "cone" ? undefined : beam, ...(beam === "cone" && !plan.cone ? { cone: { angle: 60, length: 110, base: 20 } } : {}) })}
              />
            </Field>
          )}
          {cone && (
            <>
              <Field label="Angle">
                <NumberInput label="Angle" value={Math.round(cone.angle)} min={1} max={MAX_CONE_DEGREES} step={5} unit="°" onChange={(angle) => angle && set({ cone: { ...cone, angle } })} />
              </Field>
              <Field label="Length">
                <LengthField label="Cone length" value={cone.length} min={1} scale={scale} onChange={(length) => set({ cone: { ...cone, length } })} />
              </Field>
              <Field label="Base" hint="How wide it is where it starts.">
                <LengthField label="Cone base" value={cone.base} min={0} scale={scale} onChange={(base) => set({ cone: { ...cone, base } })} />
              </Field>
            </>
          )}
          {radius !== undefined && (
            <Field label="Reach">
              <LengthField label="Circle radius" value={radius} min={1} scale={scale} onChange={(r) => set({ radius: r })} />
            </Field>
          )}
          {kind === "furniture" && (
            <Field label="Shape">
              <Segmented label="Furniture shape" value={plan.round ? "round" : "square"} options={[{ value: "square", label: "Square" }, { value: "round", label: "Round" }]} onChange={(shape) => set({ round: shape === "round" })} />
            </Field>
          )}
          {(kind === "light" || kind === "camera") && (
            <Field label="Notes" wide>
              <TextInput label="Notes" multiline value={plan.notes ?? ""} placeholder={kind === "light" ? "Through diffusion…" : undefined} onChange={(notes) => set({ notes })} />
            </Field>
          )}
          {kind === "actor" && (
            <Field label="Positions" wide>
              <div className="pf-row-buttons">
                <FooterButton onClick={() => commands.addStop(shape.id)}>Add next position</FooterButton>
                <FooterButton disabled={stops === 0} onClick={() => commands.removeStop(shape.id)}>
                  Remove last
                </FooterButton>
              </div>
            </Field>
          )}
          {kind === "axis" && (
            <>
              <Field label="From">
                <Select
                  label="From actor"
                  value={plan.between?.[0] ?? ""}
                  options={[{ value: "", label: "As drawn" }, ...actors]}
                  onChange={(a) => set({ between: a ? [a, plan.between?.[1] ?? actors.find((one) => one.value !== a)?.value ?? a] : undefined })}
                />
              </Field>
              <Field label="To">
                <Select
                  label="To actor"
                  value={plan.between?.[1] ?? ""}
                  options={[{ value: "", label: "As drawn" }, ...actors]}
                  onChange={(b) => set({ between: b ? [plan.between?.[0] ?? actors.find((one) => one.value !== b)?.value ?? b, b] : undefined })}
                />
              </Field>
            </>
          )}
          {(kind === "axis" || kind === "door") && (
            <div className="pf-wide pf-row-buttons">
              <FooterButton onClick={() => commands.flipItem(shape.id)}>{kind === "axis" ? "Flip to the other side" : "Open to the other side"}</FooterButton>
            </div>
          )}
          {kind === "axis" && <p className="pf-none pf-wide">Green is the side to stay on. Cameras on the other side get an orange ring.</p>}
          {kind === "camera" && camerasOver(project.marks).has(shape.id) && <p className="pf-warn pf-wide" role="status">This camera is over the 180° line.</p>}
          {kind === "camera" && (
            <div className="pf-wide pf-row-buttons">
              <FooterButton onClick={() => commands.newShotFromCamera(shape.id)}>New shot from this camera</FooterButton>
            </div>
          )}
        </Group>}
        <Group name="plan-look" title={plain ? itemName(shape) : "Look"}>
          <Field label="Color">
            <ColorField label="Color" color={shapeColor(project, shape)} onChange={(color) => applyDrawing((p) => recolor(p, { kind: "mark", ids: [shape.id] }, color))} />
          </Field>
          {(cone || radius !== undefined) && (
            <Field label={cone ? "Cone" : "Circle"} wide>
              <div className="pf-checks">
                <label className="pf-check">
                  <input type="checkbox" checked={!plan.noFill} onChange={(e) => set({ noFill: !e.target.checked })} />
                  Fill
                </label>
                <label className="pf-check" title={cone ? "Lines along both sides, open at the front and back." : undefined}>
                  <input type="checkbox" checked={!!plan.sides} onChange={(e) => set({ sides: e.target.checked })} />
                  Outline
                </label>
              </div>
            </Field>
          )}
          {isTwoEnded(kind) && !tied && (
            <Field label="Length" hint={joined ? "Along the inside of the room. The walls it meets come along." : undefined}>
              <LengthField
                label="Length"
                value={joined ? wallSizes(project.marks).get(shape.id)!.length : shape.widthPt}
                min={4}
                scale={scale}
                onChange={(length) =>
                  joined ? commands.setWallLength(shape.id, length) : update((s) => {
                    const [a, b] = endsOf(s);
                    const k = length / s.widthPt;
                    return withEnds(s, a, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
                  })
                }
              />
            </Field>
          )}
          {kind === "furniture" && (
            <>
              <Field label="Width">
                <LengthField label="Width" value={shape.widthPt} min={4} scale={scale} onChange={(w) => resize(w, shape.heightPt)} />
              </Field>
              <Field label="Depth">
                <LengthField label="Depth" value={shape.heightPt} min={4} scale={scale} onChange={(h) => resize(shape.widthPt, h)} />
              </Field>
            </>
          )}
          {(kind === "wall" || kind === "window" || kind === "door") && (
            <Field label="Thickness">
              <LengthField label="Thickness" value={shape.heightPt} min={1} scale={scale} onChange={(h) => resize(shape.widthPt, h)} />
            </Field>
          )}
          {["camera", "actor", "light", "north"].includes(kind) && (
            <Field label="Size">
              <NumberInput label="Symbol size" value={Math.round(shape.widthPt)} min={8} max={300} unit="len" onChange={(w) => w && resize(w, (shape.heightPt * w) / shape.widthPt)} />
            </Field>
          )}
          {kind !== "actor" && (kind !== "light" || lightTurns(shape)) && !tied && !joined && (
            <Field label="Rotation">
              <NumberInput label="Rotation" value={Math.round(shape.rotation)} min={-360} max={360} step={5} unit="°" onChange={(r) => r !== undefined && update((s) => ({ ...s, rotation: ((r % 360) + 360) % 360 }))} />
            </Field>
          )}
          {kind === "wall" && !shape.locked && (
            <div className="pf-wide pf-row-buttons">
              <FooterButton title="Where the wall was last clicked, or in its middle. Then drag either part in or out." onClick={() => commands.addCorner(shape.id)}>
                Add a corner
              </FooterButton>
            </div>
          )}
        </Group>
      </div>
      <Footer>
        <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
        <FooterButton danger onClick={commands.deleteSelection}>
          Delete
        </FooterButton>
      </Footer>
    </>
  );
}
