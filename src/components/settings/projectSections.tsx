/** Settings saved in the project: general, shots, suggestions and the script. */
import { defaultsFromProject, SUGGESTION_FIELDS, suggestionsFor } from "../../model/suggestions";
import { clearRevisionTags, REVISION_COLORS, revisionColor } from "../../model/revisions";
import {
  BookOpen,
  FileText,
  Film,
  ListPlus,
} from "lucide-react";
import { formatExcelDate } from "../../lib/dateFormat";
import { setName, } from "../../model/edits";
import { setShotIdStyle } from "../../model/numbering";
import { clearAutosave } from "../../io/autosave";
import { choiceEntries, } from "../../model/registry";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { DATE_CODES, } from "./texts";
import { Segmented, NumberField, TagsField, ValueListField, type Section } from "./fields";
import type { SettingsParts } from "./useSettingsParts";

const icon = { size: 15, strokeWidth: 1.75 } as const;

export const generalSection = ({ project, apply, prefs, s, setGeneral, setCaptions }: SettingsParts): Section => ({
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
      hint: "New shots, lines and shapes start with this color (notes use Note color). The color bar above Properties sets it too.",
      control: (
        <span className="set-color">
          <input type="color" value={s.general.newShotColor} onChange={(e) => setGeneral({ newShotColor: e.target.value })} />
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
      label: "Autosave",
      hint: "Keeps unsaved work in this browser and offers it back on the next start. Saving to a file is still how you keep a project.",
      control: (
        <span className="set-inline">
          <label className="set-check">
            <input type="checkbox" checked={prefs.autosave} onChange={(e) => prefs.setAutosave(e.target.checked)} />
            Keep unsaved work in this browser
          </label>
          <select
            aria-label="How often"
            value={prefs.autosaveSeconds}
            disabled={!prefs.autosave}
            onChange={(e) => prefs.setAutosaveSeconds(Number(e.target.value))}
          >
            <option value={3}>A few seconds after a change</option>
            <option value={30}>At most every 30 seconds</option>
            <option value={60}>At most every minute</option>
            <option value={300}>At most every 5 minutes</option>
          </select>
          <button type="button" className="dialog-btn" onClick={clearAutosave}>
            Discard saved copy
          </button>
        </span>
      ),
    },
    {
      label: "Restore points",
      hint: "Earlier copies of your work, about every 5 minutes, kept in this browser even after you save. Open one if you need to go back.",
      control: (
        <span className="set-inline">
          <select aria-label="Restore points to keep" value={prefs.restorePoints} onChange={(e) => prefs.setRestorePoints(Number(e.target.value))}>
            <option value={0}>Keep none</option>
            <option value={3}>Keep 3</option>
            <option value={5}>Keep 5</option>
            <option value={10}>Keep 10</option>
          </select>
          <button type="button" className="dialog-btn" onClick={() => useSessionStore.getState().setRestorePointsOpen(true)}>
            Restore an earlier copy…
          </button>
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
      hint: "For scripts that go out in colored revision pages. While on, shots that are added or changed, or whose lines change, get the current revision's color tag.",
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

export const suggestionsSection = ({ project, prefs, set }: SettingsParts): Section => ({
  id: "suggestions",
  group: "Project",
  title: "Suggestions",
  icon: <ListPlus {...icon} />,
  rows: [
    ...SUGGESTION_FIELDS.map((f) => ({
      label: f.label,
      hint:
        f.id === "cast"
          ? "This project's cast. It stays with the project and is never saved as your default."
          : f.single
            ? "Offered in the field's dropdown; you can still type anything."
            : "Offered when you click the field. Values you type there are added here.",
      stacked: true,
      control: (
        <ValueListField
          label={f.label}
          values={suggestionsFor(project, f.id, prefs.suggestionDefaults)}
          onChange={(values) => set((p) => ({ ...p, suggestions: { ...p.suggestions, [f.id]: values } }))}
        />
      ),
    })),
    {
      label: "My defaults",
      hint: "New projects start with your default lists. Cast is never included.",
      control: (
        <span className="set-inline">
          <button
            type="button"
            className="dialog-btn"
            onClick={() => {
              prefs.setSuggestionDefaults(defaultsFromProject(project, prefs.suggestionDefaults));
              useSessionStore.getState().flashNotice("Saved these lists (all but Cast) as your defaults.");
            }}
          >
            Save as my defaults
          </button>
          <button
            type="button"
            className="dialog-btn"
            title="Replace this project's lists (all but Cast) with your defaults"
            onClick={() =>
              set((p) => ({ ...p, suggestions: p.suggestions?.cast ? { cast: p.suggestions.cast } : undefined }))
            }
          >
            Use my defaults
          </button>
        </span>
      ),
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
