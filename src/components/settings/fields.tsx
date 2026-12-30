/** The controls Settings rows are made of. */
import { fromPoints, lengthStep, toPoints, } from "../../lib/units";
import { EndingPicker, FillToggle } from "../properties/EndingPicker";
import { useEffect, useState, type ReactNode } from "react";
import { ensureViewerFontLoaded } from "../../lib/fonts";
import type { Ending, LineDefaults, WaveSide } from "../../model/types";
import { tuneLabel, type TuneField } from "../../lib/strokeGeometry";
import { editStrokeTune, tunePercent } from "../../model/segments";
import { usePrefsStore } from "../../stores/prefsStore";

export type Row = {
  label: string;
  /** The box or button. Given the id its label points to, and the words being searched for. */
  control: (id: string, find: string[]) => ReactNode;
  /** A gray line under the label. */
  hint?: string;
  /** The longer story, opened with the ? beside the label. */
  help?: string;
  /** What else a search finds this by: its choices, and other words for it. */
  words?: string[];
  /** The control goes under the label, over the full width. */
  stacked?: boolean;
  /** A list that is folded away, and how many are in it. */
  count?: number;
};
export type Section = {
  id: string;
  group: "Project" | "Preferences";
  title: string;
  icon: ReactNode;
  /** Said after the title, where it is saved somewhere else than its group. */
  saved?: string;
  /** A line of help under the title. */
  intro?: string;
  rows: Row[];
};

/** A box to tick. Its label ticks it too. */
export const Tick = ({ id, checked, onChange }: { id: string; checked: boolean; onChange: (checked: boolean) => void }) => (
  <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
);

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="set-segmented" role="radiogroup">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={option.value === value ? "on" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function strokeTuneRow(stroke: LineDefaults["stroke"], field: TuneField, onChange: (stroke: LineDefaults["stroke"]) => void): Row {
  const label = tuneLabel(stroke.pattern, field);
  if (field === "side") {
    return {
      label,
      hint: "Which side the wavy strand sits on, looking along the line.",
      control: () => (
        <Segmented
          value={stroke.waveSide ?? "right"}
          options={[
            { value: "left", label: "Left" },
            { value: "right", label: "Right" },
          ]}
          onChange={(waveSide: WaveSide) => onChange(editStrokeTune(stroke, "side", waveSide))}
        />
      ),
    };
  }
  return {
    label,
    hint: tuneHint(field),
    control: (id) => (
      <NumberField
        id={id}
        value={tunePercent(stroke, field)}
        min={25}
        step={5}
        unit="%"
        onChange={(next) => onChange(editStrokeTune(stroke, field, next))}
      />
    ),
  };
}

export function tuneHint(field: TuneField): string {
  if (field === "length") return "Dash or dot size, or the distance from one crest to the next.";
  if (field === "gap") return "Space between the marks or the strands.";
  return "How far the wave or zigzag swings.";
}

/** A number in Settings. Unit "len" is a length stored in points, shown in the chosen unit. */
export function NumberField(props: { id?: string; /** When it has no label of its own. */ label?: string; value: number; min: number; max?: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const u = usePrefsStore((s) => s.lengthUnit);
  if (props.unit !== "len") return <PlainNumberField {...props} />;
  return (
    <PlainNumberField
      id={props.id}
      value={fromPoints(props.value, u)}
      min={fromPoints(props.min, u)}
      max={props.max === undefined ? undefined : fromPoints(props.max, u)}
      step={lengthStep(props.step ?? 1, u)}
      unit={u}
      onChange={(v) => props.onChange(toPoints(v, u))}
    />
  );
}

export function PlainNumberField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  id?: string;
  label?: string;
  value: number;
  min: number;
  /** Leave out for no upper limit. */
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <span className="set-number">
      <input
        id={id}
        aria-label={label}
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.max(min, max === undefined ? n : Math.min(max, n)));
        }}
      />
      {unit && <span className="set-unit">{unit}</span>}
    </span>
  );
}

