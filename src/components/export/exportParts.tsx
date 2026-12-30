/** What the export window's rows are made of: ticks, and the choices of paper, shots, scenes and columns. */
import { sceneNumber } from "../../model/numbering";
import { PAPERS, type PaperId } from "../../model/printLayout";
import { choiceEntries } from "../../model/registry";
import { sceneHeading } from "../../model/shotList";
import type { PageDirection } from "../../model/sheetPdf";
import type { Project } from "../../model/types";
import type { Row } from "../settings/fields";

type Tick = { id: string; label: string; on: boolean; disabled?: boolean; title?: string };

export function Ticks({ items, onTick, grid }: { items: Tick[]; onTick: (id: string, on: boolean) => void; /** In columns, for many. */ grid?: boolean }) {
  return (
    <div className={grid ? "set-columns" : "set-checks"}>
      {items.map(({ id, label, on, disabled, title }) => (
        <label key={id} className="set-check" title={title}>
          <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onTick(id, e.target.checked)} />
          {label}
        </label>
      ))}
    </div>
  );
}

export function Choose<T extends string>({ id, label, value, options, onChange }: { id?: string; /** When it has no label of its own. */ label?: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((one) => (
        <option key={one.value} value={one.value}>
          {one.label}
        </option>
      ))}
    </select>
  );
}

/* ---------- rows ---------- */

export const TURNS: { value: PageDirection; label: string }[] = [
  { value: "auto", label: "Whichever fits best" },
  { value: "landscape", label: "Landscape" },
  { value: "portrait", label: "Portrait" },
];

export const paperRow = (paper: PaperId, onPaper: (paper: PaperId) => void, turn?: PageDirection, onTurn?: (turn: PageDirection) => void, auto = false): Row => ({
  label: "Paper",
  control: (id) => (
    <span className="set-inline">
      <Choose id={id} value={paper} options={PAPERS.map((one) => ({ value: one.id, label: one.label }))} onChange={onPaper} />
      {turn && onTurn && <Choose label="Page direction" value={turn} options={auto ? TURNS : TURNS.slice(1)} onChange={onTurn} />}
    </span>
  ),
});

type Skips = { skipStatus: string[]; skipPriority: string[] };

/** Which statuses and priorities go in: every one but those skipped. */
export const shotRows = (project: Project, value: Skips, onChange: (patch: Partial<Skips>) => void, hint?: string): Row[] =>
  (
    [
      ["Shots", "status", "skipStatus", hint],
      ["Priorities", "priority", "skipPriority", undefined],
    ] as const
  ).map(([label, list, key, says]) => ({
    label,
    hint: says,
    control: () => (
      <Ticks
        items={choiceEntries(list, project.settings.lists).map((one) => ({ id: one.key, label: one.label, on: !value[key].includes(one.key) }))}
        onTick={(one, on) => onChange({ [key]: on ? value[key].filter((k) => k !== one) : [...value[key], one] })}
      />
    ),
  }));

/** Everything, or the ones ticked: null is everything. */
function someRow({ label, all, some, items, value, start, onChange, hint, grid }: { label: string; all: string; some: string; items: Omit<Tick, "on">[]; value: string[] | null; /** Those ticked when choosing begins. */ start: string[]; onChange: (ids: string[] | null) => void; hint?: string; grid?: boolean }): Row {
  return {
    label,
    hint,
    control: (id) => (
      <div className="export-some">
        <Choose id={id} value={value ? "some" : "all"} options={[{ value: "all", label: all }, { value: "some", label: some }]} onChange={(to) => onChange(to === "all" ? null : start)} />
        {value && <Ticks grid={grid} items={items.map((one) => ({ ...one, on: one.disabled || value.includes(one.id) }))} onTick={(one, on) => onChange(items.map((item) => item.id).filter((item) => (item === one ? on : value.includes(item))))} />}
      </div>
    ),
  };
}

export const sceneRow = (project: Project, value: string[] | null, onChange: (sceneIds: string[] | null) => void): Row => {
  // Scenes chosen in another project are not in this one, and print everything.
  const own = value?.some((id) => project.scenes.some((scene) => scene.id === id)) || value?.length === 0 ? value : null;
  const items = project.scenes.map((scene, i) => ({ id: scene.id, label: `${sceneNumber(project, i)}  ${sceneHeading(scene)}` }));
  return someRow({ label: "Scenes", all: "All scenes", some: "Choose scenes…", items, value: own, start: items.map(({ id }) => id), onChange, grid: true });
};

export const columnRow = (asShown: string, columns: { id: string; label: string }[], isFixed: (id: string) => boolean, shown: string[], value: string[] | null, onChange: (columns: string[] | null) => void, hint: string): Row =>
  someRow({ label: "Columns", all: asShown, some: "Choose columns…", items: columns.map(({ id, label }) => ({ id, label, disabled: isFixed(id) })), value, start: shown, onChange, hint, grid: true });
