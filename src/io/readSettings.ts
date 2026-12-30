/** Reads the settings of a project file. */
import { DEFAULT_PDF_OPTIONS, type PdfExportOptions } from "../model/pdfOptions";
import { DEFAULT_SHEET_PDF, SHEET_KINDS, type SheetPdfOptions } from "../model/sheetPdf";
import { DEFAULT_SHOT_LIST_PDF, type ShotListPdfOptions } from "../model/shotListPdf";
import {
  completeCaptionFields,
  defaultSettings,
} from "../model/defaults";
import type {
  ProjectSettings,
  ShootDayDefaults,
} from "../model/types";
import { bool, isRecord, nonEmpty, num, readEnding, readOutline, readStroke, readTextStyle, stringList } from "./readValues";
import { isPlanKind } from "../lib/planItems";
import { readPlanDefaults } from "./readMarks";
import { readListEntries } from "./readScenes";
import { OLD_TAGS } from "../model/registry";
import { isCaptionDivider } from "../model/captions";
import { isClockTime } from "../model/schedule";
import { RATINGS } from "../model/takes";
import { cleanCustomFields } from "../model/customFields";
import { cleanFieldsOff } from "../model/shotFields";

/** Page directions from a project. Older ones have none, and print as they did. */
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

function readDayDefaults(raw: unknown): ShootDayDefaults | undefined {
  if (!isRecord(raw)) return undefined;
  const days: ShootDayDefaults = {};
  if (typeof raw.call === "string" && isClockTime(raw.call)) days.call = raw.call;
  if (typeof raw.lunchAt === "string" && isClockTime(raw.lunchAt)) days.lunchAt = raw.lunchAt;
  const minutes = num(raw.lunchMinutes);
  if (minutes !== undefined && minutes > 0) days.lunchMinutes = Math.round(minutes);
  if (isRecord(raw.ratings)) {
    const words = raw.ratings;
    const own = RATINGS.flatMap(({ value }) => (nonEmpty(words[value]) ? [[value, nonEmpty(words[value])!] as const] : []));
    if (own.length > 0) days.ratings = Object.fromEntries(own);
  }
  return Object.keys(days).length > 0 ? days : undefined;
}

