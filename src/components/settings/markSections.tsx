/** Settings saved in the project: captions, and how new marks look. */
import {
  ArrowDown,
  ArrowUp,
  List,
  PenLine,
} from "lucide-react";
import { CAPTION_DIVIDERS, customDividerSeed, isCaptionDivider } from "../../model/captions";
import { defaultSettings } from "../../model/defaults";
import { CAPTION_FIELDS, } from "../../model/registry";
import type { CaptionDivider, } from "../../model/types";
import { patternFields, } from "../../lib/strokeGeometry";
import { PatternPicker } from "../properties/PatternPicker";
import { DEFAULT_OUTLINE, } from "./texts";
import { strokeTuneRow, NumberField, FontField, EndingField, type Section } from "./fields";
import type { SettingsParts } from "./useSettingsParts";

const icon = { size: 15, strokeWidth: 1.75 } as const;

export const captionsSection = ({ s, setCaptions, setCaptionStyle, captionFields, moveField, captionPreview, line, fonts }: SettingsParts): Section => ({
  id: "captions",
  group: "Project",
  title: "Captions",
  icon: <List {...icon} />,
  rows: [
    { label: "Preview", control: <span className="set-preview set-preview-mono">{captionPreview}</span> },
    {
      label: "Caption font",
      control: <FontField style={line.caption} fonts={fonts} onChange={setCaptionStyle} />,
    },
    {
      label: "Fields and order",
      hint: "The divider joins that field to the one before it. Parentheses, brackets, braces and quotes wrap the field, so the defaults read 1A-WS Subject (Info). Custom uses … for the value, as in “ (…)”. A shot can still turn a field off for itself.",
      control: (
        <ul className="set-fields">
          {captionFields.map((field, index) => {
            const label = CAPTION_FIELDS.find((f) => f.id === field.id)?.label ?? field.id;
            const chooseDivider = (divider: CaptionDivider) =>
              setCaptions({
                fields: s.captions.fields.map((item) => {
                  if (item.id !== field.id) return item;
                  if (divider !== "custom") {
                    const { dividerText: _removed, ...rest } = item;
                    return { ...rest, divider };
                  }
                  return { ...item, divider, dividerText: item.dividerText ?? customDividerSeed(item.divider) };
                }),
              });
            return (
              <li key={field.id}>
                <label className="set-check">
                  <input
                    type="checkbox"
                    checked={field.print}
                    onChange={(e) =>
                      setCaptions({
                        fields: s.captions.fields.map((f) => (f.id === field.id ? { ...f, print: e.target.checked } : f)),
                      })
                    }
                  />
                  {label}
                </label>
                <select
                  className="set-divider"
                  aria-label={`Divider for ${label}`}
                  title="Joins this field to the previous one. Wrapping choices surround the field."
                  value={field.divider ?? "space"}
                  onChange={(e) => {
                    if (isCaptionDivider(e.target.value)) chooseDivider(e.target.value);
                  }}
                >
                  {CAPTION_DIVIDERS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {field.divider === "custom" && (
                  <input
                    type="text"
                    className="set-divider-text"
                    aria-label={`Custom divider for ${label}`}
                    title="… stands for this field. “ (…)” wraps it, and “-…” joins it with a hyphen."
                    value={field.dividerText ?? ""}
                    maxLength={32}
                    onChange={(e) =>
                      setCaptions({
                        fields: s.captions.fields.map((item) =>
                          item.id === field.id ? { ...item, dividerText: e.target.value } : item
                        ),
                      })
                    }
                  />
                )}
                <button type="button" aria-label={`Move ${label} up`} title="Move up" disabled={index === 0} onClick={() => moveField(field.id, -1)}>
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${label} down`}
                  title="Move down"
                  disabled={index === captionFields.length - 1}
                  onClick={() => moveField(field.id, 1)}
                >
                  <ArrowDown size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      label: "Offset across",
      hint: "How far a caption starts to the right of its line's first point. Negative moves it to the left, beside the line.",
      control: <NumberField value={s.captions.offsetAcrossPt} min={-400} max={400} unit="len" onChange={(offsetAcrossPt) => setCaptions({ offsetAcrossPt })} />,
    },
    {
      label: "Offset up",
      hint: "Negative moves the caption below the line's first point.",
      control: <NumberField value={s.captions.offsetAbovePt} min={-200} max={200} unit="len" onChange={(offsetAbovePt) => setCaptions({ offsetAbovePt })} />,
    },
    {
      label: '"(cont.)" gap',
      hint: "Space between the end of a continued line and its (cont.) caption.",
      control: <NumberField value={s.captions.contGapPt} min={0} max={48} unit="len" onChange={(contGapPt) => setCaptions({ contGapPt })} />,
    },
  ],
});

export const markDefaultsSection = ({ s, set, setDrawing, setLine, setNote, setShape, setOutline, line, note, shape, outline, fonts }: SettingsParts): Section => ({
  id: "mark-defaults",
  group: "Project",
  title: "Mark defaults",
  icon: <PenLine {...icon} />,
  rows: [
    {
      label: "Line pattern",
      control: (
        <PatternPicker
          value={line.stroke.pattern}
          onChange={(pattern) => setLine({ stroke: { ...line.stroke, pattern } })}
        />
      ),
    },
    {
      label: "Line thickness",
      control: <NumberField value={line.stroke.widthPt} min={0.25} max={24} step={0.25} unit="len" onChange={(widthPt) => setLine({ stroke: { ...line.stroke, widthPt } })} />,
    },
    ...patternFields(line.stroke.pattern).map((field) => strokeTuneRow(line.stroke, field, (stroke) => setLine({ stroke }))),
    { label: "Line start", control: <EndingField value={line.start} onChange={(start) => setLine({ start })} /> },
    { label: "Line end", control: <EndingField value={line.end} onChange={(end) => setLine({ end })} /> },
    {
      label: "New lines copy the last line",
      hint: "A new line takes the style of the line drawn before it instead of these defaults.",
      control: (
        <input type="checkbox" checked={s.drawing.newLineCopiesPrevious} onChange={(e) => setDrawing({ newLineCopiesPrevious: e.target.checked })} />
      ),
    },
    {
      label: "Note color",
      control: (
        <span className="set-color">
          <input type="color" value={note.color} onChange={(e) => setNote({ color: e.target.value })} />
          {note.color}
        </span>
      ),
    },
    {
      label: "Note font",
      control: <FontField style={note.style} fonts={fonts} onChange={(patch) => setNote({ style: { ...note.style, ...patch } })} />,
    },
    {
      label: "Shape thickness",
      control: (
        <NumberField
          value={shape.stroke?.widthPt ?? 2}
          min={0.25}
          max={24}
          step={0.25}
          unit="len"
          onChange={(widthPt) => setShape({ stroke: { ...(shape.stroke ?? { pattern: "straight", widthPt: 2 }), widthPt } })}
        />
      ),
    },
    {
      label: "Shape fill",
      hint: "New rectangles, ellipses, polygons and stars start filled at this opacity.",
      control: (
        <span className="set-inline">
          <label className="set-check">
            <input
              type="checkbox"
              checked={!!shape.fill}
              onChange={(e) =>
                e.target.checked
                  ? setShape({ fill: { opacityPct: 25 } })
                  : set((p) => {
                      const { fill: _removed, ...rest } = p.markDefaults.shape;
                      return { ...p, markDefaults: { ...p.markDefaults, shape: rest } };
                    })
              }
            />
            Filled
          </label>
          {shape.fill && (
            <NumberField value={shape.fill.opacityPct} min={0} max={100} step={5} unit="%" onChange={(opacityPct) => setShape({ fill: { opacityPct } })} />
          )}
        </span>
      ),
    },
    {
      label: "Highlight color",
      control: (
        <span className="set-color">
          <input type="color" value={shape.highlightColor ?? "#FFE14D"} onChange={(e) => setShape({ highlightColor: e.target.value })} />
          {shape.highlightColor ?? "#FFE14D"}
        </span>
      ),
    },
    {
      label: "Outline",
      hint: "A halo under new lines, captions, shapes and notes, so they read over the script text. Highlights never get one.",
      control: (
        <span className="set-inline">
          <label className="set-check">
            <input type="checkbox" checked={!!outline} onChange={(e) => setOutline(e.target.checked ? { ...(outline ?? DEFAULT_OUTLINE) } : undefined)} />
            On
          </label>
          {outline && (
            <>
              <span className="set-color">
                <input type="color" value={outline.color} onChange={(e) => setOutline({ ...outline, color: e.target.value })} />
                {outline.color}
              </span>
              <NumberField value={outline.widthPt} min={0.25} max={6} step={0.25} unit="len" onChange={(widthPt) => setOutline({ ...outline, widthPt })} />
            </>
          )}
        </span>
      ),
    },
    {
      label: "Reset",
      control: (
        <button
          type="button"
          className="dialog-btn"
          onClick={() => {
            const d = defaultSettings().markDefaults;
            set((p) => ({ ...p, markDefaults: { ...p.markDefaults, line: d.line, text: d.text, shape: d.shape } }));
          }}
        >
          Reset mark defaults
        </button>
      ),
    },
  ],
});
