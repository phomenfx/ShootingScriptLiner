/* The form of a floor plan item: a camera, an actor, a light, a wall… */
import * as commands from "../../commands";
import { camerasOver, canTie, coneOf, isTwoEnded, lightTurns, itemName, lineActors, MAX_CONE_DEGREES, PLAN_NAMES, newPlanItem, radiusOf, tiedItems, withEnds, withTies, endsOf, type PlanKind } from "../../lib/planItems";
import { planParts } from "../../lib/planDrawing";
import { isGrip, LIGHT_TYPES, lightText, lightType, MODIFIERS, takesModifier } from "../../lib/planLights";
import { carrying, isJoined, wallSizes } from "../../lib/planWalls";
import * as edits from "../../model/edits";
import { shapeCenter } from "../../lib/shapeGeometry";
import { cameraCaption } from "../../model/cameraCaption";
import { cameraRowOf, findSetup, setCameraLenses } from "../../model/setups";
import { fieldOn } from "../../model/shotFields";
import { findSheet } from "../../model/sheets";
import { suggestionsFor } from "../../model/suggestions";
import type { CameraRow, PlanInfo, PlanScale, Project, ShapeMark } from "../../model/types";
import { applyDrawing, useSheetRef } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { TagPicker } from "./ListFields";
import { PickList, SizeGroup } from "./drawnParts";
import { PlanLook, PlanText } from "./PlanLook";
import { Field, Footer, FooterButton, Group, Segmented, Select, SizeRow, TextInput } from "./parts";

const LABELS: Partial<Record<PlanKind, string>> = { camera: "Name", actor: "Name", light: "Name", furniture: "Name", stand: "Name" };

/** Where a slider ends and how far one step goes, in feet, in meters, or in points on a plan without a scale. */
const REACH = {
  far: { ft: [30, 0.5], m: [10, 0.1], pt: [600, 1] },
  start: { ft: [8, 0.25], m: [2.5, 0.05], pt: [150, 1] },
  thin: { ft: [3, 0.1], m: [1, 0.05], pt: [40, 1] },
} as const;

/** A length on the plan: in feet or meters when it has a scale, else as on the page. */
function LengthRow({ name, label = name, hint, value, min, reach, scale, onChange }: { name: string; label?: string; hint?: string; value: number; min: number; reach: keyof typeof REACH; scale?: PlanScale; onChange: (pt: number) => void }) {
  const [top, step] = REACH[reach][scale?.unit ?? "pt"];
  const row = { name, label, hint, top, step };
  if (!scale) return <SizeRow {...row} value={Math.round(value * 100) / 100} min={min} unit="len" onChange={(v) => v !== undefined && onChange(v)} />;
  return <SizeRow {...row} value={Math.round((value / scale.pt) * 100) / 100} min={0} unit={scale.unit} onChange={(v) => v !== undefined && v * scale.pt >= min && onChange(v * scale.pt)} />;
}

/** Every kind of light with its drawing, in the colors a new one has. */
const LIGHT_LIST = LIGHT_TYPES.map((type) => {
  const item = newPlanItem("light", 1, { x: 0, y: 0 }, []);
  const parts = planParts({ ...item, rotation: 0, plan: { light: type, noFill: true, ...(type === "Lamp" ? { cone: item.plan!.cone } : { beam: "none" }) } }, item.color!);
  return {
    value: type,
    label: type,
    drawing: (
      <svg className="pf-light" viewBox="-21 -17 42 34" aria-hidden="true">
        {parts.map((part, i) => "points" in part && <polygon key={i} points={(part.closed ? part.points : [...part.points, ...part.points.slice().reverse()]).map((q) => `${q.x},${q.y}`).join(" ")} fill={part.fill ?? "none"} stroke={part.stroke} strokeWidth={part.widthPt} strokeLinejoin="round" />)}
      </svg>
    ),
  };
});

