/** The export window's choices for the lined script, the shot list and the schedule. */
import * as commands from "../../commands";
import { hasSheets, SHEET_KINDS } from "../../model/sheetPdf";
import { dayTitle } from "../../model/schedule";
import { daysToPrint } from "../../model/schedulePdf";
import { dayColumnFixed } from "../../model/scheduleTable";
import { nothingFor } from "../../model/exports";
import type { AddedPages } from "../../model/pdfOptions";
import type { Project } from "../../model/types";
import { NumberField, Segmented, type Row } from "../settings/fields";
import { Choose, columnRow, paperRow, sceneRow, shotRows, Ticks } from "./exportParts";

const FONTS = ["Arial", "Calibri", "Georgia", "Courier New", "Consolas"];

const MARKS = [
  { id: "lines", label: "Lines" },
  { id: "captions", label: "Captions" },
  { id: "notes", label: "Notes" },
  { id: "shapes", label: "Shapes and images" },
  { id: "unlinked", label: "Marks not linked to a shot" },
] as const;

export function linedRows(project: Project): Row[] {
  const options = commands.linedPdfOptions();
  const set = (patch: Partial<typeof options>) => commands.changeExport("linedPdf", patch);
  const added: { id: AddedPages; label: string; none: boolean }[] = [
    { id: "shotList", label: "Shot list", none: !!nothingFor(project, "shotList") },
    { id: "schedule", label: "Schedule", none: !!nothingFor(project, "schedule") },
    ...SHEET_KINDS.map(({ id, label }) => ({ id, label, none: !hasSheets(project, id) })),
  ];
  const adds = added.some(({ id, none }) => !none && options.add.includes(id));
  return [
    ...shotRows(project, options, set, "Which ones go in. Those with their eye off never print."),
    sceneRow(project, options.sceneIds, (sceneIds) => set({ sceneIds })),
    { label: "Marks", control: () => <Ticks items={MARKS.map((one) => ({ ...one, on: options.include[one.id] }))} onTick={(id, on) => set({ include: { ...options.include, [id]: on } })} /> },
    {
      label: "Pages",
      control: (id) => (
        <span className="set-inline">
          <Choose id={id} value={options.pages} options={[{ value: "all", label: "All pages" }, { value: "marked", label: "Only pages with marks" }, { value: "range", label: "Choose pages…" }]} onChange={(pages) => set({ pages })} />
          {options.pages === "range" && <input type="text" className="set-short" aria-label="Which pages" placeholder="2-5, 8" value={options.range} onChange={(e) => set({ range: e.target.value })} />}
        </span>
      ),
    },
    {
      label: "Also in this PDF",
      hint: "Each prints with its own choices, on the left.",
      control: () => (
        <div className="export-some">
          <Ticks
            items={added.map(({ id, label, none }) => ({ id, label, on: !none && options.add.includes(id), disabled: none, title: none ? "There is nothing to print yet" : undefined }))}
            onTick={(id, on) => set({ add: on ? [...options.add, id as AddedPages] : options.add.filter((one) => one !== id) })}
          />
          {adds && <Choose label="Where those pages go" value={options.addAt} options={[{ value: "end", label: "After the script" }, { value: "start", label: "Before the script" }]} onChange={(addAt) => set({ addAt })} />}
        </div>
      ),
    },
  ];
}

