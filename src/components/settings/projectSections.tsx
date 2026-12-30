/** Settings saved in the project: general, shots, suggestions and the script. */
import { ColorInput } from "../ColorInput";
import { FIELD_GROUPS, fieldOn } from "../../model/shotFields";
import { isCustomId } from "../../model/customFields";
import { allColumns, TABLE_COLUMNS } from "../../model/shotTable";
import { CAST_ADDED, castInUse, defaultsFromProject, PROJECT_ONLY, projectOnlyLists, remembersTyped, SUGGESTION_FIELDS, suggestionsFor } from "../../model/suggestions";
import { clearRevisionTags, REVISION_COLORS, revisionColor } from "../../model/revisions";
import {
  BookOpen,
  Clapperboard,
  Columns3,
  FileText,
  Film,
  ListPlus,
} from "lucide-react";
import { CustomColumns } from "./CustomColumns";
import { PatternsField } from "./PatternsField";
import { formatExcelDate } from "../../lib/dateFormat";
import { setName, } from "../../model/edits";
import { setShotIdStyle } from "../../model/numbering";
import { choiceEntries, } from "../../model/registry";
import type { Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { DATE_CODES, } from "./texts";
import { Segmented, NumberField, TagsField, ValueListField, type Section } from "./fields";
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
      control: <input type="text" className="set-wide" value={project.name} onChange={(e) => apply(setName(e.target.value))} />,
    },
    {
      label: "Default color",
      hint: "New lines and shapes start with this color (notes use Note color). New scenes take the next color in the color bar until you choose one here. The color bar sets it too, when nothing is selected.",
      control: (
        <span className="set-color">
          <ColorInput value={s.general.newShotColor} onChange={(color) => setGeneral({ newShotColor: color })} />
          {s.general.newShotColor}
        </span>
      ),
    },
    {
      label: "Date format",
      hint: "Shown in captions and the lined PDF. The shot list CSV always writes YYYY-MM-DD.",
      control: (
        <span className="set-inline">
          <input type="text" className="set-short" value={s.captions.dateFormat} onChange={(e) => setCaptions({ dateFormat: e.target.value })} />
          <span className="set-help" title={DATE_CODES} aria-label={`Date codes: ${DATE_CODES}`}>
            ?
          </span>
          <span className="set-preview">{formatExcelDate("2012-03-14", s.captions.dateFormat) || "—"}</span>
        </span>
      ),
    },
    {
      label: "Clock",
      hint: "How start times and call times are shown. Either can be typed.",
      control: (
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
  ],
});

