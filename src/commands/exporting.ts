/** Everything that exports: the lined script, lists, the schedule, storyboards, setups and gear, and the choices they remember. */
import type { AddedPages } from "../model/pdfOptions";
import { EXPORTS, nothingFor, type ExportChoices, type ExportKind } from "../model/exports";
import { scheduleColumns, scheduleLayout, type SchedulePdfOptions } from "../model/schedulePdf";
import { dayColumnFixed, dayColumnUsual, type DayColumn } from "../model/scheduleTable";
import type { ProjectSettings } from "../model/types";
import { buildShotListRows, rowsToCsv, toCsv } from "../io/shotListCsv";
import { projectFileStem } from "../io/writeProject";
import { loadPdfFromCache } from "../lib/pdfCache";
import type { PageWriter } from "../lib/pdfPages";
import type { PrintPage, TableLayout } from "../model/printLayout";
import { drawnPages, gearLayout, SHEET_KINDS, setupTableLayout, TABLE_LOOK, type SheetKind, type SheetPdfOptions } from "../model/sheetPdf";
import { dayReport, takesSheet } from "../model/takeExports";
import { layoutShotList, type ShotListPdfOptions } from "../model/shotListPdf";
import { setupColumnFixed, setupColumns, setupColumnUsual, type SetupColumn } from "../model/setupTable";
import { dayName, setupsInShooting } from "../model/schedule";
import { setupsInScript } from "../model/setups";
import { sceneNumber } from "../model/numbering";
import { orderColumns, projectColumns, type TableColumn } from "../model/shotTable";
import { formatExcelDate } from "../lib/dateFormat";
import { scenePagesNow } from "../stores/scriptPlan";
import { usePrefsStore } from "../stores/prefsStore";
import { cacheKey } from "./files";
import { download, errorText, notify, project, session } from "./shared";

function downloadPdf(bytes: Uint8Array, name: string): void {
  download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), `${projectFileStem(project())}-${name}.pdf`);
}

export async function scriptFileForExport(): Promise<File | null> {
  const p = project();
  return (
    session().scriptPdfFile ??
    (await loadPdfFromCache(cacheKey(p.name, p.script?.fileName)).catch(() => null))
  );
}

export async function exportLinedPdf(): Promise<void> {
  try {
    const pdfFile = await scriptFileForExport();
    if (!pdfFile) {
      notify("Import the script PDF first, then export again.");
      return;
    }
    const { linedPdf } = await import("../lib/pdfExport");
    const options = linedPdfOptions();
    const { doc, paint } = await linedPdf(project(), await pdfFile.arrayBuffer(), options);
    if (options.add.length > 0) {
      const { pageWriter } = await import("../lib/pdfPages");
      const writer = await pageWriter(doc, shotListPdfOptions().font, paint);
      const pages = addedPages(options.add, { ...sheetPdfOptions(), sceneIds: options.sceneIds }, writer);
      await writer.add(project(), pages, options.addAt === "start" ? 0 : undefined);
    }
    downloadPdf(await doc.save(), "lined");
  } catch (error) {
    notify(
      error instanceof Error && (error.message.includes("font") || error.message.startsWith("Nothing to export"))
        ? error.message
        : "Could not export the PDF. Check that the font files are in public/fonts/."
    );
  }
}

/** Opens the export window: at what was asked for, or what was exported last. */
export function requestExport(kind?: ExportKind): void {
  const p = project();
  const wanted = kind ?? usePrefsStore.getState().lastExport;
  if (kind && nothingFor(p, kind)) return notify(nothingFor(p, kind)!);
  session().setExporting(nothingFor(p, wanted) ? (EXPORTS.find(({ id }) => !nothingFor(p, id))?.id ?? wanted) : wanted);
}

/** Opens the window at the shot list, as pages. */
export function requestExportShotList(): void {
  changeExport("shotListPdf", { format: "pdf" });
  requestExport("shotList");
}

/** Opens the window at Setups, as sheets or as the table. */
export function requestExportSetups(setupsAs: "sheets" | "table"): void {
  changeExport("sheetPdf", { setupsAs });
  requestExport("setups");
}

/** Some export's choices: this project's, else my defaults. */
export const exportOptions = <Group extends keyof ExportChoices>(group: Group): ExportChoices[Group] => (session().exportChoices[group] ?? usePrefsStore.getState().exports[group]) as ExportChoices[Group];

export const linedPdfOptions = () => exportOptions("linedPdf");
export const shotListPdfOptions = () => exportOptions("shotListPdf");
export const sheetPdfOptions = () => exportOptions("sheetPdf");
export const schedulePdfOptions = () => exportOptions("schedulePdf");

/**
 * Remembers export choices for this project. They are not an undo step and do
 * not count as an unsaved change; they go into the file with the next save.
 */
export function setExportChoices(patch: NonNullable<ProjectSettings["exportChoices"]>): void {
  session().setExportChoices({ ...session().exportChoices, ...patch });
}

