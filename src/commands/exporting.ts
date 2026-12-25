/** The lined script and shot list exports, and the choices they remember. */
import type { PdfExportOptions } from "../model/pdfOptions";
import type { ProjectSettings } from "../model/types";
import { downloadBlob, } from "../io/projectFiles";
import { buildShotListRows, rowsToCsv } from "../io/shotListCsv";
import { projectFileStem } from "../io/writeProject";
import { toLegacyProject } from "../legacy/legacyView";
import { loadPdfFromCache, } from "../lib/pdfCache";
import type { ShotListPdfOptions } from "../model/shotListPdf";
import { orderColumns, projectColumns, type TableColumn } from "../model/shotTable";
import { formatExcelDate } from "../lib/dateFormat";
import { usePrefsStore } from "../stores/prefsStore";
import { cacheKey } from "./files";
import { errorText, notify, project, session } from "./shared";

export async function exportBoth(): Promise<void> {
  await exportLinedPdf();
  await exportShotListCsv();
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
    const { buildLinedPdfBytes } = await import("../lib/pdfExport");
    const bytes = await buildLinedPdfBytes(
      toLegacyProject(project()),
      await pdfFile.arrayBuffer(),
      project().marks.filter((mark) => mark.kind === "line"),
      project(),
      linedPdfOptions()
    );
    downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), `${projectFileStem(project())}-lined.pdf`);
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

/** Page count, scale and left-out columns for the dialog. */
export async function shotListPdfSummary(options: ShotListPdfOptions): Promise<{ pages: number; dropped: string[]; scale: number }> {
  const { shotListLayout } = await import("../lib/shotListPdfBytes");
  const { layout } = await shotListLayout(project(), options, shotListPdfColumns(options), usePrefsStore.getState().tableColumnWidths, shotListPdfExtra());
  return { pages: layout.pages.length, dropped: layout.dropped, scale: layout.scale };
}

/** Opens the Export shot list PDF dialog. */
export function requestExportShotListPdf(): void {
  session().setShotListPdfOpen(true);
}

export async function exportShotListPdf(): Promise<void> {
  try {
    const options = shotListPdfOptions();
    const { buildShotListPdfBytes } = await import("../lib/shotListPdfBytes");
    const bytes = await buildShotListPdfBytes(project(), options, shotListPdfColumns(options), usePrefsStore.getState().tableColumnWidths, shotListPdfExtra());
    downloadBlob(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), `${projectFileStem(project())}-shot-list.pdf`);
  } catch (error) {
    notify(errorText(error, "Could not export the shot list PDF."));
  }
}

export async function exportShotListCsv(): Promise<void> {
  const csv = rowsToCsv(buildShotListRows(project()), project());
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${projectFileStem(project())}-shot-list.csv`);
}