export const shotsSection = ({ s, set, setGeneral }: SettingsParts): Section => ({
  id: "shots",
  group: "Project",
  title: "Shots",
  icon: <Film {...icon} />,
  rows: [
    {
      label: "Shot IDs",
      hint: "Shots count on in list order unless you type a Shot # (gaps like 1A, 1C are fine). Switching converts typed numbers too.",
      control: (
        <Segmented
          value={s.general.shotIdStyle}
          options={[
            { value: "letter", label: "Letters · 1A, 1B" },
            { value: "decimal", label: "Numbers · 1.1, 1.2" },
          ]}
          onChange={(shotIdStyle) => useProjectStore.getState().apply((p) => setShotIdStyle(p, shotIdStyle))}
        />
      ),
    },
    {
      label: "Script revisions",
      hint: "For scripts that go out in colored revision pages. While on, shots that are added or changed, or whose lines change, get the current revision's color tag. After Update script, only shots whose own text changed get it, not those that moved down the page.",
      control: (
        <label className="set-inline">
          <input
            type="checkbox"
            checked={!!s.revisions?.enabled}
            onChange={(e) => set((p) => ({ ...p, revisions: { current: p.revisions?.current ?? "white", enabled: e.target.checked } }))}
          />
          Track revisions
        </label>
      ),
    },
    ...(s.revisions?.enabled
      ? [
          {
            label: "Current revision",
            control: (
              <span className="set-inline">
                <span className="revision-chip" style={{ background: revisionColor(s.revisions.current) }} />
                <select value={s.revisions.current} onChange={(e) => set((p) => ({ ...p, revisions: { enabled: true, current: e.target.value } }))}>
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
      control: (
        <select value={s.general.newShotStatus ?? "planned"} onChange={(e) => setGeneral({ newShotStatus: e.target.value })}>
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
      control: (
        <select value={s.general.newShotPriority} onChange={(e) => setGeneral({ newShotPriority: e.target.value })}>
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
      control: <TagsField tags={s.lists.tags ?? []} onChange={(tags) => set((p) => ({ ...p, lists: { ...p.lists, tags } }))} />,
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

export const columnsSection = ({ project, prefs, s, set }: SettingsParts): Section => {
  const setOff = (ids: string[]) => set((p) => ({ ...p, fieldsOff: ids }));
  const off = s.fieldsOff ?? [];
  const toggle = (id: string, on: boolean) => setOff(on ? off.filter((f) => f !== id) : [...off, id]);
  // My defaults cover the app's columns; the project's own stay with the project.
  const mine = off.filter((id) => !isCustomId(id));
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  return {
    id: "columns",
    group: "Project",
    title: "Columns",
    icon: <Columns3 {...icon} />,
    intro: "A column turned off here also leaves Properties, captions, exports and imports. What's typed in it is kept and comes back with it. To hide a column in the table only, use the table's Columns menu.",
    rows: [
      ...FIELD_GROUPS.map((group) => ({
        label: group.label,
        hint: group.hint,
        control: (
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
        hint: "Your own columns for this project. They're in the table, Properties, imports and exports.",
        stacked: true,
        control: <CustomColumns project={project} usedBy={(id) => shotsUsing(project, id)} onToggle={toggle} />,
      },
      {
        label: "All columns",
        control: (
          <button type="button" className="dialog-btn" disabled={off.length === 0} onClick={() => setOff([])}>
            Turn all on
          </button>
        ),
      },
      {
        label: "My default columns",
        hint: "New projects start with your default columns.",
        control: (
          <span className="set-inline">
            <button
              type="button"
              className="dialog-btn"
              disabled={same(mine, prefs.fieldsOffDefaults)}
              onClick={() => {
                prefs.setFieldsOffDefaults(mine);
                useSessionStore.getState().flashNotice("Saved: new projects start with these columns.");
              }}
            >
              Save as my defaults
            </button>
            <button type="button" className="dialog-btn" disabled={same(mine, prefs.fieldsOffDefaults)} onClick={() => setOff([...prefs.fieldsOffDefaults, ...off.filter(isCustomId)])}>
              Use my defaults
            </button>
          </span>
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
  rows: [
    ...SUGGESTION_FIELDS.filter((f) => fieldOn(project, f.id === "lenses" ? "lens" : f.id)).map((f) => ({
      label: f.label,
      hint:
        f.id === "cast"
          ? "Everyone in the project, and names you add here. Someone you take out of every shot leaves the list."
          : PROJECT_ONLY.includes(f.id)
          ? "Only for this project. It stays with the project and is never saved as your default."
          : !remembersTyped(f.id)
            ? "Offered in the field's dropdown; you can still type anything."
            : "Offered when you click the field. Values you type there are added here.",
      stacked: true,
      control: (
        <ValueListField
          label={f.label}
          values={suggestionsFor(project, f.id, prefs.suggestionDefaults)}
          onChange={(values) => {
            // Those in the project are on the list by themselves.
            const there = f.id === "cast" ? castInUse(project) : [];
            set((p) => ({ ...p, suggestions: { ...p.suggestions, [f.id === "cast" ? CAST_ADDED : f.id]: values.filter((value) => !there.includes(value)) } }));
          }}
        />
      ),
    })),
    {
      label: "My defaults",
      hint: "New projects start with your default lists. Cast, props and wardrobe are never included.",
      control: (
        <span className="set-inline">
          <button
            type="button"
            className="dialog-btn"
            onClick={() => {
              prefs.setSuggestionDefaults(defaultsFromProject(project, prefs.suggestionDefaults));
              useSessionStore.getState().flashNotice("Saved these lists (all but Cast, Props and Wardrobe) as your defaults.");
            }}
          >
            Save as my defaults
          </button>
          <button
            type="button"
            className="dialog-btn"
            title="Replace this project's lists (all but Cast, Props and Wardrobe) with your defaults"
            onClick={() =>
              set((p) => ({ ...p, suggestions: projectOnlyLists(p) }))
            }
          >
            Use my defaults
          </button>
        </span>
      ),
    },
  ],
});

export const coverageSection = ({ project, prefs }: SettingsParts): Section => ({
  id: "coverage",
  group: "Preferences",
  title: "Coverage patterns",
  icon: <Clapperboard {...icon} />,
  rows: [
    {
      label: "Patterns",
      hint: "The sets of shots Add coverage offers when you right-click a scene. Each shot shows everyone in the scene, each person in turn, or no one.",
      stacked: true,
      control: <PatternsField types={suggestionsFor(project, "type", prefs.suggestionDefaults)} />,
    },
  ],
});

export const scriptDrawingSection = ({ s, setDrawing }: SettingsParts): Section => ({
  id: "script-drawing",
  group: "Project",
  title: "Script & drawing",
  icon: <BookOpen {...icon} />,
  rows: [
    {
      label: "Book spread",
      hint: "Page 1 sits by itself, like a title page. Only book spread uses this.",
      control: (
        <label className="set-check">
          <input
            type="checkbox"
            checked={s.drawing.firstPageAlone}
            onChange={(e) => setDrawing({ firstPageAlone: e.target.checked })}
          />
          First page alone
        </label>
      ),
    },
    {
      label: "Snap angle step",
      hint: "With Snap on, lines, edges and rotation snap to this many degrees. 0 turns Snap off; Shift snaps at 15° when Snap is off.",
      control: <NumberField value={s.drawing.angleSnapDegrees} min={0} max={90} unit="°" onChange={(angleSnapDegrees) => setDrawing({ angleSnapDegrees })} />,
    },
  ],
});
