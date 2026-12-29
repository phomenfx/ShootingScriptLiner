/** Everything that exports: the lined script, lists, storyboards, setups and gear, and the choices they remember. */
import type { AddedPages, PdfExportOptions } from "../model/pdfOptions";
import type { ProjectSettings } from "../model/types";
import { downloadBlob } from "../io/projectFiles";
import { buildShotListRows, rowsToCsv, toCsv } from "../io/shotListCsv";
import { projectFileStem } from "../io/writeProject";
import { loadPdfFromCache } from "../lib/pdfCache";
import type { PageWriter } from "../lib/pdfPages";
import type { PrintPage, TableLayout } from "../model/printLayout";
import { DEFAULT_SHEET_PDF, drawnPages, gearLayout, SHEET_KINDS, setupTableLayout, TABLE_LOOK, type SheetKind, type SheetPdfOptions } from "../model/sheetPdf";
import { dayReport, takesSheet } from "../model/takeExports";
import { layoutShotList, type ShotListPdfOptions } from "../model/shotListPdf";
import { setupColumnFixed, setupColumns, setupColumnUsual, type SetupColumn } from "../model/setupTable";
import { dayName, setupsInShooting } from "../model/schedule";
import { setupsInScript } from "../model/setups";
import { sceneNumber } from "../model/numbering";
import { orderColumns, projectColumns, type TableColumn } from "../model/shotTable";
import { formatExcelDate } from "../lib/dateFormat";
import { usePrefsStore } from "../stores/prefsStore";
import { cacheKey } from "./files";
import { errorText, notify, project, session } from "./shared";

export async function exportBoth(): Promise<void> {
  await exportLinedPdf();
  await exportShotListCsv();
}

function downloadPdf(bytes: Uint8Array, name: string): void {
  downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), `${projectFileStem(project())}-${name}.pdf`);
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

/** Opens the Export lined PDF dialog: choose shots, marks and pages, then export. */
export function requestExportLinedPdf(): void {
  if (!project().script) {
    notify("Import the script PDF first, then export again.");
    return;
  }
  session().setPdfExportOpen(true);
}

/** The lined PDF choices: this project's, else my defaults. */
export function linedPdfOptions(): PdfExportOptions {
  return session().exportChoices.linedPdf ?? usePrefsStore.getState().linedPdf;
}

/** The shot list PDF choices: this project's, else my defaults. */
export function shotListPdfOptions(): ShotListPdfOptions {
  return session().exportChoices.shotListPdf ?? usePrefsStore.getState().shotListPdf;
}

/**
 * Remembers export choices for this project. They are not an undo step and do
 * not count as an unsaved change; they go into the file with the next save.
 */
export function setExportChoices(patch: NonNullable<ProjectSettings["exportChoices"]>): void {
  session().setExportChoices({ ...session().exportChoices, ...patch });
}

/** Makes this project's export choices the starting point for new projects. Scene picks stay with the project. */
export function saveExportDefaults(kind: "linedPdf" | "shotListPdf"): void {
  const prefs = usePrefsStore.getState();
  if (kind === "linedPdf") prefs.setLinedPdf({ ...linedPdfOptions(), sceneIds: null });
  else prefs.setShotListPdf({ ...shotListPdfOptions(), sceneIds: null });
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

function shotListPdfExtra() {
  const format = project().settings.captions.dateFormat;
  return {
    formatDate: (iso: string) => formatExcelDate(iso, format),
    printedOn: new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }),
  };
}

const shotListLayout = (options: ShotListPdfOptions, measure: PageWriter["measure"]): TableLayout =>
  layoutShotList(project(), options, shotListPdfColumns(options), usePrefsStore.getState().tableColumnWidths, measure, shotListPdfExtra());

const pagesOf = (layout: TableLayout): PrintPage[] => layout.pages.map((ops) => ({ widthPt: layout.pageWidthPt, heightPt: layout.pageHeightPt, ops }));

/** A new PDF to put pages in. */
async function newPdf(font: string) {
  const [{ PDFDocument }, { pageWriter }] = await Promise.all([import("pdf-lib"), import("../lib/pdfPages")]);
  const doc = await PDFDocument.create();
  return { doc, writer: await pageWriter(doc, font) };
}

/** Page count, scale and left-out columns for the dialog. */
export async function shotListPdfSummary(options: ShotListPdfOptions): Promise<{ pages: number; dropped: string[]; scale: number }> {
  const { writer } = await newPdf(options.font);
  const layout = shotListLayout(options, writer.measure);
  return { pages: layout.pages.length, dropped: layout.dropped, scale: layout.scale };
}

/** Opens the Export shot list PDF dialog. */
export function requestExportShotListPdf(): void {
  session().setShotListPdfOpen(true);
}

