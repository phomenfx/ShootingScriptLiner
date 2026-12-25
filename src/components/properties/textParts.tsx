/* Fields for written text: what it says, and how it is written. */
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import { useEffect, useState } from "react";
import { getFontOptions, loadBundledFonts } from "../../lib/fonts";
import type { TextAlign, TextStyle } from "../../model/types";
import { breakUndoGroup } from "../../stores/projectStore";
import { NumberInput, Segmented, Select, TextInput, Toggles } from "./parts";

function useFonts() {
  const [, setReady] = useState(false);
  useEffect(() => void loadBundledFonts().then(() => setReady(true)), []);
  return getFontOptions().map((font) => ({ value: font.value, label: font.label }));
}

/** Font, size and style. The alignment shows for text that has one. */
export function TextStyleFields({ style, onChange }: { style: Omit<TextStyle, "align"> & { align?: TextAlign }; onChange: (patch: Partial<TextStyle>) => void }) {
  const fonts = useFonts();
  return (
    <div className="pf-two">
      <Select label="Font" value={style.font} options={fonts} onChange={(font) => onChange({ font })} />
      <NumberInput label="Font size" name="Size" value={style.sizePt} min={4} max={96} unit="pt" onChange={(sizePt) => sizePt && onChange({ sizePt })} />
      <Toggles
        items={[
          { label: <b>B</b>, title: "Bold", on: style.bold, onChange: (bold) => onChange({ bold }) },
          { label: <i>I</i>, title: "Italic", on: style.italic, onChange: (italic) => onChange({ italic }) },
          { label: <u>U</u>, title: "Underline", on: style.underline, onChange: (underline) => onChange({ underline }) },
        ]}
      />
      {style.align && (
        <Segmented<TextAlign>
          label="Alignment"
          value={style.align}
          options={[
            { value: "left", label: <AlignLeft size={14} />, title: "Align left" },
            { value: "center", label: <AlignCenter size={14} />, title: "Align center" },
            { value: "right", label: <AlignRight size={14} />, title: "Align right" },
          ]}
          onChange={(align) => onChange({ align })}
        />
      )}
    </div>
  );
}

/** Linked shows the shot's caption read-only; Custom is the mark's own text, starting from the caption. */
export function LinkedOrCustom({
  linkedCaption,
  text,
  label,
  source = "the linked shot",
  onChange,
}: {
  /** Undefined when the mark is not linked: then there is only custom text. */
  linkedCaption: string | undefined;
  text: string | undefined;
  label: string;
  /** What the linked caption is built from. */
  source?: string;
  onChange: (text: string | undefined) => void;
}) {
  const custom = text !== undefined || linkedCaption === undefined;
  return (
    <>
      {linkedCaption !== undefined && (
        <Segmented
          label={`${label} source`}
          value={custom ? "custom" : "linked"}
          options={[
            { value: "linked", label: "Linked", title: `Follows ${source}` },
            { value: "custom", label: "Custom", title: "Its own text" },
          ]}
          onChange={(mode) => {
            breakUndoGroup();
            onChange(mode === "custom" ? linkedCaption : undefined);
          }}
        />
      )}
      {custom ? (
        <TextInput grows label={label} value={text ?? ""} placeholder={label} onChange={onChange} />
      ) : (
        <p className="pf-readonly" title={`Built from ${source}`}>
          {linkedCaption || "—"}
        </p>
      )}
    </>
  );
}
