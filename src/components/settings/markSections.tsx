/** Settings saved in the project: captions, and how new marks look. */
import { List, PenLine } from "lucide-react";
import { CAPTION_DIVIDERS } from "../../model/captions";
import { defaultSettings } from "../../model/defaults";
import { CAPTION_FIELDS, choiceEntries } from "../../model/registry";
import type { CaptionDivider } from "../../model/types";
import { patternFields } from "../../lib/strokeGeometry";
import { ColorInput } from "../ColorInput";
import { PatternPicker } from "../properties/PatternPicker";
import { CaptionFields } from "./CaptionFields";
import { CaptionPreview, EndingField, FontField, NumberField, strokeTuneRow, Tick, type Section } from "./fields";
import { DEFAULT_OUTLINE } from "./texts";
import type { SettingsParts } from "./useSettingsParts";

const icon = { size: 15, strokeWidth: 1.75 } as const;

const ENDINGS = ["arrow", "cap", "ending"];

export const captionsSection = ({ s, setCaptions, setCaptionStyle, captionFields, captionPreview, line, fonts }: SettingsParts): Section => ({
  id: "captions",
  group: "Project",
  title: "Captions",
  icon: <List {...icon} />,
  rows: [
    { label: "Preview", control: () => <CaptionPreview style={line.caption}>{captionPreview}</CaptionPreview> },
    {
      label: "Caption font",
      words: ["size", "bold", "text", ...fonts.map((font) => font.label)],
      control: (id) => <FontField id={id} style={line.caption} fonts={fonts} onChange={setCaptionStyle} />,
    },
    {
      label: "Fields",
      hint: "What a caption says, in this order. Drag to change it.",
      help: "The choice after the hyphen joins a field to the one before it. Parentheses, brackets, braces and quotes go around the field. With Custom you type it yourself: … stands for the field, as in “ (…)”. A shot can still turn a field on or off for itself.",
      words: ["order", "divider", "separator", ...CAPTION_FIELDS.map((field) => field.label), ...CAPTION_DIVIDERS.map((divider) => divider.label)],
      stacked: true,
      control: () => <CaptionFields all={s.captions.fields} known={captionFields} defaultDivider={s.captions.defaultDivider} onChange={(fields) => setCaptions({ fields })} />,
    },
    {
      label: "Default divider",
      hint: "For a field that isn't in the list, when you add it or a shot turns it on.",
      words: ["separator", ...CAPTION_DIVIDERS.map((divider) => divider.label)],
      control: (id) => (
        <select id={id} value={s.captions.defaultDivider ?? ""} onChange={(e) => setCaptions({ defaultDivider: (e.target.value || undefined) as CaptionDivider | undefined })}>
          <option value="">Each field's usual one</option>
          {CAPTION_DIVIDERS.filter((divider) => divider.id !== "custom").map((divider) => (
            <option key={divider.id} value={divider.id}>
              {divider.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      label: "Offset across",
      hint: "How far right of its line a caption starts. Less than 0 is left of it.",
      words: ["caption position", "horizontal"],
      control: (id) => <NumberField id={id} value={s.captions.offsetAcrossPt} min={-400} max={400} unit="len" onChange={(offsetAcrossPt) => setCaptions({ offsetAcrossPt })} />,
    },
    {
      label: "Offset up",
      hint: "How far above its line a caption is. Less than 0 is below the top of it.",
      words: ["caption position", "vertical"],
      control: (id) => <NumberField id={id} value={s.captions.offsetAbovePt} min={-200} max={200} unit="len" onChange={(offsetAbovePt) => setCaptions({ offsetAbovePt })} />,
    },
    {
      label: '"(cont.)" gap',
      hint: "Space between a continued line and its (cont.).",
      words: ["continued"],
      control: (id) => <NumberField id={id} value={s.captions.contGapPt} min={0} max={48} unit="len" onChange={(contGapPt) => setCaptions({ contGapPt })} />,
    },
  ],
});

export const newMarksSection = ({ s, set, setDrawing, setLine, setNote, setShape, setOutline, line, note, shape, outline, fonts }: SettingsParts): Section => ({
  id: "new-marks",
  group: "Project",
  title: "New lines and notes",
  icon: <PenLine {...icon} />,
  rows: [
    {
      label: "Line pattern",
      words: ["style", "stroke", "mark defaults", ...choiceEntries("pattern", undefined).map((entry) => entry.label)],
      control: () => (
        <PatternPicker
          value={line.stroke.pattern}
          onChange={(pattern) => setLine({ stroke: { ...line.stroke, pattern } })}
        />
      ),
    },
    {
      label: "Line thickness",
      words: ["width", "weight"],
      control: (id) => <NumberField id={id} value={line.stroke.widthPt} min={0.25} max={24} step={0.25} unit="len" onChange={(widthPt) => setLine({ stroke: { ...line.stroke, widthPt } })} />,
    },
    ...patternFields(line.stroke.pattern).map((field) => strokeTuneRow(line.stroke, field, (stroke) => setLine({ stroke }))),
    { label: "Line start", words: ENDINGS, control: () => <EndingField value={line.start} onChange={(start) => setLine({ start })} /> },
    { label: "Line end", words: ENDINGS, control: () => <EndingField value={line.end} onChange={(end) => setLine({ end })} /> },
    {
      label: "Copy the last line",
      hint: "A new line looks like the one drawn before it, instead of like this.",
      words: ["previous"],
      control: (id) => <Tick id={id} checked={s.drawing.newLineCopiesPrevious} onChange={(newLineCopiesPrevious) => setDrawing({ newLineCopiesPrevious })} />,
    },
    {
      label: "Note color",
      words: ["colour", "text"],
      control: () => (
        <span className="set-color">
          <ColorInput value={note.color} onChange={(color) => setNote({ color })} />
          {note.color}
        </span>
      ),
    },
    {
      label: "Note font",
      words: ["size", "bold", "text", ...fonts.map((font) => font.label)],
      control: (id) => <FontField id={id} style={note.style} fonts={fonts} onChange={(patch) => setNote({ style: { ...note.style, ...patch } })} />,
    },
    {
      label: "Shape thickness",
      words: ["width", "weight", "border"],
      control: (id) => (
        <NumberField
          id={id}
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
      hint: "New rectangles, ellipses, polygons and stars start filled.",
      words: ["opacity", "transparent"],
      control: (id) => (
        <span className="set-inline">
            <input
              id={id}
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
          {shape.fill && (
            <NumberField label="Opacity of the fill" value={shape.fill.opacityPct} min={0} max={100} step={5} unit="%" onChange={(opacityPct) => setShape({ fill: { opacityPct } })} />
          )}
        </span>
      ),
    },
    {
      label: "Highlight color",
      words: ["colour", "highlighter"],
      control: () => (
        <span className="set-color">
          <ColorInput value={shape.highlightColor ?? "#FFE14D"} onChange={(color) => setShape({ highlightColor: color })} />
          {shape.highlightColor ?? "#FFE14D"}
        </span>
      ),
    },
    {
      label: "Outline",
      hint: "A halo around new marks, so they read over the script. Highlights never get one.",
      words: ["border", "stroke", "white"],
      control: (id) => (
        <span className="set-inline">
          <Tick id={id} checked={!!outline} onChange={(on) => setOutline(on ? { ...(outline ?? DEFAULT_OUTLINE) } : undefined)} />
          {outline && (
            <>
              <span className="set-color">
                <ColorInput value={outline.color} onChange={(color) => setOutline({ ...outline, color })} />
                {outline.color}
              </span>
              <NumberField label="Thickness of the outline" value={outline.widthPt} min={0.25} max={6} step={0.25} unit="len" onChange={(widthPt) => setOutline({ ...outline, widthPt })} />
            </>
          )}
        </span>
      ),
    },
    {
      label: "Start over",
      hint: "Puts everything in this section back as it came.",
      words: ["reset", "defaults"],
      control: () => (
        <button
          type="button"
          className="dialog-btn"
          onClick={() => {
            set((p) => ({ ...p, markDefaults: defaultSettings().markDefaults }));
          }}
        >
          Reset lines and notes
        </button>
      ),
    },
  ],
});