export async function exportShotListPdf(): Promise<void> {
  try {
    const options = shotListPdfOptions();
    const { doc, writer } = await newPdf(options.font);
    doc.setTitle(`${project().name || "Untitled"}: Shot list`);
    await writer.add(project(), pagesOf(shotListLayout(options, writer.measure)));
    downloadPdf(await doc.save(), "shot-list");
  } catch (error) {
    notify(errorText(error, "Could not export the shot list PDF."));
  }
}

export async function exportShotListCsv(): Promise<void> {
  const csv = rowsToCsv(buildShotListRows(project()), project());
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${projectFileStem(project())}-shot-list.csv`);
}

/* ---------- takes ---------- */

/** A row for every take, for the edit. */
export function exportTakesCsv(): void {
  downloadBlob(new Blob([toCsv(takesSheet(project()))], { type: "text/csv;charset=utf-8" }), `${projectFileStem(project())}-takes.csv`);
}

/** What was filmed on a day and what wasn't, with its takes. */
export async function exportDayReport(dayId: string | undefined): Promise<void> {
  try {
    const { doc, writer } = await newPdf(shotListPdfOptions().font);
    const p = project();
    const day = p.days?.find((one) => one.id === dayId);
    const name = day ? dayName(p, day) : "Not on a day";
    doc.setTitle(`${p.name || "Untitled"}: Report, ${name}`);
    const look = { ...TABLE_LOOK, paper: sheetPdfOptions().paper };
    await writer.add(p, pagesOf(dayReport(p, dayId, look, { ...shotListPdfExtra(), measure: writer.measure })));
    downloadPdf(await doc.save(), `${name.toLowerCase().replaceAll(" ", "-")}-report`);
  } catch (error) {
    notify(errorText(error, "Could not export the day report PDF."));
  }
}

/* ---------- storyboard, setups and gear ---------- */

export const sheetPdfOptions = (): SheetPdfOptions => session().exportChoices.sheetPdf ?? DEFAULT_SHEET_PDF;

/** Opens the dialog for exporting storyboards, setups and gear, with one kind ticked. */
export function requestExportSheets(kind: SheetKind): void {
  session().setSheetPdfKinds([kind]);
}

/** The setup columns the table shows, in its order, for either order of the setups. */
function shownSetupColumns(shooting: boolean): SetupColumn[] {
  const { setupColumnsShown: shown, columnOrders } = usePrefsStore.getState();
  return orderColumns(setupColumns(project(), shooting), columnOrders.setups ?? []).filter((c) => setupColumnFixed(c.id) || (shown[c.id] ?? setupColumnUsual(c.id)));
}

/** The pages of each kind, in the order they print. */
function addedPages(kinds: AddedPages[], options: SheetPdfOptions, { measure }: PageWriter): PrintPage[] {
  const extra = { ...shotListPdfExtra(), measure };
  const pages: Record<AddedPages, () => PrintPage[]> = {
    storyboard: () => drawnPages(project(), "storyboard", options, extra),
    setups: () => drawnPages(project(), "setups", options, extra),
    setupTable: () => pagesOf(setupTableLayout(project(), options, shownSetupColumns(options.setupOrder === "shooting"), usePrefsStore.getState().tableColumnWidths, extra)),
    shotList: () => pagesOf(shotListLayout(shotListPdfOptions(), measure)),
    gear: () => pagesOf(gearLayout(project(), options, extra)),
  };
  return (Object.keys(pages) as AddedPages[]).filter((kind) => kinds.includes(kind)).flatMap((kind) => pages[kind]());
}

/** How many pages these would take. */
export async function sheetPdfPageCount(kinds: AddedPages[], options: SheetPdfOptions): Promise<number> {
  const { writer } = await newPdf(shotListPdfOptions().font);
  return addedPages(kinds, options, writer).length;
}

/** Exports the kinds as one PDF. */
export async function exportSheets(kinds: SheetKind[]): Promise<void> {
  try {
    const { doc, writer } = await newPdf(shotListPdfOptions().font);
    const names = SHEET_KINDS.filter(({ id }) => kinds.includes(id));
    doc.setTitle(`${project().name || "Untitled"}: ${names.map(({ label }) => label).join(", ")}`);
    const pages = addedPages(kinds, sheetPdfOptions(), writer);
    if (pages.length === 0) {
      notify("There is nothing to export with these choices.");
      return;
    }
    await writer.add(project(), pages);
    downloadPdf(await doc.save(), names.length === 1 ? names[0]!.file : "pages");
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
  downloadBlob(new Blob([toCsv([["Scene", "Location", ...columns.map((c) => (c.id === "place" ? "Order" : c.label))], ...rows])], { type: "text/csv;charset=utf-8" }), `${projectFileStem(p)}-setups.csv`);
}