export function PlanInspector({ project, shape }: { project: Project; shape: ShapeMark }) {
  const ref = useSheetRef();
  const kind = shape.shape as PlanKind;
  const plan = shape.plan ?? {};
  const scale = findSheet(project, ref)?.scale;
  const found = ref?.startsWith("setup:") ? findSetup(project, ref.slice("setup:".length)) : null;
  const setup = found?.setup;
  const update = (recipe: (s: ShapeMark) => ShapeMark) => applyDrawing(carrying(edits.updateMark(shape.id, (m) => (m.kind === "shape" ? recipe(m) : m))));
  const set = (patch: Partial<PlanInfo>) =>
    update((s) => ({ ...s, plan: Object.fromEntries(Object.entries({ ...s.plan, ...patch }).filter(([, value]) => value !== undefined && value !== "" && value !== false)) as PlanInfo }));
  const cone = coneOf(shape);
  const radius = radiusOf(shape);
  const ties = tiedItems(project.marks, shape);
  const tied = lineActors(project.marks, shape) !== null || !!(ties.from || ties.to);
  const actors = [...new Set(project.marks.flatMap((m) => (m.kind === "shape" && m.shape === "actor" && m.plan?.label ? [m.plan.label] : [])))].map((name) => ({ value: name, label: name }));
  const rows = (setup?.defaults.cameras ?? []).map((row) => row.name).filter(Boolean);
  const joined = kind === "wall" && isJoined(project.marks, shape);
  const turns = kind !== "stand" && (kind !== "light" || lightTurns(shape)) && !tied && !joined;
  /** What an end of an arrow can stay with, leaving out what its other end is at. */
  const ends = (other: ShapeMark | undefined) => [
    { value: "", label: "Free end" },
    ...project.marks.flatMap((mark) => (mark.kind === "shape" && canTie(mark) && mark.id !== other?.id ? [{ value: mark.id, label: itemName(mark) }] : [])),
  ];
  const tie = (end: "from" | "to", id: string) => update((s) => withTies(s, { ...s.plan?.ties, [end]: id || undefined }));
  /** A box resized around its middle, so typing a size doesn't move it. */
  const resize = (widthPt: number, heightPt: number) => {
    const c = shapeCenter(shape);
    update((s) => ({ ...s, x: c.x - widthPt / 2, y: c.y - heightPt / 2, widthPt, heightPt }));
  };

  const cameras = setup?.defaults.cameras?.length ? setup.defaults.cameras : [];
  const fromScene = cameras.length === 0 ? (found?.scene.defaults.cameras ?? []) : [];
  const onlyOne = project.marks.filter((mark) => mark.kind === "shape" && mark.shape === "camera").length === 1;
  const lensesIn = (list: CameraRow[]) => list[cameraRowOf(list, plan.label ?? "", onlyOne)]?.lenses ?? [];
  const followed = lensesIn(fromScene).join(" + ");

  return (
    <>
      <div className="pf-scroll pf-drawn">
        {!["window", "north"].includes(kind) && (
          <Group name="plan-item" title={itemName(shape)} note={itemName(shape) === PLAN_NAMES[kind] ? undefined : PLAN_NAMES[kind].toLowerCase()}>
            {LABELS[kind] && (
              <Field label={LABELS[kind]!}>
                <TextInput
                  label={LABELS[kind]!}
                  value={plan.label ?? ""}
                  placeholder={({ light: "Key", furniture: "Table", stand: "C-stand" } as Partial<Record<PlanKind, string>>)[kind]}
                  suggestions={kind === "actor" ? suggestionsFor(project, "cast", {}) : kind === "camera" ? rows : undefined}
                  onChange={(label) => set({ label })}
                />
              </Field>
            )}
            {kind === "camera" && setup && fieldOn(project, "lens") && (
              <Field label="Lens" hint={`The same as under Camera and lens in setup ${setup.name}'s Shot values.${followed ? ` ${followed} from the scene.` : ""}`}>
                <TagPicker
                  field="lenses"
                  values={lensesIn(cameras)}
                  label="Lenses of this camera"
                  placeholder={lensesIn(cameras).length > 0 ? "Add…" : followed || "35mm"}
                  onChange={(lenses) => useProjectStore.getState().apply(setCameraLenses(setup.id, plan.label ?? "", onlyOne, lenses))}
                />
              </Field>
            )}
            {kind === "light" && (
              <>
                <PickList label="Kind of light" tall value={lightType(plan)} options={LIGHT_LIST} onChange={(light) => set({ light, ...(takesModifier(light) ? {} : { modifier: undefined }) })} />
                <Field label="Model" hint="What it is, for the gear list. The names you use are kept in this project.">
                  <TagPicker
                    field={isGrip(plan) ? "grip" : "lights"}
                    values={plan.models ?? []}
                    label="Model"
                    placeholder={plan.models?.length ? "Add…" : isGrip(plan) ? "4x4 floppy" : "1.2K HMI"}
                    onChange={(models) => set({ models: models.length > 0 ? models : undefined })}
                  />
                </Field>
                {takesModifier(lightText(plan)) && (
                  <Field label="Modifier">
                    <Segmented
                      label="Light modifier"
                      value={plan.modifier ?? "none"}
                      options={[{ value: "none", label: "None" }, { value: "softbox", label: "Softbox" }, { value: "octabox", label: "Octabox" }]}
                      onChange={(on) => set({ modifier: MODIFIERS.find((one) => one === on) })}
                    />
                  </Field>
                )}
                <Field label="Falls as">
                  <Segmented
                    label="How the light falls"
                    value={plan.beam ?? "cone"}
                    options={[
                      { value: "cone", label: "Cone" },
                      { value: "circle", label: "Circle" },
                      { value: "none", label: "Hidden" },
                    ]}
                    onChange={(beam) => set({ beam: beam === "cone" ? undefined : beam, ...(beam === "cone" && !plan.cone ? { cone: { angle: 60, length: 110, base: 20 } } : {}) })}
                  />
                </Field>
              </>
            )}
            {kind === "furniture" && (
              <Field label="Shape">
                <Segmented label="Furniture shape" value={plan.round ? "round" : "square"} options={[{ value: "square", label: "Square" }, { value: "round", label: "Round" }]} onChange={(shape) => set({ round: shape === "round" })} />
              </Field>
            )}
            {(kind === "light" || kind === "camera") && (
              <Field label="Notes">
                <TextInput label="Notes" grows value={plan.notes ?? ""} placeholder={kind === "light" ? "Through diffusion…" : undefined} onChange={(notes) => set({ notes })} />
              </Field>
            )}
            {kind === "move" && (
              <>
                <Field label="From" hint="Its end stays with what you pick.">
                  <Select label="Arrow from" value={ties.from?.id ?? ""} options={ends(ties.to)} onChange={(id) => tie("from", id)} />
                </Field>
                <Field label="To" hint="Its end stays with what you pick.">
                  <Select label="Arrow to" value={ties.to?.id ?? ""} options={ends(ties.from)} onChange={(id) => tie("to", id)} />
                </Field>
              </>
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
            {(kind === "axis" || kind === "door") && <FooterButton onClick={() => commands.flipItem(shape.id)}>{kind === "axis" ? "Flip to the other side" : "Open to the other side"}</FooterButton>}
            {kind === "axis" && <p className="pf-none">Green is the side to stay on. Cameras on the other side get a red exclamation point.</p>}
            {kind === "wall" && (
              <FooterButton disabled={shape.locked} title="Where the wall was last clicked, or in its middle. Then drag either part in or out." onClick={() => commands.addCorner(shape.id)}>
                Add a corner
              </FooterButton>
            )}
            {kind === "camera" && camerasOver(project.marks).has(shape.id) && <p className="pf-warn" role="status">This camera is over the 180° line.</p>}
            {kind === "camera" && <FooterButton onClick={() => commands.newShotFromCamera(shape.id)}>New shot from this camera</FooterButton>}
          </Group>
        )}
        {!(isTwoEnded(kind) && tied) && (
          <SizeGroup>
            {cone && (
              <>
                <SizeRow name="Angle" label="Cone angle" hint={kind === "camera" ? "How much the camera sees." : "How wide the light spreads."} value={Math.round(cone.angle)} min={1} max={MAX_CONE_DEGREES} top={MAX_CONE_DEGREES} unit="°" onChange={(angle) => angle && set({ cone: { ...cone, angle } })} />
                <LengthRow name="Length" label="Cone length" value={cone.length} min={1} reach="far" scale={scale} onChange={(length) => set({ cone: { ...cone, length } })} />
                <LengthRow name="Base" label="Cone base" hint="How wide it is where it starts." value={cone.base} min={0} reach="start" scale={scale} onChange={(base) => set({ cone: { ...cone, base } })} />
              </>
            )}
            {radius !== undefined && <LengthRow name="Reach" label="Circle radius" value={radius} min={1} reach="far" scale={scale} onChange={(r) => set({ radius: r })} />}
            {isTwoEnded(kind) && (
              <LengthRow
                name="Length"
                hint={joined ? "Along the inside of the room. The walls it meets come along." : undefined}
                value={joined ? wallSizes(project.marks).get(shape.id)!.length : shape.widthPt}
                min={4}
                reach="far"
                scale={scale}
                onChange={(length) =>
                  joined
                    ? commands.setWallLength(shape.id, length)
                    : update((s) => {
                        const [a, b] = endsOf(s);
                        const k = length / s.widthPt;
                        return withEnds(s, a, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
                      })
                }
              />
            )}
            {kind === "furniture" && (
              <>
                <LengthRow name="Width" value={shape.widthPt} min={4} reach="far" scale={scale} onChange={(w) => resize(w, shape.heightPt)} />
                <LengthRow name="Depth" value={shape.heightPt} min={4} reach="far" scale={scale} onChange={(h) => resize(shape.widthPt, h)} />
              </>
            )}
            {(kind === "wall" || kind === "window" || kind === "door") && <LengthRow name="Thickness" value={shape.heightPt} min={1} reach="thin" scale={scale} onChange={(h) => resize(shape.widthPt, h)} />}
            {["camera", "actor", "light", "stand", "north"].includes(kind) && (
              <SizeRow name="Size" label="Symbol size" hint="How big it is drawn. It doesn't follow the scale." value={Math.round(shape.widthPt)} min={8} max={300} top={120} unit="len" onChange={(w) => w && resize(w, (shape.heightPt * w) / shape.widthPt)} />
            )}
            {turns && <SizeRow name="Rotation" label="Rotation" value={Math.round(shape.rotation)} min={-360} max={360} top={359} unit="°" wraps onChange={(r) => r !== undefined && update((s) => ({ ...s, rotation: ((r % 360) + 360) % 360 }))} />}
          </SizeGroup>
        )}
        <Group name="look" title="Look">
          <PlanLook project={project} shapes={[shape]} />
        </Group>
        <PlanText project={project} shapes={[shape]} cameraText={kind === "camera" && found ? cameraCaption(project, found, shape) : undefined} />
      </div>
      <Footer>
        <FooterButton title={`New ${PLAN_NAMES[kind].toLowerCase()} items start with this style`} onClick={commands.setSelectionAsDefault}>
          Set as default
        </FooterButton>
        <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
        <FooterButton danger onClick={commands.deleteSelection}>
          Delete
        </FooterButton>
      </Footer>
    </>
  );
}
