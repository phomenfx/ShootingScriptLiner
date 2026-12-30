/** Building blocks shared by every Properties form. */
import { fromPoints, lengthStep, toPoints } from "../../lib/units";
import { ChevronDown, ChevronRight, ChevronUp, Lock, LockOpen } from "lucide-react";
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { usePrefsStore } from "../../stores/prefsStore";
import { breakUndoGroup } from "../../stores/projectStore";
import { ColorInput } from "../ColorInput";
import { SuggestInput } from "./ListFields";

const ICON = { size: 13, strokeWidth: 1.75 } as const;

/* ---------- group ---------- */

type GroupProps = {
  /** Also the key its folded state is remembered under. */
  name: string;
  title: string;
  /** Small text after the title, such as "from scene 2". */
  note?: string;
  /** A group that can be off has its checkbox in the header. */
  enabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
  children: ReactNode;
};

export function Group({ name, title, note, enabled, onEnabledChange, children }: GroupProps) {
  const folded = usePrefsStore((s) => !!s.foldedGroups[name]);
  const setFolded = usePrefsStore((s) => s.setGroupFolded);
  const bodyId = useId();
  return (
    <section className="pf-group">
      <header className="pf-group-head">
        {onEnabledChange && (
          <input
            type="checkbox"
            checked={enabled}
            aria-label={`${title} on`}
            onChange={(e) => onEnabledChange(e.target.checked)}
          />
        )}
        <button
          type="button"
          className="pf-group-title"
          aria-expanded={!folded}
          aria-controls={bodyId}
          onClick={() => setFolded(name, !folded)}
        >
          <span>
            {title}
            {note && <small> · {note}</small>}
          </span>
          {folded ? <ChevronRight {...ICON} /> : <ChevronDown {...ICON} />}
        </button>
      </header>
      {!folded && (
        <div className="pf-group-body" id={bodyId}>
          {children}
        </div>
      )}
    </section>
  );
}

/* ---------- field ---------- */

type FieldProps = {
  label: string;
  /** Explains the field on hover. Forms carry no explanatory text. */
  hint?: string;
  /** Print checkbox beside the label. */
  print?: boolean;
  onPrintChange?: (print: boolean) => void;
  /** Takes the full row instead of half. */
  wide?: boolean;
  children: ReactNode;
};

export function Field({ label, hint, print, onPrintChange, wide, children }: FieldProps) {
  return (
    <div className={`pf-field ${wide ? "pf-wide" : ""}`}>
      <span className="pf-label" title={hint}>
        {onPrintChange && (
          <input
            type="checkbox"
            checked={print}
            title={`Print ${label.toLowerCase()} in the caption`}
            aria-label={`Print ${label.toLowerCase()} in the caption`}
            onChange={(e) => onPrintChange(e.target.checked)}
          />
        )}
        {label}
      </span>
      {children}
    </div>
  );
}

/* ---------- inputs ---------- */

type TextInputProps = {
  value: string;
  label: string;
  placeholder?: string;
  suggestions?: string[];
  multiline?: boolean;
  /** Starts one line tall and grows with what is typed. */
  grows?: boolean;
  type?: "text" | "date" | "time";
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
};

export function TextInput({ value, label, placeholder, suggestions, multiline, grows, type = "text", onChange, onBlur }: TextInputProps) {
  if (multiline || grows) {
    return (
      <textarea
        className={grows ? "pf-input pf-grows" : "pf-input"}
        rows={grows ? 1 : 3}
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onBlur?.(e.target.value)}
      />
    );
  }
  if (suggestions) return <SuggestInput {...{ value, label, placeholder, suggestions, onChange, onBlur }} />;
  return (
    <input
      className="pf-input"
      type={type}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => onBlur?.(e.target.value)}
    />
  );
}

/**
 * A text box that changes nothing until Enter or leaving it, for values whose
 * change moves things around (scene and shot numbers). Escape puts it back. A
 * date applies as soon as its year is typed or it is picked from the calendar.
 */
export function CommitInput({ id, value, label, placeholder, auto, type = "text", onCommit }: { id?: string; value: string; label: string; placeholder?: string; auto?: boolean; type?: "text" | "date"; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    // A counted number typed as it is still commits, so it can be fixed in place.
    if (draft !== null && (draft.trim() !== value || (auto && draft.trim() !== ""))) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <input
      id={id}
      className={`pf-input${auto && draft === null ? " pf-input-auto" : ""}`}
      type={type}
      aria-label={label}
      title={auto ? "Counted from its place in the list. Type a number to set one." : undefined}
      value={draft ?? value}
      placeholder={placeholder}
      onChange={(e) => {
        const whole = type === "date" && /^[1-9]\d{3}-/.test(e.target.value);
        setDraft(whole ? null : e.target.value);
        if (whole) onCommit(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setDraft(null);
          e.stopPropagation();
        }
      }}
    />
  );
}