/** Changes some of an export's choices. */
export const changeExport = <Group extends keyof ExportChoices>(group: Group, patch: Partial<ExportChoices[Group]>): void => setExportChoices({ [group]: { ...exportOptions(group), ...patch } });

/** Makes this project's export choices the starting point for new projects. Which scenes and day stays with the project. */
export function saveExportDefaults(group: keyof ExportChoices): void {
  const options = exportOptions(group);
  usePrefsStore.getState().setExportDefaults({ [group]: { ...options, ...("sceneIds" in options && { sceneIds: null }), ...("dayId" in options && { dayId: null }) } });
  session().flashNotice("Saved as your defaults: new projects start with these export choices.");
}

/** Every table column, in the table's order (for the export dialog). */
export function shotListPdfColumnChoices(): TableColumn[] {
  return orderColumns(projectColumns(project()), usePrefsStore.getState().tableColumnOrder);
}

/** The columns that print: the chosen ones, or the table's shown ones, in the table's order. */
export function shotListPdfColumns(options: ShotListPdfOptions): TableColumn[] {
  const prefs = usePrefsStore.getState();
  return shotListPdfColumnChoices().filter((c) =>
    c.id === "shot" || (options.columns ? options.columns.includes(c.id) : !prefs.hiddenTableColumns.includes(c.id))
  );
}

export function shotListPdfExtra() {
  const format = project().settings.captions.dateFormat;
  return {
    formatDate: (iso: string) => formatExcelDate(iso, format),
    printedOn: new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }),
  };
}

const shotListLayout = (options: ShotListPdfOptions, measure: PageWriter["measure"]): TableLayout =>
  layoutShotList(project(), options, shotListPdfColumns(options), usePrefsStore.getState().tableColumnWidths, measure, { ...shotListPdfExtra(), scenePages: scenePagesNow() });

const pagesOf = (layout: TableLayout): PrintPage[] => layout.pages.map((ops) => ({ widthPt: layout.pageWidthPt, heightPt: layout.pageHeightPt, ops }));

/** A new PDF to put pages in. */
async function newPdf(font: string) {
  const [{ PDFDocument }, { pageWriter }] = await Promise.all([import("pdf-lib"), import("../lib/pdfPages")]);
  const doc = await PDFDocument.create();
  return { doc, writer: await pageWriter(doc, font) };
}

