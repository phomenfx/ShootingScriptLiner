import { customFields, customText, isChecked, setCustomText, writeCustom } from "../../model/customFields";
import { EXTRA_FIELDS, FIELD_GROUPS, fieldOn } from "../../model/shotFields";
import { remembersTyped, SUGGESTION_FIELDS, suggestionsFor, type SuggestionField } from "../../model/suggestions";
import { rememberTyped, TagInput, TagPicker } from "./ListFields";
import { revisionColor, revisionLabel } from "../../model/revisions";
import { sceneNumber, shotSuffixes } from "../../model/numbering";
import { Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import * as commands from "../../commands";
import { cameraRowPrints, captionFieldText, printsField, printsSceneNumber, shotCaption, withCameraRowPrint, withMarkPrint, withPrintField, withSceneNumberPrint } from "../../model/captions";
import { followedValues } from "../../model/captions";
import { cameraLabel as cameraName, findSetup, sceneMinutes, setFollowedCameras, setSetupValue, setupMinutes, setupOf, shotsOf } from "../../model/setups";
import { renameSetup, setSetupInfo } from "../../model/setupTable";
import * as edits from "../../model/edits";
import { framesOf } from "../../model/frames";
import { itemId, placeOf, rowOf, sceneItems, setupItems } from "../../model/schedule";
import { DayPicker, RemoveButton } from "./DayForms";
import { FrameChips } from "./FrameForm";
import { describeLength, formatEighths, formatPageRange, sceneLength, shotLength } from "../../model/pageLength";
import { shotIdLabel } from "../../model/shotList";
import { choiceEntries, choiceLabel, keyForText, keyForTypedText } from "../../model/registry";
import type { CameraRow, CustomField, LineMark, MarkOwn, Project, Scene, Setup, SetupDefaults, Shot, ShotOwn, TextMark } from "../../model/types";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { onSchedule, useSessionStore, type SetupTab } from "../../stores/sessionStore";
import { ColorField, CommitInput, Field, Footer, FooterButton, Group, Lockable, LockButton, NumberInput, Select, TextInput } from "./parts";
import { RoomFields } from "./RoomFields";

const INDICATORS = ["INT.", "EXT.", "INT./EXT."];
const TIMES = ["DAY", "NIGHT", "DAWN", "DUSK", "MORNING", "EVENING", "LATER", "CONTINUOUS"];

const apply = (edit: edits.Edit) => useProjectStore.getState().apply(edit);
function step(edit: edits.Edit) {
  breakUndoGroup();
  apply(edit);
  breakUndoGroup();
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/* ---------- camera rows ---------- */

/** Print checkboxes for each camera row: one for its name, one for its lenses. */
type RowPrint = {
  prints: (part: "camera" | "lens", index: number) => boolean;
  set: (part: "camera" | "lens", index: number, on: boolean) => void;
  removed: (index: number) => void;
};

function CameraRows({
  cameras,
  print,
  name: showName,
  lens: showLens,
  onChange,
}: {
  cameras: CameraRow[];
  /** Whether camera names and lenses are in use (Settings > Columns). */
  name: boolean;
  lens: boolean;
  print?: RowPrint;
  onChange: (cameras: CameraRow[]) => void;
}) {
  const setRow = (index: number, patch: Partial<CameraRow>) =>
    onChange(cameras.map((camera, i) => (i === index ? { ...camera, ...patch } : camera)));
  const tick = (part: "camera" | "lens", index: number, name: string) =>
    print && (
      <input
        type="checkbox"
        className="pf-camera-tick"
        checked={print.prints(part, index)}
        aria-label={`Print ${part === "camera" ? "camera" : "lenses of"} ${name} in the caption`}
        title={`Print ${part === "camera" ? "this camera" : "these lenses"} in the caption`}
        onChange={(e) => print.set(part, index, e.target.checked)}
      />
    );
  return (
    <div className="pf-cameras">
      {cameras.map((camera, index) => (
        <div className="pf-camera" key={index}>
          {showName && (
            <>
              {tick("camera", index, camera.name || `camera ${index + 1}`)}
              <input
                className="pf-input pf-camera-name"
                aria-label={`Camera ${index + 1} name`}
                placeholder="Cam"
                value={camera.name}
                onChange={(e) => setRow(index, { name: e.target.value })}
              />
            </>
          )}
          {showLens && (
            <>
              {tick("lens", index, camera.name || `camera ${index + 1}`)}
              <TagPicker
                field="lenses"
                values={camera.lenses}
                label={`Lenses of camera ${camera.name || index + 1}`}
                placeholder="Lens…"
                onChange={(lenses) => setRow(index, { lenses })}
              />
            </>
          )}
          <button type="button" className="pf-icon-btn" title="Remove camera" aria-label={`Remove camera ${camera.name || index + 1}`} onClick={() => {
              print?.removed(index);
              onChange(cameras.filter((_, i) => i !== index));
            }}>
            <X size={13} strokeWidth={1.75} />
          </button>
        </div>
      ))}
      <button type="button" className="pf-btn pf-btn-small" onClick={() => onChange([...cameras, { name: "", lenses: [] }])}>
        <Plus size={12} strokeWidth={2} /> Camera
      </button>
    </div>
  );
}

const cameraLabel = (project: Project) => (!fieldOn(project, "camera") ? "Lens" : !fieldOn(project, "lens") ? "Camera" : "Camera and lens");

/* ---------- fields ---------- */

/** The fields both forms draw the same way: what they hold and how they look. */
const FORM_FIELDS = [
  { id: "type", label: "Shot type", inherits: false, list: false, placeholder: "WS, MS, CU…" },
  { id: "angle", label: "Angle", inherits: false, list: false },
  { id: "subject", label: "Subject", inherits: false, list: false, wide: true },
  { id: "cast", label: "Cast", inherits: false, list: true, wide: true },
  { id: "additionalInfo", label: "Additional info", inherits: false, list: false, wide: true },
  { id: "notes", label: "Notes", inherits: false, list: false, wide: true, multiline: true },
  { id: "indicator", label: "INT/EXT", inherits: true, list: false },
  { id: "location", label: "Location", inherits: true, list: false },
  { id: "time", label: "Time of day", inherits: true, list: false },
  { id: "movement", label: "Movement", inherits: true, list: true, wide: true },
  { id: "system", label: "System", inherits: true, list: true, wide: true },
  { id: "fps", label: "FPS", inherits: true, list: false },
  { id: "audio", label: "Audio", inherits: true, list: true, wide: true },
  { id: "sync", label: "Sync", inherits: true, list: false },
  { id: "date", label: "Day", inherits: false, list: false, type: "date" },
  ...EXTRA_FIELDS,
] as const;

type AnyField = (typeof FORM_FIELDS)[number];
/** Fields only the shot has. On a mark's Shot tab each can be that mark's own. */
type MarkField = Extract<AnyField, { inherits: false }>["id"] | "tags" | "setup";
type FormField = { id: AnyField["id"]; label: string; inherits: boolean; list: boolean; wide?: boolean; placeholder?: string; multiline?: boolean; type?: "date" };
type FieldValue = string | string[];

const formField = (id: string): FormField | undefined => FORM_FIELDS.find((f) => f.id === id);
const groupIds = (label: string) => FIELD_GROUPS.find((g) => g.label === label)!.ids;
const hasSuggestions = (id: string): id is SuggestionField => SUGGESTION_FIELDS.some((f) => f.id === id);

/** The input for one field: tags, a text field with a list, or plain text. */
function FieldInput({
  project,
  field: f,
  value,
  onChange,
  onBlur,
}: {
  project: Project;
  field: FormField;
  value: FieldValue | undefined;
  onChange: (value: FieldValue) => void;
  onBlur?: (text: string) => void;
}) {
  if (f.list) return <TagPicker field={f.id as SuggestionField} values={(value as string[] | undefined) ?? []} label={`Add ${f.label}`} onChange={onChange} />;
  return <TextFieldInput project={project} field={f} value={value as string | undefined} onChange={onChange} onBlur={onBlur} />;
}

function TextFieldInput({ project, field: f, value, onChange: write, onBlur: left }: { project: Project; field: FormField; value: string | undefined; onChange: (value: string) => void; onBlur?: (text: string) => void }) {
  const myDefaults = usePrefsStore((s) => s.suggestionDefaults);
  // A field emptied to type something else stays empty meanwhile, even when it would follow the scene now.
  const [emptied, setEmptied] = useState(false);
  const onChange = (next: string) => {
    setEmptied(next === "");
    write(next);
  };
  const onBlur = (next: string) => {
    setEmptied(false);
    left?.(next);
  };
  const { lists } = project.settings;
  const text = emptied ? "" : (value ?? "");
  const common = { label: f.label, placeholder: f.placeholder, multiline: f.multiline, type: f.type };
  // Angle and sync keep a key for their usual values, and show its label.
  if (f.id === "sync")
    return <TextInput {...common} value={choiceLabel("sync", text, lists)} suggestions={choiceEntries("sync", lists).map((e) => e.label)} onChange={(t) => onChange(keyForText("sync", t, lists))} onBlur={onBlur} />;
  if (f.id === "angle")
    return <TextInput {...common} value={choiceLabel("angle", text, lists)} suggestions={suggestionsFor(project, "angle", myDefaults)} onChange={(t) => onChange(keyForTypedText("angle", t, lists))} onBlur={onBlur} />;
  const id: string = f.id;
  const suggestions = id === "indicator" ? INDICATORS : id === "time" ? TIMES : hasSuggestions(id) ? suggestionsFor(project, id, myDefaults) : undefined;
  return (
    <TextInput
      {...common}
      value={text}
      suggestions={suggestions}
      onChange={onChange}
      onBlur={(t) => {
        onBlur(t);
        if (hasSuggestions(id) && remembersTyped(id)) rememberTyped(id, [t]);
      }}
    />
  );
}

/** One of the project's own columns on the shot. */
function CustomInput({ field: f, shot }: { field: CustomField; shot: Shot }) {
  const value = customText(f, shot);
  if (f.kind === "checkbox")
    return (
      <Field label={f.label}>
        <label className="pf-check">
          <input type="checkbox" checked={isChecked(value)} onChange={(e) => step(writeCustom(shot.id, f.id, e.target.checked ? "Yes" : ""))} />
          {value && !isChecked(value) ? value : "Yes"}
        </label>
      </Field>
    );
  return (
    <Field label={f.label} wide={f.kind !== "number"}>
      <TextInput
        label={f.label}
        value={shot.custom?.[f.id] ?? ""}
        suggestions={f.kind === "choice" ? (f.choices ?? []) : undefined}
        onChange={(text) => apply(setCustomText(shot.id, f.id, text))}
        // Tidied once it's finished; a new choice joins the list.
        onBlur={(text) => apply(writeCustom(shot.id, f.id, text))}
      />
    </Field>
  );
}

/* ---------- shot ---------- */

type ShotInspectorProps = {
  project: Project;
  found: edits.FoundShot;
  /** True when shown as the Shot tab of a selected mark. */
  asTab: boolean;
  /**
   * The linked line or note whose Shot tab this is. Its Shot fields then carry
   * a lock: locked follows the shot, unlocked is that one mark's own value.
   */
  mark?: LineMark | TextMark;
  /** The selected mark whose Shot tab this is (any kind): a shot number another shot has relinks it. */
  markId?: string;
};

export function ShotInspector({ project, found, asTab, mark, markId }: ShotInspectorProps) {
  const { scene, shot, sceneIndex, shotIndex } = found;
  const on = (id: string) => fieldOn(project, id);
  const style = project.settings.general.shotIdStyle;
  const sceneNo = sceneNumber(project, sceneIndex);
  const shotNo = shotSuffixes(scene, style)[shotIndex] ?? "";
  const linkId = asTab ? (markId ?? mark?.id) : undefined;
  const lists = project.settings.lists;
  const own = shot.own ?? {};
  const id = captionFieldText(project, found, "shotNumber");
  const length = shotLength(project, shot.id);
  const schedule = useSessionStore(onSchedule);

  const patch = (p: Partial<Shot>) =>
    apply(
      edits.updateShot(shot.id, (current) => {
        const next = { ...current, ...p };
        for (const key of Object.keys(p) as (keyof Shot)[]) {
          const value = next[key];
          if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) delete next[key];
        }
        return next;
      })
    );
  /* On a mark's Shot tab, each Shot field is either the shot's (locked) or that mark's own (unlocked). */
  const markOwn = mark?.own ?? {};
  const isOwn = (key: MarkField) => !!mark && markOwn[key] !== undefined;
  const setMarkOwn = <K extends keyof MarkOwn>(key: K, value: MarkOwn[K] | undefined) => {
    if (!mark) return;
    apply(
      edits.updateMark(mark.id, (m) => {
        if (m.kind !== "line" && m.kind !== "text") return m;
        const next: MarkOwn = { ...m.own };
        if (value === undefined) delete next[key];
        else next[key] = value;
        if (Object.keys(next).length > 0) return { ...m, own: next };
        const { own: _removed, ...rest } = m;
        return rest;
      })
    );
  };
  const setup = setupOf(scene, shot);
  /** The shot's own value of a Shot field. */
  const valueOf = <K extends MarkField>(key: K): MarkOwn[K] =>
    (key === "setup" ? setup?.name : key === "date" ? placeOf(project, shot.id)?.day.date : shot[key as Exclude<K, "setup" | "date">]) as MarkOwn[K];
  /** The value a Shot field shows: the mark's own when unlocked, else the shot's. */
  const shown = <K extends MarkField>(key: K): MarkOwn[K] => (isOwn(key) ? markOwn[key] : valueOf(key));
  /** Writes a Shot field to the mark when unlocked, else to the shot. */
  const write = <K extends MarkField>(key: K, value: NonNullable<MarkOwn[K]>) => {
    if (isOwn(key)) setMarkOwn(key, value);
    else patch({ [key]: value } as Partial<Shot>);
  };
  /** Adds the mark's lock to a Shot field. Without a mark the field is shown as it is. */
  const withMarkLock = (key: MarkField, field: ReactNode) => {
    if (!mark) return field;
    const locked = !isOwn(key);
    const empty = key === "tags" || formField(key)?.list ? [] : "";
    return (
      <Lockable
        locked={locked}
        what={`shot ${id} (editing here changes the shot)`}
        onToggle={() => {
          breakUndoGroup();
          setMarkOwn(key, locked ? (structuredClone(valueOf(key) ?? empty) as MarkOwn[typeof key]) : undefined);
          breakUndoGroup();
        }}
      >
        {field}
      </Lockable>
    );
  };
  /** An unlocked text field left empty goes back to following the shot. */
  const relockMarkIfEmpty = (key: MarkField) => (value: string) => {
    if (value.trim() === "" && isOwn(key)) setMarkOwn(key, undefined);
  };

  /*
   * Caption checkboxes. On a line's or note's Shot tab they are that mark's
   * own (stored where they differ from the shot); on the shot's form they set
   * the shot's default.
   */
  const printShot = withMarkPrint(found, mark?.own).shot;
  const setMarkPrint = (key: string, on: boolean, shotValue: boolean) => {
    if (!mark) return;
    const next = { ...markOwn.print };
    if (on === shotValue) delete next[key];
    else next[key] = on;
    setMarkOwn("print", Object.keys(next).length > 0 ? next : undefined);
  };
  const print = (fieldId: string) => ({
    print: printsField(project, printShot, fieldId),
    onPrintChange: (on: boolean) =>
      mark
        ? setMarkPrint(fieldId, on, printsField(project, shot, fieldId))
        : apply(edits.updateShot(shot.id, (current) => withPrintField(project, current, fieldId, on))),
  });
  const setOwn = <K extends keyof ShotOwn>(field: K, value: ShotOwn[K] | undefined) => apply(edits.setShotOwn(shot.id, field, value));

  /* Fields a shot takes from its setup, or its scene without one. Locked fields stay editable and edit what they follow. */
  const followed = followedValues(scene, shot);
  const isPlace = (field: keyof ShotOwn) => field === "indicator" || field === "location" || field === "time";
  const setFollowed = <K extends keyof ShotOwn>(field: K, value: NonNullable<ShotOwn[K]>) => {
    if (setup && field === "cameras") return apply(setFollowedCameras(shot.id, value as CameraRow[]));
    if (setup && !isPlace(field)) return apply(setSetupValue(setup.id, field as keyof SetupDefaults, value as never));
    apply(
      edits.updateScene(scene.id, (s) => (isPlace(field) ? { ...s, heading: { ...s.heading, [field]: value } } : { ...s, defaults: { ...s.defaults, [field]: value } }))
    );
  };
  const shotValue = <K extends keyof ShotOwn>(field: K): ShotOwn[K] => own[field] ?? followed[field];
  /** Edits the shot's value: its own when unlocked, else its setup's or scene's. */
  const writeShot = <K extends keyof ShotOwn>(field: K, value: NonNullable<ShotOwn[K]>) =>
    own[field] !== undefined ? setOwn(field, value) : setFollowed(field, value);

  /**
   * One inherited field. On a shot the lock is shot vs setup or scene. On a mark's Shot tab
   * the lock is mark vs shot, the same as the Shot group above.
   */
  const inherit = <K extends keyof ShotOwn>(field: K, empty: NonNullable<ShotOwn[K]>) => {
    const toggle = (run: () => void) => () => {
      breakUndoGroup();
      run();
      breakUndoGroup();
    };
    if (mark) {
      const locked = markOwn[field] === undefined;
      return {
        locked,
        what: `shot ${id}`,
        value: (locked ? shotValue(field) : markOwn[field]) as ShotOwn[K],
        set: (value: NonNullable<ShotOwn[K]>) => (locked ? writeShot(field, value) : setMarkOwn(field, value as MarkOwn[K])),
        onToggle: toggle(() => setMarkOwn(field, (locked ? structuredClone(shotValue(field) ?? empty) : undefined) as MarkOwn[K])),
      };
    }
    const locked = own[field] === undefined;
    return {
      locked,
      what: setup && !isPlace(field) ? `setup ${setup.name}` : `scene ${sceneNumber(project, sceneIndex)}`,
      value: shotValue(field),
      set: (value: NonNullable<ShotOwn[K]>) => writeShot(field, value),
      onToggle: toggle(() => setOwn(field, locked ? structuredClone(followed[field] ?? empty) : undefined)),
    };
  };
  const lockOf = (l: { locked: boolean; what: string; onToggle: () => void }) => ({ locked: l.locked, what: l.what, onToggle: l.onToggle });

  /** One field of the form, unless it's turned off. */
  const field = (fieldId: string) => {
    const f = formField(fieldId);
    if (!f || !on(f.id)) return null;
    let control: ReactNode;
    if (f.inherits) {
      const l = inherit(f.id as keyof ShotOwn, (f.list ? [] : "") as never);
      control = (
        <Lockable {...lockOf(l)}>
          <FieldInput
            project={project}
            field={f}
            value={l.value as FieldValue | undefined}
            onChange={(value) => l.set(value as never)}
            // An unlocked field left empty goes back to following.
            onBlur={(text) => text.trim() === "" && !l.locked && l.onToggle()}
          />
        </Lockable>
      );
    } else {
      const key = f.id as MarkField;
      const isDay = key === "date" && !isOwn(key);
      control = withMarkLock(
        key,
        isDay ? (
          <DayPicker project={project} ids={[shot.id]} />
        ) : (
          <FieldInput project={project} field={f} value={shown(key)} onChange={(value) => write(key, value as never)} onBlur={relockMarkIfEmpty(key)} />
        )
      );
    }
    return (
      <Field key={f.id} label={f.label} wide={f.wide} {...print(f.id)}>
        {control}
      </Field>
    );
  };

  const tagLabel = (key: string) => choiceLabel("tags", key, lists);
  const setTags = (labels: string[]) => {
    // The field hands back keys for existing tags and typed text for new ones.
    const known = lists.tags ?? [];
    const added = [...known];
    const keys = labels.map((value) => {
      const hit = added.find((tag) => tag.key === value || tag.label.toLowerCase() === value.toLowerCase());
      if (hit) return hit.key;
      const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
      const tag = { key: `custom:${slug}`, label: value };
      added.push(tag);
      return tag.key;
    });
    if (added.length !== known.length) {
      apply(edits.updateSettings((s) => ({ ...s, lists: { ...s.lists, tags: added } })));
    }
    write("tags", [...new Set(keys)]);
  };

  const deleteShot = async () => {
    if (length.lineCount > 0 && usePrefsStore.getState().confirmDeletes) {
      const message = `Delete shot ${id}? Its ${plural(length.lineCount, "line")} will stay on the script, unlinked.`;
      if (!(await commands.confirm(message, "Delete", true))) return;
    }
    useSessionStore.getState().clearSelection();
    step(edits.deleteShot(shot.id));
  };

  const cameras = inherit("cameras", []);
  const rowPrint = {
    prints: (part: "camera" | "lens", index: number) => cameraRowPrints(project, printShot, part, index),
    set: (part: "camera" | "lens", index: number, on: boolean) =>
      mark
        ? setMarkPrint(`${part}:${index}`, on, cameraRowPrints(project, shot, part, index))
        : apply(edits.updateShot(shot.id, (current) => withCameraRowPrint(project, current, part, index, on))),
    // Rows after a removed one move up, so their checkboxes move with them.
    removed: (index: number) =>
      apply(
        edits.updateShot(shot.id, (current) => {
          if (!current.print) return current;
          const next: Record<string, boolean> = {};
          for (const [key, value] of Object.entries(current.print)) {
            const m = /^(camera|lens):(\d+)$/.exec(key);
            if (!m) next[key] = value;
            else if (Number(m[2]) < index) next[key] = value;
            else if (Number(m[2]) > index) next[`${m[1]}:${Number(m[2]) - 1}`] = value;
          }
          return { ...current, print: next };
        })
      ),
  };

  /** The fields of one group, in the order Settings lists them. Cameras and lenses share a control. */
  const fieldsOf = (label: string) =>
    groupIds(label).map((fieldId) =>
      fieldId === "camera" && (on("camera") || on("lens")) ? (
        <div className={`pf-field pf-wide ${cameras.locked ? "is-locked" : ""}`} key="camera">
          <span className="pf-label">
            {cameraLabel(project)}
            <span className="pf-label-end">
              <LockButton {...lockOf(cameras)} />
            </span>
          </span>
          <CameraRows cameras={cameras.value ?? []} print={rowPrint} lens={on("lens")} name={on("camera")} onChange={cameras.set} />
        </div>
      ) : (
        field(fieldId)
      )
    );
  const section = (name: string, label: string) =>
    groupIds(label).some(on) && (
      <Group name={name} title={label}>
        {fieldsOf(label)}
      </Group>
    );

  /** First on the Schedule tab, and after what the shot is elsewhere. */
  const scheduleGroup = (
    <Group name="shot-schedule" title="Schedule & Notes">
      {field("date")}
      {on("estimatedMinutes") && (
        <Field label="Est. time" hint={setup?.minutes !== undefined ? `Setup ${setup.name} has its own time, which counts instead.` : undefined}>
          <NumberInput label="Estimated time in minutes" value={shot.estimatedMinutes} min={0} max={9999} unit="min" allowEmpty onChange={(estimatedMinutes) => patch({ estimatedMinutes })} />
        </Field>
      )}
      {on("status") && (
        <Field label="Status">
          <Select label="Status" value={shot.status} options={choiceEntries("status", lists).map((e) => ({ value: e.key, label: e.label }))} onChange={(status) => patch({ status })} />
        </Field>
      )}
      {on("priority") && (
        <Field label="Priority">
          <Select label="Priority" value={shot.priority} options={choiceEntries("priority", lists).map((e) => ({ value: e.key, label: e.label }))} onChange={(priority) => patch({ priority })} />
        </Field>
      )}
      {on("setup") && (
        <Field label="Setup" wide {...print("setup")}>
          {withMarkLock(
            "setup",
            isOwn("setup") ? (
              <TextInput label="Setup" value={markOwn.setup ?? ""} onChange={(value) => write("setup", value)} onBlur={relockMarkIfEmpty("setup")} />
            ) : (
              <SetupPicker scene={scene} shots={[shot]} />
            )
          )}
        </Field>
      )}
      {field("notes")}
    </Group>
  );

  return (
    <>
      <div className="pf-scroll pf-fill">
        <div className="pf-shot-top">
          <ColorField color={shot.color} label={`Color of shot ${id}`} onChange={(color) => patch({ color })} />
          {shot.revision && project.settings.revisions?.enabled && (
            <span className="revision-chip" style={{ background: revisionColor(shot.revision) }} title={`Changed in the ${revisionLabel(shot.revision)} revision`} />
          )}
          <div className="pf-caption-preview" style={{ color: shot.color }} title="Caption preview: how this shot's lines are labeled">
            {shotCaption(project, found, mark?.own) || <span className="pf-none">No caption</span>}
          </div>
        </div>

        {schedule && scheduleGroup}
        <Group name="shot" title="Shot" note={mark ? `ticked fields print on this ${mark.kind === "text" ? "note" : "line"}` : "ticked fields print in captions"}>
          <Field
            label="Scene #"
            hint="Type another scene's number to move this shot there."
            print={printsSceneNumber(project, printShot)}
            onPrintChange={(on) =>
              mark
                ? setMarkPrint("sceneNumber", on, printsSceneNumber(project, shot))
                : apply(edits.updateShot(shot.id, (current) => withSceneNumberPrint(project, current, on)))
            }
          >
            <CommitInput label="Scene number" value={sceneNo} auto={scene.number === undefined} onCommit={(text) => commands.renumberShot(shot.id, text || sceneNo, shotNo, linkId)} />
          </Field>
          <Field
            label="Shot #"
            hint={
              linkId
                ? "A free number renumbers this shot (gaps are fine). Another shot's number links this mark to that shot. Leave empty to count on from the shot before."
                : "A free number renumbers this shot (gaps are fine). Another shot's number swaps the two. Leave empty to count on from the shot before."
            }
            {...print("shotNumber")}
          >
            <CommitInput label="Shot number" value={shotNo} auto={shot.number === undefined} onCommit={(text) => commands.renumberShot(shot.id, sceneNo, text, linkId)} />
          </Field>
          {field("type")}
          {field("angle")}
          {field("subject")}
          {field("cast")}
          {on("tags") && (
            <Field label="Tags" wide {...print("tags")}>
              {withMarkLock(
                "tags",
                <TagInput values={shown("tags") ?? []} label="Add Tags" display={tagLabel} suggestions={(lists.tags ?? []).map((t) => t.label)} onChange={setTags} />
              )}
            </Field>
          )}
          {field("additionalInfo")}
        </Group>

        {groupIds("Place and time").some(on) && (
          <Group name="shot-scene" title="Scene" note={`from scene ${sceneNumber(project, sceneIndex)}`}>
            <div className="pf-three pf-wide">{fieldsOf("Place and time")}</div>
          </Group>
        )}

        {section("shot-camera", "Camera")}
        {section("shot-sound", "Sound")}
        {section("shot-departments", "Departments")}

        {!schedule && scheduleGroup}

        {customFields(project).some((f) => on(f.id)) && (
          <Group name="shot-custom" title="Custom columns" note={mark ? `for all of shot ${id}` : undefined}>
            {customFields(project).filter((f) => on(f.id)).map((f) => (
              <CustomInput key={`${shot.id}:${f.id}`} field={f} shot={shot} />
            ))}
          </Group>
        )}

        <Group name="shot-frames" title="Storyboard" note={mark ? `for all of shot ${id}` : undefined}>
          <Field label="Frames" wide>
            <FrameChips project={project} frames={framesOf(project, shot.id)} addTo={shot.id} />
          </Field>
        </Group>

        <p className="pf-summary">{describeLength(length)}</p>
      </div>
      <Footer>
        {asTab ? (
          <FooterButton onClick={() => useSessionStore.getState().select("shot", shot.id)}>Select Shot</FooterButton>
        ) : (
          <FooterButton disabled={length.lineCount === 0} title={length.lineCount === 0 ? "Not on script" : undefined} onClick={() => commands.jumpToShot(shot.id)}>
            {length.lineCount === 0 ? "Not on script" : "Show on script"}
          </FooterButton>
        )}
        {schedule ? (
          <RemoveButton project={project} ids={[shot.id]} />
        ) : (
          <>
            {!asTab && <FooterButton onClick={() => commands.duplicateSelection()}>Duplicate</FooterButton>}
            <FooterButton danger onClick={() => void deleteShot()}>
              Delete shot
            </FooterButton>
          </>
        )}
      </Footer>
    </>
  );
}

/* ---------- values passed down ---------- */

type DefaultFieldsProps = {
  project: Project;
  values: SetupDefaults;
  /** Said beside each section's title. */
  note?: string;
  /** The scene a setup follows where it has no value of its own. */
  follows?: Scene;
  onChange: (key: keyof SetupDefaults, value: FieldValue | CameraRow[]) => void;
};

/** The values a scene or setup gives its shots, in the same sections as the shot's form. */
function DefaultFields({ project, values, note, follows, onChange }: DefaultFieldsProps) {
  const on = (id: string) => fieldOn(project, id);
  /**
   * What a field shows, and its lock when the scene has a value to follow.
   * Unlike a shot's, a locked field here isn't the scene's to edit: typing in it
   * gives the setup its own value.
   */
  const follow = <K extends keyof SetupDefaults>(key: K) => {
    const theirs = follows?.defaults[key];
    if (!follows || !theirs?.length) return { value: values[key] };
    const locked = !values[key]?.length;
    const onToggle = () => {
      breakUndoGroup();
      onChange(key, locked ? structuredClone(theirs) : []);
      breakUndoGroup();
    };
    return { value: locked ? theirs : values[key], lock: { locked, what: `scene ${sceneNumber(project, project.scenes.indexOf(follows))}`, onToggle } };
  };
  const defaultField = (id: string) => {
    if (id === "camera" && (on("camera") || on("lens"))) {
      const { value, lock } = follow("cameras");
      return (
        <div className={`pf-field pf-wide ${lock?.locked ? "is-locked" : ""}`} key={id}>
          <span className="pf-label">
            {cameraLabel(project)}
            {lock && (
              <span className="pf-label-end">
                <LockButton {...lock} />
              </span>
            )}
          </span>
          <CameraRows cameras={value ?? []} name={on("camera")} lens={on("lens")} onChange={(rows) => onChange("cameras", rows)} />
        </div>
      );
    }
    const f = formField(id);
    if (!f?.inherits || !on(id)) return null;
    const key = f.id as keyof SetupDefaults;
    const { value, lock } = follow(key);
    const input = <FieldInput project={project} field={f} value={value as FieldValue | undefined} onChange={(next) => onChange(key, next)} />;
    return (
      <Field key={id} label={f.label} wide={f.wide}>
        {lock ? <Lockable {...lock}>{input}</Lockable> : input}
      </Field>
    );
  };
  return ["Camera", "Sound", "Departments"].map((label) => {
    const fields = groupIds(label).map(defaultField);
    return (
      fields.some(Boolean) && (
        <Group key={label} name={`scene-${label.toLowerCase()}`} title={label} note={note}>
          {fields}
        </Group>
      )
    );
  });
}

/* ---------- setup ---------- */

const SETUP_TABS: { id: SetupTab; label: string; title: string }[] = [
  { id: "setup", label: "Setup", title: "Its name, time, shots and frames" },
  { id: "plan", label: "Floor plan", title: "Its room, page and scale" },
  { id: "values", label: "Shot values", title: "What its shots start with: lens, movement, lighting and so on" },
];

/** Puts shots of one scene in a setup, and one of its cameras when it has several. */
export function SetupPicker({ scene, shots }: { scene: Scene; shots: Shot[] }) {
  const ids = shots.map((shot) => shot.id);
  const linked = new Set(shots.map((shot) => setupOf(scene, shot)?.id ?? ""));
  const value = linked.size === 1 ? [...linked][0]! : "mixed";
  const setup = scene.setups?.find((s) => s.id === value);
  const [only] = shots.length === 1 ? shots : [];
  const cameras = (only && !only.own?.cameras && setup?.defaults.cameras) || [];
  return (
    <div className="pf-setup">
      <Select
        label="Setup"
        value={value}
        options={[
          ...(value === "mixed" ? [{ value: "mixed", label: "Mixed" }] : []),
          { value: "", label: "No setup" },
          ...(scene.setups ?? []).map((s) => ({ value: s.id, label: [s.name, s.description].filter(Boolean).join(" · ") })),
          { value: "new", label: "New setup" },
        ]}
        onChange={(next) => {
          if (next === "new") commands.newSetup(scene.id, ids);
          else if (next !== "mixed") commands.setShotSetup(ids, next || undefined);
        }}
      />
      {only && cameras.length > 1 && (
        <Select
          label="Camera of the setup"
          value={only.setupCamera === undefined ? "" : String(only.setupCamera)}
          options={[{ value: "", label: "All cameras" }, ...cameras.map((camera, i) => ({ value: String(i), label: camera.name ? `Camera ${camera.name}` : cameraName(camera, i) }))]}
          onChange={(next) => commands.setShotCamera(only.id, next === "" ? undefined : Number(next))}
        />
      )}
      {setup && (
        <button type="button" className="pf-btn" title={`Open setup ${setup.name}`} onClick={() => useSessionStore.getState().select("setup", setup.id)}>
          Open
        </button>
      )}
    </div>
  );
}

export function SetupInspector({ project, scene, setup }: { project: Project; scene: Scene; setup: Setup }) {
  const sceneIndex = project.scenes.indexOf(scene);
  const number = sceneNumber(project, sceneIndex);
  const shots = shotsOf(scene, setup.id);
  const others = scene.shots.filter((shot) => shot.setupId !== setup.id);
  const idOf = (shot: Shot) => shotIdLabel(project, sceneIndex, scene.shots.indexOf(shot));
  const minutes = setupMinutes(scene, setup);
  const tab = useSessionStore((s) => s.setupTab);
  const schedule = useSessionStore(onSchedule);
  const lined = shots.find((shot) => shotLength(project, shot.id).lineCount > 0);
  // Part of a setup picked on the schedule is moved and removed on its own.
  const picked = rowOf(project, useSessionStore((s) => s.dayRow));
  const part = schedule && picked?.part && picked.setup === setup ? picked : undefined;
  const items = part ? part.items.map(itemId) : setupItems(scene, setup);
  const time = fieldOn(project, "estimatedMinutes") && (
    <Field label="Est. time" hint="Counts once for the whole setup, in place of its shots' estimates.">
      <NumberInput label="Setup time in minutes" value={setup.minutes} min={0} max={9999} unit="min" allowEmpty onChange={(value) => apply(setSetupInfo(setup.id, "minutes", value))} />
    </Field>
  );
  const day = fieldOn(project, "date") && (
    <Field label="Day">
      <DayPicker project={project} ids={items} />
    </Field>
  );
  return (
    <>
      <div className="pf-tabs" role="tablist" aria-label={`Setup ${setup.name}`}>
        {SETUP_TABS.map(({ id, label, title }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : undefined} title={title} onClick={() => useSessionStore.getState().setSetupTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="pf-scroll pf-fill" key={tab}>
        {tab === "setup" && schedule && (time || day) && (
          <Group name="setup-schedule" title="Schedule" note={part && `${part.shots.length} of its ${shots.length} shots`}>
            {day}
            {time}
          </Group>
        )}
        {tab === "setup" && <Group name="setup" title={`Setup ${setup.name}`} note={`scene ${number}`}>
          <Field label="Name" hint="Each setup of a scene has its own name.">
            <CommitInput
              label="Setup name"
              value={setup.name}
              onCommit={(text) => {
                step(renameSetup(setup.id, text));
                const now = findSetup(useProjectStore.getState().project, setup.id)?.setup.name;
                if (text.trim() && now !== text.trim()) useSessionStore.getState().flashNotice(`Scene ${number} already has a setup ${text.trim()}.`);
              }}
            />
          </Field>
          {!schedule && time}
          {!schedule && day}
          <Field label="Description" wide>
            <TextInput label="Description" multiline value={setup.description ?? ""} placeholder="Master from the hall side…" onChange={(text) => apply(setSetupInfo(setup.id, "description", text))} />
          </Field>
          <Field label="Shots" wide>
            <div className="pf-chips">
              {shots.map((shot) => (
                <span className="pf-chip" key={shot.id}>
                  <button type="button" className="pf-chip-open" title="Open this shot" onClick={() => useSessionStore.getState().select("shot", shot.id)}>
                    {[idOf(shot), shot.type].filter(Boolean).join(" ")}
                  </button>
                  <button type="button" aria-label={`Take ${idOf(shot)} out of this setup`} onClick={() => commands.setShotSetup([shot.id], undefined)}>
                    <X size={11} strokeWidth={2} />
                  </button>
                </span>
              ))}
              {others.length > 0 && (
                <select className="pf-chip-add" aria-label="Add a shot to this setup" value="" onChange={(e) => commands.setShotSetup([e.target.value], setup.id)}>
                  <option value="">Add shot…</option>
                  {others.map((shot) => (
                    <option key={shot.id} value={shot.id}>
                      {[idOf(shot), shot.type, shot.subject, setupOf(scene, shot) ? `(in ${setupOf(scene, shot)!.name})` : ""].filter(Boolean).join(" ")}
                    </option>
                  ))}
                </select>
              )}
              {scene.shots.length === 0 && <span className="pf-none">No shots in this scene yet</span>}
            </div>
          </Field>
          <Field label="Frames" wide>
            <FrameChips project={project} frames={commands.framesOfSetup(project, scene, setup.id)} />
          </Field>
        </Group>}
        {tab === "plan" && <RoomFields project={project} setup={setup} />}
        {tab === "values" && <DefaultFields project={project} values={setup.defaults} follows={scene} onChange={(key, value) => apply(setSetupValue(setup.id, key, value as never))} />}
        <p className="pf-summary">{[plural(shots.length, "shot"), minutes ? `${minutes} min` : ""].filter(Boolean).join(" · ")}</p>
      </div>
      <Footer>
        {schedule ? (
          <>
            <FooterButton disabled={!lined} title={lined ? undefined : "Not on script"} onClick={() => lined && commands.jumpToShot(lined.id)}>
              Show on script
            </FooterButton>
            <RemoveButton project={project} ids={items} />
          </>
        ) : (
          <>
            <FooterButton onClick={() => commands.newShotInSetup(setup.id)}>
              <Plus size={12} strokeWidth={2} /> Shot
            </FooterButton>
            <FooterButton onClick={() => commands.copySetup(setup.id)}>Duplicate</FooterButton>
            <FooterButton danger onClick={() => void commands.removeSetup(setup.id)}>
              Delete setup
            </FooterButton>
          </>
        )}
      </Footer>
    </>
  );
}

/* ---------- scene ---------- */

export function SceneInspector({ project, scene }: { project: Project; scene: Scene }) {
  const sceneIndex = project.scenes.indexOf(scene);
  const number = sceneNumber(project, sceneIndex);
  const length = sceneLength(project, scene.shots.map((shot) => shot.id));
  const minutes = sceneMinutes(scene);
  const schedule = useSessionStore(onSchedule);

  const heading = (patch: Partial<Scene["heading"]>) =>
    apply(edits.updateScene(scene.id, (s) => ({ ...s, heading: { ...s.heading, ...patch } })));
  const setDefault = (key: keyof SetupDefaults, value: FieldValue | CameraRow[]) =>
    apply(
      edits.updateScene(scene.id, (s) => {
        const next = { ...s.defaults, [key]: value };
        // Cameras, movement, system and audio are always there; other empty values are left out.
        if (value.length === 0 && !["cameras", "movement", "system", "audio"].includes(key)) delete next[key];
        return { ...s, defaults: next };
      })
    );

  const deleteScene = async () => {
    const frames = commands.framesIn([scene]);
    if ((length.lineCount > 0 || frames.drawn > 0) && usePrefsStore.getState().confirmDeletes) {
      const its = [plural(scene.shots.length, "shot"), frames.text].filter(Boolean).join(" and ");
      const message = `Delete scene ${number} and its ${its}?${length.lineCount > 0 ? ` Its ${plural(length.lineCount, "line")} will stay on the script, unlinked.` : ""}`;
      if (!(await commands.confirm(message, "Delete", true))) return;
    }
    useSessionStore.getState().clearSelection();
    step(edits.deleteScene(scene.id));
  };

  const summary = [
    plural(scene.shots.length, "shot"),
    plural(length.lineCount, "line"),
    formatPageRange(length.pages),
    length.lineCount > 0 ? `${formatEighths(length.eighths)} pgs` : "",
    minutes > 0 ? `${minutes} min` : "",
  ].filter(Boolean);

  const scheduleGroup = fieldOn(project, "date") && (
    <Group name="scene-schedule" title="Schedule">
      <Field label="Day" hint="Puts all of the scene's shots on a day.">
        <DayPicker project={project} ids={sceneItems(scene)} asScene />
      </Field>
    </Group>
  );

  return (
    <>
      <div className="pf-scroll pf-fill">
        {schedule && scheduleGroup}
        <Group name="scene" title={`Scene ${number}`}>
          <Field label="Scene #" hint="A free number moves the scene there in order (5A, 12…). Another scene's number swaps the two. Leave empty to count on from the scene before.">
            <CommitInput label="Scene number" value={number} auto={scene.number === undefined} onCommit={(text) => commands.renumberScene(scene.id, text)} />
          </Field>
          {scene.shots.some((s) => s.number !== undefined) && (
            <Field label="Shot numbers" hint="Some shots here have typed numbers.">
              <button type="button" className="pf-btn pf-btn-fill" title="Forget typed shot numbers: shots count 1A, 1B… in list order again" onClick={() => commands.renumberShotsInOrder(scene.id)}>
                Fix order
              </button>
            </Field>
          )}
          <Field label="Coverage" hint="Adds the usual shots of a scene, such as a master and singles.">
            <button type="button" className="pf-btn pf-btn-fill" onClick={() => commands.openCoverage(scene.id)}>
              Add coverage…
            </button>
          </Field>
          <div className="pf-three pf-wide">
            <Field label="INT/EXT">
              <TextInput label="INT/EXT" value={scene.heading.indicator} placeholder="INT." suggestions={INDICATORS} onChange={(indicator) => heading({ indicator })} />
            </Field>
            <Field label="Location">
              <TextInput label="Location" value={scene.heading.location} onChange={(location) => heading({ location })} />
            </Field>
            <Field label="Time of day">
              <TextInput label="Time of day" value={scene.heading.time} placeholder="DAY" suggestions={TIMES} onChange={(time) => heading({ time })} />
            </Field>
          </div>
        </Group>
        <DefaultFields project={project} values={scene.defaults} note="shot defaults" onChange={setDefault} />
        {!schedule && scheduleGroup}
        <p className="pf-summary">{summary.join(" · ")}</p>
      </div>
      <Footer>
        {schedule ? (
          <RemoveButton project={project} ids={sceneItems(scene)} />
        ) : (
          <>
            <FooterButton onClick={() => commands.newShot(scene.id)}>
              <Plus size={12} strokeWidth={2} /> Shot
            </FooterButton>
            <FooterButton onClick={() => commands.duplicateSelection()}>Duplicate</FooterButton>
            <FooterButton danger onClick={() => void deleteScene()}>
              Delete scene
            </FooterButton>
          </>
        )}
      </Footer>
    </>
  );
}