type NumberInputProps = {
  value: number | undefined;
  label: string;
  min: number;
  /** Leave out for no upper limit. */
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  /** `undefined` when the field is cleared, where the field allows that. */
  onChange: (value: number | undefined) => void;
  allowEmpty?: boolean;
  /** For degrees: going past a full turn starts over. */
  wraps?: boolean;
  /** Written inside the box, before the number. Dragging it sideways changes the number. */
  name?: string;
  title?: string;
};

/** The same field in the unit it is shown in. "len" is a length stored in points, shown in the chosen unit. */
function useShownUnit<P extends NumberInputProps>(props: P): P {
  const u = usePrefsStore((s) => s.lengthUnit);
  if (props.unit !== "len") return props;
  const { value, min, max, step = 1, onChange } = props;
  return {
    ...props,
    unit: u,
    value: value === undefined ? undefined : fromPoints(value, u),
    min: fromPoints(min, u),
    max: max === undefined ? undefined : fromPoints(max, u),
    step: lengthStep(step, u),
    onChange: (v) => onChange(v === undefined ? undefined : toPoints(v, u)),
  };
}

/** Steps a number up or down from where it is now, however fast the steps come. */
function useSteps({ value, min, max, step = 1, wraps, disabled, onChange }: NumberInputProps): (by: number) => void {
  const now = useRef(value ?? min);
  now.current = value ?? min;
  return (by) => {
    if (disabled) return;
    const next = Math.round((now.current + by * step) * 1000) / 1000;
    now.current = wraps ? ((next % 360) + 360) % 360 : Math.max(min, Math.min(max ?? Infinity, next));
    if (now.current !== value) onChange(now.current);
  };
}

/** Dragging a label sideways steps its number, three pixels to a step. */
function dragSteps(e: PointerEvent<HTMLElement>, step: (by: number) => void) {
  if (e.button !== 0) return;
  e.preventDefault();
  breakUndoGroup();
  const label = e.currentTarget;
  const from = e.clientX;
  let done = 0;
  label.setPointerCapture(e.pointerId);
  const move = (ev: globalThis.PointerEvent) => {
    const steps = Math.trunc((ev.clientX - from) / 3);
    if (steps !== done) step(steps - done);
    done = steps;
  };
  label.addEventListener("pointermove", move);
  label.addEventListener("lostpointercapture", () => label.removeEventListener("pointermove", move), { once: true });
}

