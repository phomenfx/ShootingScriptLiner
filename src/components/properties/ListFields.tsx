/*
 * Fields with a list to pick from. Clicking one shows its whole list, typing
 * narrows it, and any other text can still be typed. The list is the same for
 * a text field (one value), a field of tags, and a scene heading in the list.
 */
import { X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { updateSettings } from "../../model/edits";
import { remembersTyped, rememberSuggestions, suggestionsFor, type SuggestionField } from "../../model/suggestions";
import { listsForNew } from "../../model/profiles";
import { usePrefsStore } from "../../stores/prefsStore";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type OptionListProps = {
  label: string;
  options: string[];
  /** What has been typed since the list opened. */
  typed: string;
  /** The field's value, highlighted in the list. */
  chosen?: string;
  /** Options flow in rows, for tags. */
  tags?: boolean;
  onPick: (option: string) => void;
};

/** The list under a field: opening it, the arrow keys, and picking. */
export function useOptionList({ label, options, typed, chosen, tags, onPick }: OptionListProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = options.filter((o) => o.toLowerCase().includes(typed.trim().toLowerCase()));
  const showing = open && shown.length > 0;
  const show = (next: boolean) => {
    setOpen(next);
    setActive(-1);
  };
  /** Handles the list's keys. True when the key was used. */
  const onKeyDown = (e: KeyboardEvent): boolean => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return false;
      if (showing) setActive((a) => Math.max(0, Math.min(shown.length - 1, a + (e.key === "ArrowDown" ? 1 : -1))));
      else show(true);
    } else if (e.key === "Enter" && showing && shown[active] !== undefined) onPick(shown[active]);
    else if (e.key === "Escape" && showing) {
      show(false);
    } else return false;
    // The key is used up: a table's cell around the field doesn't act on it too.
    e.stopPropagation();
    e.preventDefault();
    return true;
  };
  return {
    show,
    onKeyDown,
    inputProps: { role: "combobox", "aria-expanded": showing, "aria-controls": showing ? id : undefined, autoComplete: "off" } as const,
    list: showing && (
      <div className={`pf-options${tags ? " is-tags" : ""}`} id={id} role="listbox" aria-label={`${label} suggestions`}>
        {shown.map((option, i) => (
          <button
            type="button"
            role="option"
            key={option}
            tabIndex={-1}
            aria-selected={option === chosen}
            className={`pf-option${i === active ? " is-active" : ""}${option === chosen ? " is-chosen" : ""}`}
            ref={i === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
            // Keep focus in the field.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onPick(option);
            }}
          >
            {option}
          </button>
        ))}
      </div>
    ),
  };
}

type SuggestInputProps = {
  value: string;
  label: string;
  placeholder?: string;
  suggestions: string[];
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
};

/** A text field with a list. */
export function SuggestInput({ value, label, placeholder, suggestions, onChange, onBlur }: SuggestInputProps) {
  // What is being typed, while it differs from the value only by case or a space at the end.
  const [typed, setTyped] = useState<string | null>(null);
  const close = () => {
    setTyped(null);
    list.show(false);
  };
  const list = useOptionList({
    label,
    options: suggestions,
    typed: typed ?? "",
    chosen: value,
    onPick: (option) => {
      onChange(option);
      close();
    },
  });
  return (
    <div className="pf-suggest">
      <input
        className="pf-input"
        type="text"
        aria-label={label}
        {...list.inputProps}
        value={typed !== null && same(typed, value) ? typed : value}
        placeholder={placeholder}
        onFocus={() => list.show(true)}
        onMouseDown={() => list.show(true)}
        onChange={(e) => {
          list.show(true);
          setTyped(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          close();
          onBlur?.(e.target.value);
        }}
        onKeyDown={(e) => {
          if (!list.onKeyDown(e) && e.key === "Enter") close();
        }}
      />
      {list.list}
    </div>
  );
}

type TagInputProps = {
  values: string[];
  label: string;
  placeholder?: string;
  suggestions: string[];
  /** Shown text for a stored value, when they differ (tag keys). */
  display?: (value: string) => string;
  onChange: (values: string[]) => void;
  /** Takes the keyboard at once, with this typed already. */
  typed?: string;
};

/** What ends a tag while typing. */
const BREAK = /[;,]/;

/** A field of tags with a list. Enter, a comma or a semicolon adds one; Backspace on an empty box removes the last. */
export function TagInput({ values, label, placeholder = "Add…", suggestions, display = (v) => v, onChange, typed }: TagInputProps) {
  const [draft, setDraft] = useState(typed ?? "");
  const change = (next: string[]) => {
    breakUndoGroup();
    onChange(next);
    breakUndoGroup();
  };
  const add = (text: string) => {
    setDraft("");
    list.show(true);
    const next = [...values];
    for (const part of text.split(BREAK).map((p) => p.trim())) {
      if (part && !next.some((v) => same(display(v), part))) next.push(suggestions.find((s) => same(s, part)) ?? part);
    }
    if (next.length > values.length) change(next);
  };
  const list = useOptionList({
    label,
    options: suggestions.filter((s) => !values.some((v) => same(display(v), s))),
    typed: draft,
    tags: true,
    onPick: add,
  });
  return (
    <div
      className="pf-chips pf-suggest"
      onMouseDown={(e) => {
        // A click anywhere in the box starts typing.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        e.currentTarget.querySelector("input")?.focus();
      }}
    >
      {values.map((value) => (
        <span className="pf-chip" key={value}>
          {display(value)}
          <button type="button" aria-label={`Remove ${display(value)}`} onClick={() => change(values.filter((v) => v !== value))}>
            <X size={11} strokeWidth={2} />
          </button>
        </span>
      ))}
      <input
        aria-label={label}
        autoFocus={typed !== undefined}
        {...list.inputProps}
        value={draft}
        placeholder={placeholder}
        onFocus={() => list.show(true)}
        onMouseDown={() => list.show(true)}
        onChange={(e) => {
          list.show(true);
          if (BREAK.test(e.target.value)) add(e.target.value);
          else setDraft(e.target.value);
        }}
        onBlur={() => {
          if (draft.trim()) add(draft);
          list.show(false);
        }}
        onKeyDown={(e) => {
          if (list.onKeyDown(e)) return;
          if ((e.key === "Enter" || e.key === "Tab") && draft.trim()) {
            if (e.key === "Enter") e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && draft === "" && values.length > 0) change(values.slice(0, -1));
        }}
      />
      {list.list}
    </div>
  );
}

/** Adds typed values to the project's list for a field. */
export function rememberTyped(field: SuggestionField, values: string[]) {
  if (!remembersTyped(field)) return;
  const { project, apply } = useProjectStore.getState();
  const list = suggestionsFor(project, field, listsForNew(usePrefsStore.getState()));
  if (rememberSuggestions(project.settings, field, list, values) !== project.settings) apply(updateSettings((s) => rememberSuggestions(s, field, list, values)));
}

/** A tag field that uses the project's list for it, and adds new values to that list. */
export function TagPicker({ field, values, onChange, ...rest }: Omit<TagInputProps, "suggestions" | "display"> & { field: SuggestionField }) {
  const project = useProjectStore((s) => s.project);
  const myDefaults = usePrefsStore(listsForNew);
  return (
    <TagInput
      {...rest}
      values={values}
      suggestions={suggestionsFor(project, field, myDefaults)}
      onChange={(next) => {
        rememberTyped(field, next.filter((v) => !values.includes(v)));
        onChange(next);
      }}
    />
  );
}
