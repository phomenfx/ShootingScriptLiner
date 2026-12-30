/** The export window's choices for the storyboard, setups, gear list, takes and day report. */
import type { ExportExtra } from "../../commands";
import * as commands from "../../commands";
import { FRAMES_PER_PAGE, hasSheets, SHEET_KINDS, type SheetKind } from "../../model/sheetPdf";
import { reportDays } from "../../model/takeExports";
import type { Project } from "../../model/types";
import { Segmented, type Row } from "../settings/fields";
import { Choose, paperRow, sceneRow, Ticks } from "./exportParts";

type Extra = { value: ExportExtra; set: (patch: Partial<ExportExtra>) => void };

const options = () => commands.sheetPdfOptions();
const set = (patch: Partial<ReturnType<typeof options>>) => commands.changeExport("sheetPdf", patch);

const paper = (kind: SheetKind): Row =>
  paperRow(options().paper, (to) => set({ paper: to }), options().direction[kind], (turn) => set({ direction: { ...options().direction, [kind]: turn } }), kind === "storyboard");

const also = (project: Project, kind: SheetKind, extra: Extra): Row => ({
  label: "Also in this PDF",
  hint: "Each prints with its own choices, on the left.",
  control: () => (
    <Ticks
      items={SHEET_KINDS.filter(({ id }) => id !== kind).map(({ id, label }) => {
        const there = hasSheets(project, id);
        return { id, label, on: there && extra.value.also.includes(id), disabled: !there, title: there ? undefined : "There is nothing to print yet" };
      })}
      onTick={(id, on) => extra.set({ also: on ? [...extra.value.also, id as SheetKind] : extra.value.also.filter((one) => one !== id) })}
    />
  ),
});

const scenes = (project: Project): Row => sceneRow(project, options().sceneIds, (sceneIds) => set({ sceneIds }));

export function storyboardRows(project: Project, extra: Extra): Row[] {
  const { framesPerPage, sceneOnNewPage, boards } = options();
  return [
    scenes(project),
    {
      label: "Frames on a page",
      hint: "What is written under them is chosen in Under frames, on the Storyboards tab.",
      control: (id) => <Choose id={id} value={String(framesPerPage)} options={FRAMES_PER_PAGE.map((n) => ({ value: String(n), label: String(n) }))} onChange={(n) => set({ framesPerPage: Number(n) as typeof framesPerPage })} />,
    },
    {
      label: "Extras",
      control: () => (
        <Ticks
          items={[{ id: "sceneOnNewPage", label: "New page for each scene", on: sceneOnNewPage }, ...(project.boards?.length ? [{ id: "boards", label: "Board PDFs, after the frames", on: boards }] : [])]}
          onTick={(id, on) => set({ [id]: on })}
        />
      ),
    },
    paper("storyboard"),
    also(project, "storyboard", extra),
  ];
}

export function setupRows(project: Project, extra: Extra): Row[] {
  const { setupsAs, setupOrder, sizes, rooms } = options();
  const as: Row = {
    label: "Print",
    hint: { sheets: "A page for each setup, with its floor plan.", table: "The setups as the Table shows them.", csv: "The same table, as a spreadsheet." }[setupsAs],
    control: () => <Segmented value={setupsAs} options={[{ value: "sheets", label: "Sheets" }, { value: "table", label: "Table" }, { value: "csv", label: "Table CSV" }]} onChange={(to) => set({ setupsAs: to })} />,
  };
  if (setupsAs === "csv") return [as];
  const kind = setupsAs === "table" ? "setupTable" : "setups";
  return [
    as,
    { label: "Order", control: (id) => <Choose id={id} value={setupOrder} options={[{ value: "script", label: "Script order" }, { value: "shooting", label: "Shooting order" }]} onChange={(to) => set({ setupOrder: to })} /> },
    scenes(project),
    ...(setupsAs === "sheets"
      ? [
          {
            label: "Extras",
            control: () => (
              <Ticks
                items={[{ id: "sizes", label: "Lengths of walls", on: sizes }, ...(project.rooms?.length ? [{ id: "rooms", label: "A page for each room, with every camera", on: rooms }] : [])]}
                onTick={(id, on) => set({ [id]: on })}
              />
            ),
          },
        ]
      : []),
    paper(kind),
    also(project, kind, extra),
  ];
}

export const gearRows = (project: Project, extra: Extra): Row[] => [scenes(project), paper("gear"), also(project, "gear", extra)];

export function takeRows(project: Project, extra: Extra): Row[] {
  const days = reportDays(project).filter(({ id }) => project.takes?.some((take) => (take.dayId ?? "") === id));
  return [
    {
      label: "Days",
      hint: "A spreadsheet with a row for each take, for editors and whoever copies the cards.",
      control: (id) => (
        <Choose id={id} value={extra.value.day ?? "all"} options={[{ value: "all", label: "Every day" }, ...days.map((day) => ({ value: day.id, label: day.label }))]} onChange={(day) => extra.set({ day: day === "all" ? undefined : day })} />
      ),
    },
  ];
}

export function reportRows(project: Project, extra: Extra): Row[] {
  const { paper: own } = options();
  return [
    {
      label: "Day",
      hint: "What was filmed, with its takes, and what wasn't reached.",
      control: (id) => <Choose id={id} value={extra.value.day ?? ""} options={reportDays(project).map((day) => ({ value: day.id, label: day.label }))} onChange={(day) => extra.set({ day })} />,
    },
    paperRow(own, (to) => set({ paper: to })),
  ];
}