/** An arrow of a number box. Holding it keeps going. */
function StepButton({ label, up, onStep }: { label: string; up?: boolean; onStep: (by: number) => void }) {
  const latest = useRef(onStep);
  latest.current = onStep;
  const timer = useRef(0);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const by = up ? 1 : -1;
  const Icon = up ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      // The arrow keys do the same in the box, so Tab goes from box to box.
      tabIndex={-1}
      aria-label={`${label} ${up ? "up" : "down"}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        breakUndoGroup();
        const k = e.shiftKey ? 10 : 1;
        latest.current(by * k);
        const again = () => {
          latest.current(by * k);
          timer.current = window.setTimeout(again, 60);
        };
        timer.current = window.setTimeout(again, 350);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // From a screen reader or voice control, which send no pointer events.
      onClick={(e) => e.detail === 0 && latest.current(by)}
    >
      <Icon size={9} strokeWidth={2.5} />
    </button>
  );
}

/**
 * A number with its unit and up and down arrows. Typing is free; the value is
 * applied when it is valid. The arrow keys and scrolling over a picked box step
 * it too, ten at a time with Shift.
 */
export const NumberInput = (props: NumberInputProps) => <NumberBox {...useShownUnit(props)} />;

function NumberBox(props: NumberInputProps) {
  const { value, label, min, max, step = 1, unit, disabled, onChange, allowEmpty, name, title } = props;
  const [draft, setDraft] = useState(value === undefined ? "" : String(value));
  useEffect(() => setDraft(value === undefined ? "" : String(value)), [value]);
  const nudge = useSteps(props);
  const latest = useRef(nudge);
  latest.current = nudge;
  const box = useRef<HTMLSpanElement>(null);
  // React can't keep the panel from scrolling along.
  useEffect(() => {
    const el = box.current;
    const wheel = (e: WheelEvent) => {
      if (!el!.contains(document.activeElement) || e.ctrlKey || (!e.deltaY && !e.deltaX)) return;
      e.preventDefault();
      // With Shift, some systems scroll sideways instead.
      latest.current(-Math.sign(e.deltaY || e.deltaX) * (e.shiftKey ? 10 : 1));
    };
    el?.addEventListener("wheel", wheel, { passive: false });
    return () => el?.removeEventListener("wheel", wheel);
  }, []);
  return (
    <span className="pf-number" ref={box} title={title}>
      {name && (
        <span className="pf-drag" title="Drag sideways to change" onPointerDown={(e) => dragSteps(e, nudge)}>
          {name}
        </span>
      )}
      <input
        type="number"
        aria-label={label}
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value === "") {
            if (allowEmpty) onChange(undefined);
            return;
          }
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= min && (max === undefined || n <= max)) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          nudge((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
        }}
        onBlur={() => setDraft(value === undefined ? "" : String(value))}
      />
      {unit && <span className="pf-unit">{unit}</span>}
      <span className="pf-steps">
        <StepButton label={label} up onStep={nudge} />
        <StepButton label={label} onStep={nudge} />
      </span>
    </span>
  );
}

/**
 * A size or a position on a row of its own: its name, a slider and the number.
 * `top` is where the slider ends; the number can go past it. In a narrow panel
 * the slider goes away and the row is a number box with its name inside.
 */
export function SizeRow({ name, hint, top, ...props }: Omit<NumberInputProps, "name" | "title" | "allowEmpty"> & { name: string; hint?: string; top: number }) {
  const shown = useShownUnit(props);
  const lengthUnit = usePrefsStore((s) => s.lengthUnit);
  const nudge = useSteps(shown);
  const { value = shown.min, min, step, disabled, onChange } = shown;
  return (
    <div className="pf-size" title={hint}>
      <span className="pf-label" onPointerDown={(e) => !(e.currentTarget.parentElement!.querySelector("input[type=range]") as HTMLElement).offsetWidth && dragSteps(e, nudge)}>
        {name}
      </span>
      <input
        type="range"
        aria-label={`${props.label} slider`}
        min={min}
        max={props.unit === "len" ? fromPoints(top, lengthUnit) : top}
        step={step}
        value={value}
        disabled={disabled}
        onPointerDown={breakUndoGroup}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <NumberBox {...shown} />
    </div>
  );
}

export function Select({
  value,
  label,
  options,
  disabled,
  onChange,
}: {
  value: string;
  label: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const known = options.some((option) => option.value === value);
  return (
    <select className="pf-input" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {!known && <option value={value}>{value}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>({
  value,
  label,
  options,
  onChange,
}: {
  value: T;
  label: string;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="pf-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          title={option.title}
          className={option.value === value ? "on" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Toggle buttons such as B / I / U. */
export function Toggles({ items }: { items: { label: ReactNode; title: string; on: boolean; onChange: (on: boolean) => void }[] }) {
  return (
    <div className="pf-segmented">
      {items.map((item) => (
        <button
          key={item.title}
          type="button"
          aria-pressed={item.on}
          title={item.title}
          aria-label={item.title}
          className={item.on ? "on" : undefined}
          onClick={() => item.onChange(!item.on)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- locks and colors ---------- */

/** The lock inside a field that can follow something else (its scene, or its shot's color). */
export function LockButton({ locked, what, onToggle }: { locked: boolean; what: string; onToggle: () => void }) {
  const title = locked ? `Follows ${what}. Click to set its own.` : `Has its own value. Click to follow ${what} again.`;
  return (
    <button type="button" className={`pf-lock ${locked ? "is-locked" : ""}`} title={title} aria-label={title} aria-pressed={locked} onClick={onToggle}>
      {locked ? <Lock {...ICON} /> : <LockOpen {...ICON} />}
    </button>
  );
}

/** Wraps an input with a lock at its right edge. */
export function Lockable({ locked, what, onToggle, children }: { locked: boolean; what: string; onToggle: () => void; children: ReactNode }) {
  return (
    <div className={`pf-lockable ${locked ? "is-locked" : ""}`}>
      {children}
      <LockButton locked={locked} what={what} onToggle={onToggle} />
    </div>
  );
}

/**
 * A color that is either the mark's own or follows its shot. Following shows
 * "Shot" with a lock. Either way the picker opens; while following, it
 * recolors the shot, like other locked fields edit what they follow.
 */
export function ColorField({
  color,
  label,
  follows,
  onChange,
  onFollowChange,
}: {
  color: string;
  label: string;
  /** Undefined when there is nothing to follow (an unlinked mark, or a shot's own color). */
  follows?: boolean;
  onChange: (color: string) => void;
  onFollowChange?: (follows: boolean) => void;
}) {
  return (
    <div className={`pf-color ${follows ? "is-locked" : ""}`}>
      <ColorInput aria-label={label} value={color} title={follows ? "Changes the shot's color" : undefined} onChange={(color) => onChange(color)} />
      <span>{follows ? "Shot" : color.toUpperCase()}</span>
      {follows !== undefined && onFollowChange && (
        <LockButton locked={follows} what="the shot's color" onToggle={() => onFollowChange(!follows)} />
      )}
    </div>
  );
}

/* ---------- footer ---------- */

export function Footer({ children }: { children: ReactNode }) {
  return <footer className="pf-footer">{children}</footer>;
}

export function FooterButton({
  danger,
  disabled,
  title,
  onClick,
  children,
}: {
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={`pf-btn ${danger ? "pf-btn-danger" : ""}`} disabled={disabled} title={title} onClick={onClick}>
      {children}
    </button>
  );
}
