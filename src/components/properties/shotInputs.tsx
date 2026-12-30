/* The inputs of a shot's fields, for the forms of shots, setups and scenes, and for the On set tab. */
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { choiceEntries, choiceLabel, keyForText, keyForTypedText } from "../../model/registry";
import { fieldOn } from "../../model/shotFields";
import { remembersTyped, suggestionsFor, type SuggestionField } from "../../model/suggestions";
import type { CameraRow, Project } from "../../model/types";
import { listsForNew } from "../../model/profiles";
import { usePrefsStore } from "../../stores/prefsStore";
import { rememberTyped, TagPicker } from "./ListFields";
import { TextInput } from "./parts";
import { hasSuggestions, INDICATORS, TIMES, type FieldValue, type FormField } from "./shotFormFields";

/** Print checkboxes for each camera row: one for its name, one for its lenses. */
type RowPrint = {
  prints: (part: "camera" | "lens", index: number) => boolean;
  set: (part: "camera" | "lens", index: number, on: boolean) => void;
  removed: (index: number) => void;
};

export function CameraRows({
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

export const cameraLabel = (project: Project) => (!fieldOn(project, "camera") ? "Lens" : !fieldOn(project, "lens") ? "Camera" : "Camera and lens");

/** The input for one field: tags, a text field with a list, or plain text. */
export function FieldInput({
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
  const myDefaults = usePrefsStore(listsForNew);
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