export async function exportShotListCsv(): Promise<void> {
  const csv = rowsToCsv(buildShotListRows(project()), project());
  download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${projectFileStem(project())}-shot-list.csv`);
}

/* ---------- schedule, takes and the day report ---------- */

/** Every column the schedule can print, in the order it has them. */
export const schedulePdfColumnChoices = (): DayColumn[] => orderColumns(scheduleColumns(project(), scenePagesNow()), usePrefsStore.getState().columnOrders.schedule ?? []);

/** The columns that print: the chosen ones, or those the schedule shows. */
export function schedulePdfColumns(options: SchedulePdfOptions): DayColumn[] {
  const shown = usePrefsStore.getState().scheduleColumnsShown;
  return schedulePdfColumnChoices().filter(({ id }) => dayColumnFixed(id) || (options.columns ? options.columns.includes(id) : (shown[id] ?? dayColumnUsual(id))));
}

function schedulePages(options: SchedulePdfOptions, { measure }: PageWriter): TableLayout {
  const { tableColumnWidths, levels } = usePrefsStore.getState();
  return scheduleLayout(project(), options, schedulePdfColumns(options), tableColumnWidths, levels.schedule, { ...shotListPdfExtra(), measure });
}

/** A row for every take, for the edit. */
export function exportTakesCsv(day?: string): void {
  download(new Blob([toCsv(takesSheet(project(), day))], { type: "text/csv;charset=utf-8" }), `${projectFileStem(project())}-takes.csv`);
}

/* ---------- storyboard, setups and gear ---------- */

/** The setup columns the table shows, in its order, for either order of the setups. */
function shownSetupColumns(shooting: boolean): SetupColumn[] {
  const { setupColumnsShown: shown, columnOrders } = usePrefsStore.getState();
  return orderColumns(setupColumns(project(), shooting), columnOrders.setups ?? []).filter((c) => setupColumnFixed(c.id) || (shown[c.id] ?? setupColumnUsual(c.id)));
}

/** The pages of each kind, in the order they print. */
function addedPages(kinds: AddedPages[], options: SheetPdfOptions, writer: PageWriter): PrintPage[] {
  const { measure } = writer;
  const extra = { ...shotListPdfExtra(), measure };
  const pages: Record<AddedPages, () => PrintPage[]> = {
    storyboard: () => drawnPages(project(), "storyboard", options, extra),
    setups: () => drawnPages(project(), "setups", options, extra),
    setupTable: () => pagesOf(setupTableLayout(project(), options, shownSetupColumns(options.setupOrder === "shooting"), usePrefsStore.getState().tableColumnWidths, extra)),
    shotList: () => pagesOf(shotListLayout(shotListPdfOptions(), measure)),
    schedule: () => pagesOf(schedulePages(schedulePdfOptions(), writer)),
    gear: () => pagesOf(gearLayout(project(), options, extra)),
  };
  return (Object.keys(pages) as AddedPages[]).filter((kind) => kinds.includes(kind)).flatMap((kind) => pages[kind]());
}

/* ---------- the export window ---------- */

/** What is chosen in the window for this time only. */
export type ExportExtra = {
  /** The day of the takes or the report. Without one, takes of every day. */
  day?: string;
  /** Other pages that go in the same PDF. */
  also: SheetKind[];
};

/** The pages of a list or sheets, what they are called, and what they say of how they fit. */
function pagesFor(kind: Exclude<ExportKind, "lined" | "takes">, { day, also }: ExportExtra, writer: PageWriter): { pages: PrintPage[]; name: string; file: string; dropped?: string[]; scale?: number } {
  const p = project();
  const table = (layout: TableLayout, name: string, file: string) => ({ pages: pagesOf(layout), name, file, dropped: layout.dropped, scale: layout.scale });
  if (kind === "shotList") return table(shotListLayout(shotListPdfOptions(), writer.measure), "Shot list", "shot-list");
  if (kind === "schedule") {
    const options = schedulePdfOptions();
    const one = p.days?.find(({ id }) => id === options.dayId);
    return table(schedulePages(options, writer), "Schedule", one ? `schedule-${fileWords(dayName(p, one))}` : "schedule");
  }
  if (kind === "dayReport") {
    const one = p.days?.find(({ id }) => id === day);
    const name = one ? dayName(p, one) : "Not on a day";
    const look = { ...TABLE_LOOK, paper: sheetPdfOptions().paper };
    return table(dayReport(p, one?.id, look, { ...shotListPdfExtra(), measure: writer.measure }), `Report, ${name}`, `${fileWords(name)}-report`);
  }
  const options = sheetPdfOptions();
  const main = kind === "setups" && options.setupsAs === "table" ? "setupTable" : kind;
  const kinds = SHEET_KINDS.filter(({ id }) => id === main || also.includes(id));
  return { pages: addedPages(kinds.map(({ id }) => id), options, writer), name: kinds.map(({ label }) => label).join(", "), file: SHEET_KINDS.find(({ id }) => id === main)!.file };
}

const fileWords = (text: string) => text.toLowerCase().replaceAll(" ", "-");

/** Whether it is a spreadsheet, which has no pages. */
export const isSpreadsheet = (kind: ExportKind): boolean =>
  kind === "takes" || (kind === "shotList" && shotListPdfOptions().format === "csv") || (kind === "setups" && sheetPdfOptions().setupsAs === "csv");

/** How many pages it takes, and columns that don't fit. */
export async function exportSummary(kind: Exclude<ExportKind, "lined" | "takes">, extra: ExportExtra): Promise<{ pages: number; dropped: string[]; scale?: number }> {
  const { writer } = await newPdf(shotListPdfOptions().font);
  const { pages, dropped = [], scale } = pagesFor(kind, extra, writer);
  return { pages: pages.length, dropped, scale };
}

/** Exports what the window shows. */
export async function exportDocument(kind: ExportKind, extra: ExportExtra): Promise<void> {
  usePrefsStore.getState().setLastExport(kind);
  if (kind === "lined") return exportLinedPdf();
  if (kind === "takes") return exportTakesCsv(extra.day);
  if (isSpreadsheet(kind)) return kind === "setups" ? exportSetupsCsv() : exportShotListCsv();
  try {
    const { doc, writer } = await newPdf(shotListPdfOptions().font);
    const { pages, name, file } = pagesFor(kind, extra, writer);
    if (pages.length === 0) return notify("There is nothing to export with these choices.");
    doc.setTitle(`${project().name || "Untitled"}: ${name}`);
    await writer.add(project(), pages);
    downloadPdf(await doc.save(), file);
  } catch (error) {
    notify(errorText(error, "Could not export the PDF."));
  }
}

/** The setup table as a spreadsheet: every column in use, in the order the table is in. */
export function exportSetupsCsv(): void {
  const p = project();
  const shooting = session().setupOrder === "shooting";
  const columns = setupColumns(p, shooting).filter((c) => c.id !== "scene");
  const setups = shooting ? setupsInShooting(p) : setupsInScript(p);
  const rows = setups.map(({ scene, sceneIndex, setup }) => [sceneNumber(p, sceneIndex), scene.heading.location, ...columns.map((c) => c.read(p, scene, setup).text)]);
  download(new Blob([toCsv([["Scene", "Location", ...columns.map((c) => (c.id === "place" ? "Order" : c.label))], ...rows])], { type: "text/csv;charset=utf-8" }), `${projectFileStem(p)}-setups.csv`);
}
