/** What captions say: the fields in use, in order, with what joins each to the one before it. */
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, X } from "lucide-react";
import { addCaptionField, CAPTION_DIVIDERS, customDividerSeed, isCaptionDivider, moveCaptionField } from "../../model/captions";
import { CAPTION_FIELDS } from "../../model/registry";
import { FIELD_GROUPS } from "../../model/shotFields";
import type { CaptionDivider, CaptionField } from "../../model/types";
import { BY_KEYS, DRAG_AFTER, Sorted } from "../scenes/ListDrag";
import { Menu, type MenuEntry } from "../topbar/Menu";

const labelOf = (id: string) => CAPTION_FIELDS.find((field) => field.id === id)?.label ?? id;

/** The only ones that show on the first field: they go around it. */
const AROUND: CaptionDivider[] = ["parens", "brackets", "braces", "quotes", "custom"];

type RowProps = { field: CaptionField; first: boolean; onChange: (field: CaptionField) => void; onRemove: () => void };

function FieldRow({ field, first, onChange, onRemove }: RowProps) {
  const { setNodeRef, transform, transition, attributes, listeners, isDragging } = useSortable({ id: field.id });
  const label = labelOf(field.id);
  const kind = field.divider ?? "space";
  const choose = (divider: CaptionDivider) => {
    const { dividerText, ...rest } = field;
    onChange(divider === "custom" ? { ...rest, divider, dividerText: dividerText ?? customDividerSeed(field.divider) } : { ...rest, divider });
  };
  return (
    <li ref={setNodeRef} className={isDragging ? "is-dragging" : undefined} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <span className="drag-handle" title="Drag to change the order, or press Space and the arrow keys" {...attributes} {...listeners} aria-label={`Move ${label}`}>
        <GripVertical size={13} strokeWidth={1.75} />
      </span>
      <span className="set-field-name">{label}</span>
      <span aria-hidden="true">-</span>
      {/* Nothing comes before the first field, so only what goes around it shows. */}
      <select className="set-divider" aria-label={`Divider for ${label}`} value={first && !AROUND.includes(kind) ? "" : kind} onChange={(e) => choose(isCaptionDivider(e.target.value) ? e.target.value : "space")}>
        {first && <option value="">Comes first</option>}
        {CAPTION_DIVIDERS.filter(({ id }) => !first || AROUND.includes(id)).map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {field.divider === "custom" && (
        <input type="text" className="set-divider-text" aria-label={`Custom divider for ${label}`} value={field.dividerText ?? ""} maxLength={32} onChange={(e) => onChange({ ...field, dividerText: e.target.value })} />
      )}
      <button type="button" className="pf-icon-btn" title="Remove" aria-label={`Remove ${label}`} onClick={onRemove}>
        <X size={13} strokeWidth={1.75} />
      </button>
    </li>
  );
}

type Props = {
  /** Every field the project stores, in order. */
  all: CaptionField[];
  /** Those that aren't turned off in Columns. */
  known: CaptionField[];
  defaultDivider?: CaptionDivider;
  onChange: (fields: CaptionField[]) => void;
};

export function CaptionFields({ all, known, defaultDivider, onChange }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, DRAG_AFTER), useSensor(KeyboardSensor, BY_KEYS));
  const used = known.filter((field) => field.print);
  const change = (id: string, field: CaptionField) => onChange(all.map((one) => (one.id === id ? field : one)));

  const add = (id: string): MenuEntry => ({ label: labelOf(id), onSelect: () => onChange(addCaptionField(all, id, defaultDivider)) });
  const left = new Set(known.filter((field) => !field.print).map((field) => field.id));
  const groups = FIELD_GROUPS.map(({ label, ids }) => ({ label, ids: ids.filter((id) => left.has(id)) })).filter(({ ids }) => ids.length > 0);
  const grouped = new Set(groups.flatMap(({ ids }) => ids));
  const entries: MenuEntry[] = [...[...left].filter((id) => !grouped.has(id)).map(add), ...groups.map(({ label, ids }): MenuEntry => ({ kind: "sub", label, entries: ids.map(add) }))];

  return (
    <div className="set-captions">
      {used.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && onChange(moveCaptionField(all, String(active.id), String(over.id)))}>
          <Sorted ids={used.map((field) => field.id)}>
            <ul className="set-fields">
              {used.map((field, i) => (
                <FieldRow key={field.id} field={field} first={i === 0} onChange={(next) => change(field.id, next)} onRemove={() => change(field.id, { ...field, print: false })} />
              ))}
            </ul>
          </Sorted>
        </DndContext>
      )}
      {entries.length > 0 && <Menu trigger="+ Add field" triggerClassName="dialog-btn" entries={entries} />}
    </div>
  );
}
