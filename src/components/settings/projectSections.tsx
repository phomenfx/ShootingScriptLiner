/** Settings saved in the project: general, shots, shooting days, columns and lists. */
import { ColorInput } from "../ColorInput";
import { FIELD_GROUPS, fieldOn } from "../../model/shotFields";
import { allColumns, TABLE_COLUMNS } from "../../model/shotTable";
import { CAST_ADDED, castInUse, PROJECT_ONLY, remembersTyped, SUGGESTION_FIELDS, suggestionsFor } from "../../model/suggestions";
import { clearRevisionTags, REVISION_COLORS, revisionColor } from "../../model/revisions";
import { CalendarDays, Clapperboard, Columns3, FileText, Film, ListPlus } from "lucide-react";
import { CustomColumns } from "./CustomColumns";
import { PatternsField } from "./PatternsField";
import { formatExcelDate } from "../../lib/dateFormat";
import { DEFAULT_COLOR, SWATCHES } from "../../model/colors";
import { BUILT_IN_PATTERNS } from "../../model/coveragePatterns";
import { setName } from "../../model/edits";
import { setShotIdStyle } from "../../model/numbering";
import { choiceEntries } from "../../model/registry";
import type { Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { listsForNew } from "../../model/profiles";
import { DAY_START, LUNCH } from "../../model/schedule";
import { RATINGS } from "../../model/takes";
import { ClockInput } from "../properties/ClockInput";
import { CommitInput } from "../properties/parts";
import { DATE_CODES } from "./texts";
import { Segmented, NumberField, TagsField, Tick, ValueListField, type Section } from "./fields";
import type { SettingsParts } from "./useSettingsParts";

const icon = { size: 15, strokeWidth: 1.75 } as const;

export const generalSection = ({ project, apply, s, setGeneral, setCaptions }: SettingsParts): Section => ({
  id: "general",
  group: "Project",
  title: "General",
  icon: <FileText {...icon} />,
  rows: [
    {
      label: "Project name",
      words: ["title", "film"],
      control: (id) => <input id={id} type="text" className="set-wide" value={project.name} onChange={(e) => apply(setName(e.target.value))} />,
    },
    {
      label: "Date format",
      hint: "In captions and on what you print.",
      help: `${DATE_CODES}\nThe shot list CSV always writes YYYY-MM-DD.`,
      words: ["day", "month", "year"],
      control: (id) => (
        <span className="set-inline">
          <input id={id} type="text" className="set-short" value={s.captions.dateFormat} onChange={(e) => setCaptions({ dateFormat: e.target.value })} />
          <span className="set-preview">{formatExcelDate("2012-03-14", s.captions.dateFormat) || "—"}</span>
        </span>
      ),
    },
    {
      label: "Color for new scenes",
      hint: "Shots and setups follow their scene.",
      words: ["Next in the color bar", "Always one color", "default color", "colour", "swatch"],
      control: (id) => {
        const one = s.general.newShotColor.toLowerCase() !== DEFAULT_COLOR.toLowerCase();
        return (
          <span className="set-inline">
            <select id={id} value={one ? "one" : "next"} onChange={(e) => setGeneral({ newShotColor: e.target.value === "one" ? SWATCHES[1]! : DEFAULT_COLOR })}>
              <option value="next">Next in the color bar</option>
              <option value="one">Always one color</option>
            </select>
            {one && (
              <span className="set-color">
                <ColorInput value={s.general.newShotColor} onChange={(color) => setGeneral({ newShotColor: color })} />
                {s.general.newShotColor}
              </span>
            )}
          </span>
        );
      },
    },
  ],
});

/** Days without their own times and words use these. */
export const daysSection = ({ project, s, setDays, setGeneral }: SettingsParts): Section => ({
  id: "days",
  group: "Project",
  title: "Shoot days",
  icon: <CalendarDays {...icon} />,
  rows: [
    {
      label: "Usual call time",
      hint: "New days start here. Left empty, they start like the day before.",
      words: ["start", "morning", "schedule"],
      control: (id) => (
        <span className="set-inline set-time">
          <ClockInput id={id} project={project} label="Usual call time" value={s.days?.call} usual={DAY_START} onChange={(call) => setDays({ call: call || undefined })} />
        </span>
      ),
    },
    {
      label: "Usual lunch",
      hint: "Used when you add Lunch to a day on the Schedule.",
      words: ["meal", "break", "time block", "schedule"],
      control: (id) => (
        <span className="set-inline set-time">
          <ClockInput id={id} project={project} label="When lunch starts" value={s.days?.lunchAt} usual={LUNCH.at} onChange={(lunchAt) => setDays({ lunchAt: lunchAt || undefined })} />
          <NumberField label="How long lunch is" value={s.days?.lunchMinutes ?? LUNCH.minutes} min={5} max={240} step={5} unit="min" onChange={(lunchMinutes) => setDays({ lunchMinutes })} />
        </span>
      ),
    },
    {
      label: "Clock",
      hint: "Used wherever a time shows. Either can be typed.",
      words: ["2:30 PM", "14:30", "12 hour", "24 hour", "military", "time"],
      control: () => (
        <Segmented
          value={s.general.clock ?? "12"}
          options={[
            { value: "12", label: "2:30 PM" },
            { value: "24", label: "14:30" },
          ]}
          onChange={(clock) => setGeneral({ clock: clock === "24" ? "24" : undefined })}
        />
      ),
    },
    {
      label: "Take ratings",
      hint: "Your words for them, best to worst.",
      words: [...RATINGS.map(({ label }) => label), "on set", "circle"],
      control: () => (
        <span className="set-inline set-ratings">
          {RATINGS.map(({ value, label }) => (
            <CommitInput
              key={value}
              label={`Your word for ${label}`}
              value={s.days?.ratings?.[value] ?? label}
              onCommit={(word) => {
                const { [value]: _before, ...rest } = s.days?.ratings ?? {};
                const ratings = word && word !== label ? { ...rest, [value]: word } : rest;
                setDays({ ratings: Object.keys(ratings).length > 0 ? ratings : undefined });
              }}
            />
          ))}
        </span>
      ),
    },
  ],
});

export const shotsSection = ({ s, set, setGeneral }: SettingsParts): Section => ({
  id: "shots",
  group: "Project",
  title: "Shots",
  icon: <Film {...icon} />,
  rows: [
    {
      label: "Shot numbers",
      hint: "Counted in list order, unless you type one.",
      help: "Gaps like 1A, 1C are fine. Switching changes the numbers you typed too.",
      words: ["Letters", "1A", "1B", "Numbers", "1.1", "1.2", "shot IDs", "naming"],
      control: () => (
        <Segmented
          value={s.general.shotIdStyle}
          options={[
            { value: "letter", label: "Letters, 1A" },
            { value: "decimal", label: "Numbers, 1.1" },
          ]}
          onChange={(shotIdStyle) => useProjectStore.getState().apply((p) => setShotIdStyle(p, shotIdStyle))}
        />
      ),
    },
    {
      label: "Track script revisions",
      hint: "For scripts that go out in colored pages.",
      help: "While on, shots that are added or changed, or whose lines change, get the current revision's color tag. After Update script, only shots whose own text changed get it, not those that moved down the page.",
      words: ["revision", ...REVISION_COLORS.map((r) => r.label)],
      control: (id) => <Tick id={id} checked={!!s.revisions?.enabled} onChange={(enabled) => set((p) => ({ ...p, revisions: { current: p.revisions?.current ?? "white", enabled } }))} />,
    },
    ...(s.revisions?.enabled
      ? [
          {
            label: "Current revision",
            words: REVISION_COLORS.map((r) => r.label),
            control: (id: string) => (
              <span className="set-inline">
                <span className="revision-chip" style={{ background: revisionColor(s.revisions!.current) }} />
                <select id={id} value={s.revisions!.current} onChange={(e) => set((p) => ({ ...p, revisions: { enabled: true, current: e.target.value } }))}>
                  {REVISION_COLORS.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="dialog-btn" onClick={() => useProjectStore.getState().apply(clearRevisionTags)}>
                  Clear all tags
                </button>
              </span>
            ),
          },
        ]
      : []),
    {
      label: "New shot status",
      words: choiceEntries("status", s.lists).map((entry) => entry.label),
      control: (id) => (
        <select id={id} value={s.general.newShotStatus ?? "planned"} onChange={(e) => setGeneral({ newShotStatus: e.target.value })}>
          {choiceEntries("status", s.lists).map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      label: "New shot priority",
      words: choiceEntries("priority", s.lists).map((entry) => entry.label),
      control: (id) => (
        <select id={id} value={s.general.newShotPriority} onChange={(e) => setGeneral({ newShotPriority: e.target.value })}>
          {choiceEntries("priority", s.lists).map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      label: "Shot tags",
      hint: "The tags a shot can have.",
      words: ["labels", ...(s.lists.tags ?? []).map((tag) => tag.label)],
      control: (id) => <TagsField id={id} tags={s.lists.tags ?? []} onChange={(tags) => set((p) => ({ ...p, lists: { ...p.lists, tags } }))} />,
    },
  ],
});

const columnLabel = (id: string) => TABLE_COLUMNS.find((c) => c.id === id)?.label ?? id;

/** How many shots have something typed in a field (their own, or from their scene). */
function shotsUsing(project: Project, id: string): number {
  const column = allColumns(project).find((c) => c.id === id);
  if (!column) return 0;
  return project.scenes.reduce((n, scene) => n + scene.shots.filter((shot) => column.read(project, scene, shot).text).length, 0);
}

export const columnsSection = ({ project, s, set }: SettingsParts): Section => {
  const setOff = (ids: string[]) => set((p) => ({ ...p, fieldsOff: ids }));
  const off = s.fieldsOff ?? [];
  const toggle = (id: string, on: boolean) => setOff(on ? off.filter((f) => f !== id) : [...off, id]);
  return {
    id: "columns",
    group: "Project",
    title: "Columns",
    icon: <Columns3 {...icon} />,
    intro: "A column turned off here leaves Properties, captions, exports and imports too. What you typed in it is kept. To hide one in a table only, use that table's Columns menu.",
    rows: [
      ...FIELD_GROUPS.map((group) => ({
        label: group.label,
        hint: group.hint,
        words: ["field", ...group.ids.map(columnLabel)],
        stacked: true,
        control: () => (
          <span className="set-columns">
            {group.ids.map((id) => {
              const on = fieldOn(project, id);
              const used = on ? 0 : shotsUsing(project, id);
              return (
                <label className="set-check" key={id}>
                  <input type="checkbox" checked={on} onChange={(e) => toggle(id, e.target.checked)} />
                  {columnLabel(id)}
                  {used > 0 && group.label !== "On the script" && (
                    <small title="Kept, and shown again when the column is turned on">
                      {used} {used === 1 ? "shot has" : "shots have"} this
                    </small>
                  )}
                </label>
              );
            })}
          </span>
        ),
      })),
      {
        label: "Custom columns",
        hint: "Your own, for this project. They work like the others.",
        words: ["add", "field", ...(s.customFields ?? []).map((field) => field.label)],
        stacked: true,
        control: () => <CustomColumns project={project} usedBy={(id) => shotsUsing(project, id)} onToggle={toggle} />,
      },
      {
        label: "All columns",
        words: ["fields", "every"],
        control: () => (
          <button type="button" className="dialog-btn" disabled={off.length === 0} onClick={() => setOff([])}>
            Turn all on
          </button>
        ),
      },
    ],
  };
};

export const suggestionsSection = ({ project, prefs, set }: SettingsParts): Section => ({
  id: "suggestions",
  group: "Project",
  title: "Suggestions",
  icon: <ListPlus {...icon} />,
  intro: "What each field offers when you click it. You can always type something else.",
  rows: SUGGESTION_FIELDS.filter((f) => fieldOn(project, f.id === "lenses" ? "lens" : f.id)).map((f) => {
    const values = suggestionsFor(project, f.id, listsForNew(prefs));
    return {
      label: f.label,
      count: values.length,
      words: ["dropdown", "choices", ...values],
      hint:
        f.id === "cast"
          ? "Everyone in the project, and names you add here. Someone you take out of every shot leaves the list."
          : PROJECT_ONLY.includes(f.id)
            ? "Stays with this project. Profiles leave it out."
            : remembersTyped(f.id)
              ? "What you type in the field is added here."
              : undefined,
      control: (id) => (
        <ValueListField
          id={id}
          label={f.label}
          values={values}
          onChange={(next) => {
            // Those in the project are on the list by themselves.
            const there = f.id === "cast" ? castInUse(project) : [];
            set((p) => ({ ...p, suggestions: { ...p.suggestions, [f.id === "cast" ? CAST_ADDED : f.id]: next.filter((value) => !there.includes(value)) } }));
          }}
        />
      ),
    };
  }),
});

export const coverageSection = ({ project, prefs }: SettingsParts): Section => ({
  id: "coverage",
  group: "Project",
  title: "Coverage patterns",
  saved: "This browser",
  icon: <Clapperboard {...icon} />,
  intro: "Sets of shots to add with Add coverage, when you right-click a scene. Kept in this browser, for every project.",
  rows: [
    {
      label: "Patterns",
      hint: "Each shot shows everyone in the scene, each person in turn, or no one.",
      words: ["add coverage", "master", "singles", ...(prefs.coveragePatterns ?? BUILT_IN_PATTERNS).flatMap(({ name, shots }) => [name, ...shots.map((shot) => shot.type)])],
      stacked: true,
      control: () => <PatternsField types={suggestionsFor(project, "type", listsForNew(prefs))} />,
    },
  ],
});