export function readSettings(raw: unknown): ProjectSettings {
  const settings = defaultSettings();
  settings.lists.tags = OLD_TAGS.map((tag) => ({ ...tag }));
  if (!isRecord(raw)) return settings;

  const general = isRecord(raw.general) ? raw.general : {};
  if (general.shotIdStyle === "decimal") settings.general.shotIdStyle = "decimal";
  if (general.additionalInfoStyle === "hyphen") settings.general.additionalInfoStyle = "hyphen";
  settings.general.newShotColor = nonEmpty(general.newShotColor) ?? settings.general.newShotColor;
  settings.general.newShotPriority =
    nonEmpty(general.newShotPriority) ?? settings.general.newShotPriority;
  if (general.clock === "24") settings.general.clock = "24";
  const newShotStatus = nonEmpty(general.newShotStatus);
  if (newShotStatus) settings.general.newShotStatus = newShotStatus;

  const captions = isRecord(raw.captions) ? raw.captions : {};
  settings.captions.fields = completeCaptionFields(captions.fields, settings.general.additionalInfoStyle);
  for (const key of ["offsetAcrossPt", "offsetAbovePt", "contGapPt"] as const) {
    settings.captions[key] = num(captions[key]) ?? settings.captions[key];
  }
  if (isCaptionDivider(captions.defaultDivider)) settings.captions.defaultDivider = captions.defaultDivider;
  settings.captions.dateFormat = nonEmpty(captions.dateFormat) ?? settings.captions.dateFormat;

  const marks = isRecord(raw.markDefaults) ? raw.markDefaults : {};
  if (isRecord(marks.line)) {
    const d = settings.markDefaults.line;
    settings.markDefaults.line = {
      stroke: readStroke(marks.line.stroke, d.stroke),
      start: readEnding(marks.line.start, d.start),
      end: readEnding(marks.line.end, d.end),
      caption: readTextStyle(marks.line.caption, d.caption),
    };
    const outline = readOutline(marks.line.outline);
    const captionOutline = readOutline(marks.line.captionOutline);
    if (outline) settings.markDefaults.line.outline = outline;
    if (captionOutline) settings.markDefaults.line.captionOutline = captionOutline;
  }
  if (isRecord(marks.shape)) {
    const d = settings.markDefaults.shape;
    settings.markDefaults.shape = { shape: nonEmpty(marks.shape.shape) ?? d.shape };
    if (isRecord(marks.shape.stroke)) {
      settings.markDefaults.shape.stroke = readStroke(marks.shape.stroke, {
        pattern: "straight",
        widthPt: 2,
      });
    }
    if (isRecord(marks.shape.fill)) {
      settings.markDefaults.shape.fill = { opacityPct: num(marks.shape.fill.opacityPct) ?? 100 };
    }
    const outline = readOutline(marks.shape.outline);
    if (outline) settings.markDefaults.shape.outline = outline;
    const highlightColor = nonEmpty(marks.shape.highlightColor);
    if (highlightColor) settings.markDefaults.shape.highlightColor = highlightColor;
  }
  if (isRecord(marks.text)) {
    const d = settings.markDefaults.text;
    settings.markDefaults.text = {
      color: nonEmpty(marks.text.color) ?? d.color,
      style: readTextStyle(marks.text.style, d.style),
    };
    const outline = readOutline(marks.text.outline);
    if (outline) settings.markDefaults.text.outline = outline;
  }
  if (isRecord(marks.plan)) {
    const kinds = Object.entries(marks.plan).flatMap(([kind, style]) => (isPlanKind(kind) && isRecord(style) ? [[kind, readPlanDefaults(style)] as const] : []));
    if (kinds.length > 0) settings.markDefaults.plan = Object.fromEntries(kinds);
  }

  const drawing = isRecord(raw.drawing) ? raw.drawing : {};
  settings.drawing = {
    angleSnapDegrees: num(drawing.angleSnapDegrees) ?? settings.drawing.angleSnapDegrees,
    firstPageAlone: bool(drawing.firstPageAlone, settings.drawing.firstPageAlone),
    newLineCopiesPrevious: bool(drawing.newLineCopiesPrevious, false),
  };

  if (isRecord(raw.lists)) {
    const lists: ProjectSettings["lists"] = {};
    for (const [name, entries] of Object.entries(raw.lists)) lists[name] = readListEntries(entries);
    if (!lists.tags) lists.tags = settings.lists.tags ?? [];
    settings.lists = lists;
  }

  const days = readDayDefaults(raw.days);
  if (days) settings.days = days;
  const profile = nonEmpty(raw.profile);
  if (profile) settings.profile = profile;

  if (isRecord(raw.importMapping)) {
    const mapping: Record<string, string> = {};
    for (const [header, field] of Object.entries(raw.importMapping)) {
      if (typeof field === "string") mapping[header] = field;
    }
    settings.importMapping = mapping;
  }
  if (isRecord(raw.suggestions)) {
    const lists: Record<string, string[]> = {};
    for (const [field, values] of Object.entries(raw.suggestions)) {
      const list = stringList(values);
      if (list) lists[field] = list;
    }
    settings.suggestions = lists;
  }
  const custom = cleanCustomFields(raw.customFields);
  if (custom.length > 0) settings.customFields = custom;
  if (Array.isArray(raw.fieldsOff)) {
    const off = raw.fieldsOff;
    settings.fieldsOff = [...cleanFieldsOff(off), ...custom.map((f) => f.id).filter((id) => off.includes(id))];
  }
  if (isRecord(raw.storyboard)) {
    const shape = nonEmpty(raw.storyboard.shape);
    const fields = Array.isArray(raw.storyboard.fields) ? raw.storyboard.fields.filter((id): id is string => typeof id === "string") : undefined;
    if (shape || fields) settings.storyboard = { ...(shape ? { shape } : {}), ...(fields ? { fields } : {}) };
  }
  if (isRecord(raw.exportChoices)) {
    const choices: NonNullable<ProjectSettings["exportChoices"]> = {};
    if (isRecord(raw.exportChoices.linedPdf)) choices.linedPdf = { ...DEFAULT_PDF_OPTIONS, ...(raw.exportChoices.linedPdf as Partial<PdfExportOptions>) };
    if (isRecord(raw.exportChoices.shotListPdf)) choices.shotListPdf = { ...DEFAULT_SHOT_LIST_PDF, ...(raw.exportChoices.shotListPdf as Partial<ShotListPdfOptions>) };
    if (isRecord(raw.exportChoices.sheetPdf)) {
      const saved = raw.exportChoices.sheetPdf;
      choices.sheetPdf = { ...DEFAULT_SHEET_PDF, ...(saved as Partial<SheetPdfOptions>), direction: readDirections(saved.direction) };
    }
    settings.exportChoices = choices;
  }
  if (isRecord(raw.revisions)) {
    settings.revisions = { enabled: raw.revisions.enabled === true, current: nonEmpty(raw.revisions.current) ?? "white" };
  }
  return settings;
}