export function shotListRows(project: Project): Row[] {
  const options = commands.shotListPdfOptions();
  const set = (patch: Partial<typeof options>) => commands.changeExport("shotListPdf", patch);
  const format: Row = {
    label: "Format",
    hint: options.format === "csv" ? "A spreadsheet with every shot and what is known of it." : undefined,
    control: () => <Segmented value={options.format} options={[{ value: "pdf", label: "PDF" }, { value: "csv", label: "CSV" }]} onChange={(to) => set({ format: to })} />,
  };
  if (options.format === "csv") return [format];
  const byDay = options.groupBy === "date";
  const extras = [
    { id: "checkbox", label: "Tick box for each shot", title: "Ticked for the ones filmed" },
    { id: "colorDot", label: "Shot colors" },
    { id: "wrap", label: "Wrap long text" },
    { id: "titles", label: "Title, date and page numbers" },
    { id: "includeHidden", label: "Shots hidden on the script" },
  ] as const;
  return [
    format,
    columnRow(
      "As the Table shows them",
      commands.shotListPdfColumnChoices().filter(({ id }) => !byDay || id !== "date"),
      (id) => id === "shot",
      commands.shotListPdfColumns(options).map(({ id }) => id),
      options.columns,
      (columns) => set({ columns }),
      "In the Table's order and widths."
    ),
    {
      label: "Group",
      control: (id) => (
        <span className="set-inline">
          <Choose id={id} value={options.groupBy} options={[{ value: "scene", label: "By scene" }, { value: "date", label: "By day" }]} onChange={(groupBy) => set({ groupBy })} />
          <Ticks items={[{ id: "new", label: byDay ? "New page for each day" : "New page for each scene", on: options.newPagePerGroup }]} onTick={(_id, newPagePerGroup) => set({ newPagePerGroup })} />
        </span>
      ),
    },
    { label: "Extras", control: () => <Ticks items={extras.map((one) => ({ ...one, on: options[one.id] }))} onTick={(id, on) => set({ [id]: on })} /> },
    ...shotRows(project, options, set, "Which ones go in."),
    sceneRow(project, options.sceneIds, (sceneIds) => set({ sceneIds })),
    paperRow(options.paper, (paper) => set({ paper }), options.landscape ? "landscape" : "portrait", (turn) => set({ landscape: turn === "landscape" })),
    {
      label: "Scale",
      control: (id) => (
        <span className="set-inline">
          <Choose id={id} value={options.fit ? "fit" : "own"} options={[{ value: "fit", label: "Fit to page width" }, { value: "own", label: "Set a scale…" }]} onChange={(to) => set({ fit: to === "fit" })} />
          {!options.fit && <NumberField label="Scale" value={options.scalePct} min={25} max={300} step={5} unit="%" onChange={(scalePct) => set({ scalePct })} />}
        </span>
      ),
    },
    {
      label: "Text",
      hint: "The size is before scaling.",
      control: (id) => (
        <span className="set-inline">
          <Choose id={id} value={options.font} options={FONTS.map((font) => ({ value: font, label: font }))} onChange={(font) => set({ font })} />
          <NumberField label="Text size" value={options.fontSizePt} min={5} max={24} step={0.5} unit="pt" onChange={(fontSizePt) => set({ fontSizePt })} />
        </span>
      ),
    },
  ];
}

export function scheduleRows(project: Project): Row[] {
  const options = commands.schedulePdfOptions();
  const set = (patch: Partial<typeof options>) => commands.changeExport("schedulePdf", patch);
  const days = daysToPrint(project);
  const extras = [
    { id: "shots", label: "Shots under their setup" },
    { id: "blocks", label: "Time blocks" },
    { id: "colors", label: "Scene colors" },
  ] as const;
  return [
    {
      label: "Days",
      hint: "Each starts a new page.",
      control: (id) => (
        <Choose
          id={id}
          value={days.some(({ day }) => day.id === options.dayId) ? options.dayId! : ""}
          options={[{ value: "", label: "Every day" }, ...days.map(({ day }) => ({ value: day.id, label: dayTitle(project, day) }))]}
          onChange={(day) => set({ dayId: day || null })}
        />
      ),
    },
    columnRow("As the Schedule shows them", commands.schedulePdfColumnChoices(), dayColumnFixed, commands.schedulePdfColumns(options).map(({ id }) => id), options.columns, (columns) => set({ columns }), "In the Schedule's order and widths."),
    { label: "Extras", control: () => <Ticks items={extras.map((one) => ({ ...one, on: options[one.id] }))} onTick={(id, on) => set({ [id]: on })} /> },
    paperRow(options.paper, (paper) => set({ paper }), options.landscape ? "landscape" : "portrait", (turn) => set({ landscape: turn === "landscape" })),
  ];
}
