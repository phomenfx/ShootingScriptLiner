/*
 * Rows shared by the forms of everything drawn: lines, text, shapes, pictures
 * and floor plan items. Each form goes in the same order: what it is, its size
 * and position, then its look.
 */
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { shotName } from "../../model/captions";
import { listScenes } from "../../model/shotList";
import type { Outline, Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import * as commands from "../../commands";
import { ColorField, Field, Footer, FooterButton, Group, NumberInput, Select } from "./parts";

/* ---------- what it is ---------- */

/** Picks the shot of one or several marks. `mixed` when they are linked to different ones. */
export function ShotRow({ project, ids, shotId, mixed, label = "Linked shot" }: { project: Project; ids: string[]; shotId: string; mixed?: boolean; label?: string }) {
  const link = (to: string) => {
    if (to === "new") void commands.linkMarksToNewShot(ids);
    else if (to !== "mixed") commands.linkMarksToShot(ids, to);
  };
  const options = [
    ...(mixed ? [{ value: "mixed", label: "Several shots" }] : []),
    { value: "new", label: "New shot" },
    { value: "", label: "Not linked" },
    ...listScenes(project).flatMap((l) =>
      l.shots.map((item) => ({
        value: item.shot.id,
        label: shotName(project, { scene: l.scene, shot: item.shot, sceneIndex: l.sceneIndex, shotIndex: item.shotIndex }),
      }))
    ),
  ];
  return (
    <Field label="Shot">
      <div className="pf-link">
        <Select label={label} value={mixed ? "mixed" : shotId} options={options} onChange={link} />
        {(mixed || shotId) && (
          <button type="button" className="pf-icon-btn" title="Unlink" aria-label="Unlink from shot" onClick={() => link("")}>
            <X size={13} strokeWidth={1.75} />
          </button>
        )}
      </div>
    </Field>
  );
}

/** Things to pick from, all laid out with a drawing of each. */
export function PickList({ label, value, options, tall, onChange }: { label: string; value: string; options: { value: string; label: string; drawing: ReactNode }[]; tall?: boolean; onChange: (value: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Shows what is picked, without moving the panel.
    const picked = list.current?.querySelector<HTMLElement>("[aria-selected=true]");
    if (picked) list.current!.scrollTop = picked.offsetTop - list.current!.offsetTop - picked.offsetHeight * 1.5;
  }, []);
  return (
    <div className={tall ? "pf-patterns is-tall" : "pf-patterns"} role="listbox" aria-label={label} ref={list}>
      {options.map((one) => (
        <button key={one.value} type="button" role="option" className="pf-pattern" aria-selected={one.value === value} onClick={() => onChange(one.value)}>
          {one.drawing}
          <span>{one.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- size and position ---------- */

/** Holds the SizeRows. They sit two to a row when the panel is narrow. */
export const SizeGroup = ({ children }: { children: ReactNode }) => (
  <Group name="size" title="Size and position">
    <div className="pf-sizes">{children}</div>
  </Group>
);

/* ---------- look ---------- */

type LookRowProps = {
  name: string;
  hint?: string;
  /** With a checkbox before its name, for a look that can be off. */
  on?: boolean;
  onToggle?: (on: boolean) => void;
  /** What there is to change: a color, then a number. */
  children?: ReactNode;
};

/** One line of Look: what it is about, its color and its number. */
export function LookRow({ name, hint, on, onToggle, children }: LookRowProps) {
  const Name = onToggle ? "label" : "span";
  return (
    <div className="pf-look">
      <Name className="pf-label" title={hint}>
        {onToggle && <input type="checkbox" checked={!!on} onChange={(e) => onToggle(e.target.checked)} />}
        {name}
      </Name>
      {(!onToggle || on) && children}
    </div>
  );
}

/** A thickness in Look, in points or the unit picked in Settings. */
export const Thickness = ({ label, value, max, onChange }: { label: string; value: number; max?: number; onChange: (widthPt: number) => void }) => (
  <NumberInput label={label} title={label} value={value} min={0.25} max={max} step={0.25} unit="len" onChange={(widthPt) => widthPt && onChange(widthPt)} />
);

export const Opacity = ({ label, value, onChange }: { label: string; value: number; onChange: (opacityPct: number) => void }) => (
  <NumberInput label={label} title={label} value={value} min={0} max={100} step={5} unit="%" onChange={(opacityPct) => opacityPct !== undefined && onChange(opacityPct)} />
);

/** A white halo reads well on a script page. */
const DEFAULT_OUTLINE: Outline = { color: "#FFFFFF", widthPt: 1.5 };

/** The outline around something. Turning it on starts from the project's own (Settings > New lines and notes), or white. */
export function OutlineRow({ name = "Outline", value, onChange }: { name?: string; value: Outline | undefined; onChange: (outline: Outline | undefined) => void }) {
  const usual = useProjectStore((s) => s.project.settings.markDefaults.shape.outline ?? s.project.settings.markDefaults.line.outline ?? DEFAULT_OUTLINE);
  return (
    <LookRow name={name} on={!!value} onToggle={(on) => onChange(on ? { ...usual } : undefined)}>
      {value && (
        <>
          <ColorField label={`${name} color`} color={value.color} onChange={(color) => onChange({ ...value, color })} />
          <Thickness label={`${name} width`} max={6} value={value.widthPt} onChange={(widthPt) => onChange({ ...value, widthPt })} />
        </>
      )}
    </LookRow>
  );
}

/* ---------- buttons under the form ---------- */

/** `setDefault` says what "Set as default" does. Without it there is no such button. */
export function MarkFooter({ setDefault }: { setDefault?: string }) {
  return (
    <Footer>
      {setDefault && (
        <FooterButton title={setDefault} onClick={commands.setSelectionAsDefault}>
          Set as default
        </FooterButton>
      )}
      <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
      <FooterButton danger onClick={commands.deleteSelection}>
        Delete
      </FooterButton>
    </Footer>
  );
}