/** Font, size and bold for captions or notes. */
/** What a caption says, in the font it is printed in. */
export function CaptionPreview({ style, children }: { style: { font: string; bold: boolean }; children: string }) {
  useEffect(() => void ensureViewerFontLoaded(style.font), [style.font]);
  return (
    <span className="set-preview" style={{ fontFamily: style.font, fontWeight: style.bold ? 700 : 400 }}>
      {children}
    </span>
  );
}

export function FontField({
  id,
  style,
  fonts,
  onChange,
}: {
  id: string;
  style: { font: string; sizePt: number; bold: boolean };
  fonts: { value: string; label: string }[];
  onChange: (patch: { font?: string; sizePt?: number; bold?: boolean }) => void;
}) {
  return (
    <span className="set-inline">
      <select id={id} value={style.font} onChange={(e) => onChange({ font: e.target.value })}>
        {!fonts.some((font) => font.value === style.font) && <option value={style.font}>{style.font}</option>}
        {fonts.map((font) => (
          <option key={font.value} value={font.value}>
            {font.label}
          </option>
        ))}
      </select>
      <NumberField label="Font size" value={style.sizePt} min={4} max={96} unit="pt" onChange={(sizePt) => onChange({ sizePt })} />
      <label className="set-check">
        <input type="checkbox" checked={style.bold} onChange={(e) => onChange({ bold: e.target.checked })} />
        Bold
      </label>
    </span>
  );
}

export function EndingField({ value, onChange }: { value: Ending; onChange: (value: Ending) => void }) {
  return (
    <span className="set-inline set-ending">
      <EndingPicker label="Ending shape" value={value} onChange={(type) => onChange({ ...value, type })} />
      <NumberField label="Size of the ending" value={value.sizePct} min={50} step={10} unit="%" onChange={(sizePct) => onChange({ ...value, sizePct })} />
      <FillToggle label="Fill the ending" value={value} onChange={(filled) => onChange({ ...value, filled })} />
    </span>
  );
}

export function TagsField({
  id,
  tags,
  onChange,
}: {
  id: string;
  tags: { key: string; label: string }[];
  onChange: (tags: { key: string; label: string }[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const label = draft.trim();
    setDraft("");
    if (!label || tags.some((tag) => tag.label.toLowerCase() === label.toLowerCase())) return;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
    let key = `custom:${slug}`;
    for (let n = 2; tags.some((tag) => tag.key === key); n += 1) key = `custom:${slug}-${n}`;
    onChange([...tags, { key, label }]);
  };
  return (
    <div className="set-tags">
      {tags.map((tag) => (
        <span className="set-tag" key={tag.key}>
          {tag.label}
          <button type="button" aria-label={`Remove ${tag.label}`} onClick={() => onChange(tags.filter((t) => t.key !== tag.key))}>
            ×
          </button>
        </span>
      ))}
      <input
        id={id}
        placeholder="Add tag…"
        aria-label="Add tag"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
    </div>
  );
}

/** A list of plain values (a field's dropdown): remove with ×, add by typing and Enter. */
export function ValueListField({ id, values, label, onChange }: { id?: string; values: string[]; label: string; onChange: (values: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(";").map((p) => p.trim()).filter(Boolean);
    setDraft("");
    const next = [...values];
    for (const part of parts) if (!next.some((v) => v.toLowerCase() === part.toLowerCase())) next.push(part);
    if (next.length !== values.length) onChange(next);
  };
  return (
    <div className="set-tags">
      {values.map((value) => (
        <span className="set-tag" key={value}>
          {value}
          <button type="button" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((v) => v !== value))}>
            ×
          </button>
        </span>
      ))}
      <input
        id={id}
        placeholder="Add…"
        aria-label={`Add to ${label}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
    </div>
  );
}
