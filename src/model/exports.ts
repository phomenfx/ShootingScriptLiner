/*
 * Everything the export window makes, the choices each keeps, and whether there
 * is anything to make it from.
 */
import { DEFAULT_PDF_OPTIONS, type PdfExportOptions } from "./pdfOptions";
import { daysToPrint, DEFAULT_SCHEDULE_PDF, type SchedulePdfOptions } from "./schedulePdf";
import { DEFAULT_SHEET_PDF, gridOfOld, hasSheets, MOST_FRAMES, SHEET_KINDS, type SheetPdfOptions } from "./sheetPdf";
import { DEFAULT_SHOT_LIST_PDF, type ShotListPdfOptions } from "./shotListPdf";
import { reportDays } from "./takeExports";
import type { Project } from "./types";

export type ExportKind = "lined" | "shotList" | "schedule" | "storyboard" | "setups" | "gear" | "takes" | "dayReport";

/** The choices that are remembered, with the project and as someone's defaults. */
export type ExportChoices = { linedPdf: PdfExportOptions; shotListPdf: ShotListPdfOptions; sheetPdf: SheetPdfOptions; schedulePdf: SchedulePdfOptions };

export const DEFAULT_EXPORTS: ExportChoices = { linedPdf: DEFAULT_PDF_OPTIONS, shotListPdf: DEFAULT_SHOT_LIST_PDF, sheetPdf: DEFAULT_SHEET_PDF, schedulePdf: DEFAULT_SCHEDULE_PDF };

/** In the window's order, with the choices each goes by. */
export const EXPORTS: { id: ExportKind; label: string; choices?: keyof ExportChoices }[] = [
  { id: "lined", label: "Lined script", choices: "linedPdf" },
  { id: "shotList", label: "Shot list", choices: "shotListPdf" },
  { id: "schedule", label: "Schedule", choices: "schedulePdf" },
  { id: "storyboard", label: "Storyboard", choices: "sheetPdf" },
  { id: "setups", label: "Setups", choices: "sheetPdf" },
  { id: "gear", label: "Gear list", choices: "sheetPdf" },
  { id: "takes", label: "Takes" },
  { id: "dayReport", label: "Day report", choices: "sheetPdf" },
];

/** Why there is nothing to export yet, if there isn't. */
export function nothingFor(project: Project, kind: ExportKind): string | undefined {
  const [there, why] = {
    lined: () => [!!project.script, "Import the script PDF first."] as const,
    shotList: () => [project.scenes.some((scene) => scene.shots.length > 0), "There are no shots yet."] as const,
    schedule: () => [daysToPrint(project).length > 0, "Nothing is on a day yet."] as const,
    storyboard: () => [hasSheets(project, "storyboard"), "There are no frames yet."] as const,
    setups: () => [hasSheets(project, "setups"), "There are no setups yet."] as const,
    gear: () => [hasSheets(project, "gear"), "No shot has a camera, a lens or gear yet."] as const,
    takes: () => [!!project.takes?.length, "There are no takes yet."] as const,
    dayReport: () => [reportDays(project).length > 0, "No day has shots or takes yet."] as const,
  }[kind]();
  return there ? undefined : why;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Saved page directions: only those a kind can have. */
function readDirections(raw: unknown): SheetPdfOptions["direction"] {
  const direction = { ...DEFAULT_SHEET_PDF.direction };
  if (isRecord(raw)) {
    for (const { id } of SHEET_KINDS) {
      const value = raw[id];
      if (value === "landscape" || value === "portrait" || (value === "auto" && id === "storyboard")) direction[id] = value;
    }
  }
  return direction;
}

/** Saved columns and rows of frames, or those of an older save's number of frames on a page. */
function readFrameGrid({ frameColumns, frameRows, framesPerPage }: Record<string, unknown>, direction: SheetPdfOptions["direction"]): Partial<SheetPdfOptions> {
  if (framesPerPage !== undefined) return gridOfOld(framesPerPage, direction.storyboard);
  const count = (value: unknown, usual: number) => (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MOST_FRAMES ? (value as number) : usual);
  return { frameColumns: count(frameColumns, DEFAULT_SHEET_PDF.frameColumns), frameRows: count(frameRows, DEFAULT_SHEET_PDF.frameRows) };
}

/** What setups and frames print with. */
function readSheetPdf(saved: Record<string, unknown>): SheetPdfOptions {
  const { framesPerPage: _old, ...rest } = saved;
  const direction = readDirections(saved.direction);
  return { ...DEFAULT_SHEET_PDF, ...rest, direction, ...readFrameGrid(saved, direction) };
}

/** Saved choices, with the defaults for what was added since. */
export function readExportChoices(raw: unknown): Partial<ExportChoices> {
  const choices: Record<string, object> = {};
  if (!isRecord(raw)) return choices;
  for (const [group, usual] of Object.entries(DEFAULT_EXPORTS)) {
    const saved = raw[group];
    if (isRecord(saved)) choices[group] = group === "sheetPdf" ? readSheetPdf(saved) : { ...usual, ...saved };
  }
  return choices;
}
