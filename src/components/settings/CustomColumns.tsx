/** The project's own columns in Settings: add, rename, change what one holds, turn off or delete. */
import { useState } from "react";
import * as commands from "../../commands";
import { addCustomField, CUSTOM_KINDS, customFields, makeCustomField, nameTaken, removeCustomField, renameCustomField, setCustomChoices, setCustomKind } from "../../model/customFields";
import type { Edit } from "../../model/edits";
import { fieldOn } from "../../model/shotFields";
import type { CustomField, CustomFieldKind, Project } from "../../model/types";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { ValueListField } from "./fields";

function step(edit: Edit) {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

const KindSelect = ({ value, label, onChange }: { value: CustomFieldKind; label: string; onChange: (kind: CustomFieldKind) => void }) => (
  <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value as CustomFieldKind)}>
    {CUSTOM_KINDS.map((k) => (
      <option key={k.id} value={k.id}>
        {k.label}
      </option>
    ))}
  </select>
);

type RowProps = { project: Project; field: CustomField; used: number; onToggle: (on: boolean) => void };

function ColumnRow({ project, field, used, onToggle }: RowProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? field.label;
  const taken = nameTaken(customFields(project), name, field.id);
  const finish = () => {
    setDraft(null);
    if (name.trim() && !taken && name.trim() !== field.label) step(renameCustomField(field.id, name.trim()));
  };
  const remove = async () => {
    const message = `Delete the ${field.label} column? ${used} ${used === 1 ? "shot has" : "shots have"} something in it.`;
    if (used > 0 && usePrefsStore.getState().confirmDeletes && !(await commands.confirm(message, "Delete", true))) return;
    step(removeCustomField(field.id));
  };
  return (
    <div className="set-custom">
      <div className="set-inline">
        <input type="checkbox" aria-label={`Use ${field.label}`} title="In use in this project" checked={fieldOn(project, field.id)} onChange={(e) => onToggle(e.target.checked)} />
        <input
          type="text"
          aria-label={`Name of ${field.label}`}
          value={name}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <KindSelect value={field.kind} label={`What ${field.label} holds`} onChange={(kind) => step(setCustomKind(field.id, kind))} />
        <button type="button" className="dialog-btn" onClick={() => void remove()}>
          Delete
        </button>
        {taken && <small role="alert">Another column has this name.</small>}
      </div>
      {field.kind === "choice" && <ValueListField label={field.label} values={field.choices ?? []} onChange={(choices) => step(setCustomChoices(field.id, choices))} />}
    </div>
  );
}

type Props = { project: Project; usedBy: (id: string) => number; onToggle: (id: string, on: boolean) => void };

export function CustomColumns({ project, usedBy, onToggle }: Props) {
  const fields = customFields(project);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CustomFieldKind>("text");
  const taken = name.trim() !== "" && nameTaken(fields, name);
  const add = () => {
    if (!name.trim() || taken) return;
    step(addCustomField(makeCustomField(fields, name, kind)));
    setName("");
    setKind("text");
  };
  return (
    <div className="set-customs">
      {fields.map((field) => (
        <ColumnRow key={field.id} project={project} field={field} used={usedBy(field.id)} onToggle={(on) => onToggle(field.id, on)} />
      ))}
      <div className="set-inline">
        <input type="text" aria-label="Name of a new column" placeholder="New column name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <KindSelect value={kind} label="What the new column holds" onChange={setKind} />
        <button type="button" className="dialog-btn" disabled={!name.trim() || taken} onClick={add}>
          Add column
        </button>
        {taken && <small role="alert">Another column has this name.</small>}
      </div>
    </div>
  );
}
