/*
 * The shot list as a printable table: which shots and columns, and the paper.
 * The pages themselves are laid out in printLayout.ts.
 */
import { sceneNumber } from "./numbering";
import { formatEighths, sceneLength } from "./pageLength";
import { layoutTable, type Measure, type PaperId, type TableLayout } from "./printLayout";
import { dayTitle } from "./schedule";
import { groupByDay, type TableColumn, type TableScene } from "./shotTable";
import { formatMinutes } from "./shotTable";
import { shotMinutes } from "./setups";
import type { Project, Scene, Shot } from "./types";

export type ShotListPdfOptions = {
  /** Columns to print, in order; null prints the table's shown columns. */
  columns: string[] | null;
  paper: PaperId;
  landscape: boolean;
  /** Fit the columns to the page width, or use `scalePct`. */
  fit: boolean;
  scalePct: number;
  /** Text size at 100%. */
  fontSizePt: number;
  font: string;
  groupBy: "scene" | "date";
  /** Each scene (or shoot day) starts on a new page. */
  newPagePerGroup: boolean;
  /** An empty box per shot for ticking it off on set. */
  checkbox: boolean;
  colorDot: boolean;
  /** Long text wraps onto more lines; otherwise it is cut short with "…". */
  wrap: boolean;
  /** Project name and date at the top, page numbers at the bottom. */
  titles: boolean;
  /** Shots whose eye is off (hidden on the script). */
  includeHidden: boolean;
  skipStatus: string[];
  skipPriority: string[];
  /** Scenes to print; null prints every scene. */
  sceneIds: string[] | null;
};

export const DEFAULT_SHOT_LIST_PDF: ShotListPdfOptions = {
  columns: null,
  paper: "letter",
  landscape: true,
  fit: true,
  scalePct: 100,
  fontSizePt: 9,
  font: "Arial",
  groupBy: "scene",
  newPagePerGroup: false,
  checkbox: true,
  colorDot: true,
  wrap: true,
  titles: true,
  includeHidden: false,
  skipStatus: [],
  skipPriority: [],
  sceneIds: null,
};

/* ---------- what prints ---------- */

export type PrintGroup = {
  /** "Scene 1  INT. KITCHEN - DAY", or "Day 3" with its date. */
  title: string;
  meta: string;
  shots: { scene: Scene; shot: Shot }[];
};

const slug = (scene: Scene) =>
  [[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" "), scene.heading.time].filter(Boolean).join(" - ");

/** Shots that print, grouped by scene or by shooting day. */
export function printGroups(project: Project, options: ShotListPdfOptions, formatDate: (iso: string) => string = (d) => d): PrintGroup[] {
  const sceneIds = options.sceneIds?.some((id) => project.scenes.some((s) => s.id === id)) ? options.sceneIds : null;
  const rows: TableScene[] = project.scenes
    .map((scene, sceneIndex) => ({
      scene,
      sceneIndex,
      hiddenByFilter: 0,
      shots: scene.shots.filter(
        (shot) =>
          (options.includeHidden || (shot.visible && scene.visible)) &&
          !options.skipStatus.includes(shot.status) &&
          !options.skipPriority.includes(shot.priority)
      ),
    }))
    .filter((r) => !sceneIds || sceneIds.includes(r.scene.id));

  const meta = (shots: { scene: Scene; shot: Shot }[]) => {
    const minutes = shotMinutes(shots);
    const length = sceneLength(project, shots.map((i) => i.shot.id));
    return [
      `${shots.length} ${shots.length === 1 ? "shot" : "shots"}`,
      minutes ? `Est. ${formatMinutes(minutes)}` : "",
      length.lineCount ? `${formatEighths(length.eighths)} pgs` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  if (options.groupBy === "date") {
    return groupByDay(project, rows, true).map((g) => ({
      title: g.day ? dayTitle(project, g.day, formatDate) : "Not on a day",
      meta: meta(g.items),
      shots: g.items.map((i) => ({ scene: i.scene, shot: i.shot })),
    }));
  }
  return rows
    .filter((r) => r.shots.length > 0)
    .map((r) => ({
      title: `Scene ${sceneNumber(project, r.sceneIndex)}${slug(r.scene) ? `   ${slug(r.scene)}` : ""}`,
      meta: meta(r.shots.map((shot) => ({ scene: r.scene, shot }))),
      shots: r.shots.map((shot) => ({ scene: r.scene, shot })),
    }));
}

/* ---------- layout ---------- */

export function layoutShotList(
  project: Project,
  options: ShotListPdfOptions,
  columns: TableColumn[],
  widthsRem: Record<string, number>,
  measure: Measure,
  extra: { formatDate?: (iso: string) => string; printedOn?: string } = {}
): TableLayout {
  return layoutTable(
    {
      title: `${project.name || "Untitled"}: Shot list`,
      columns: columns.map((c) => ({ id: c.id, label: c.label, width: widthsRem[c.id] ?? c.width })),
      nameColumn: "shot",
      groups: printGroups(project, options, extra.formatDate).map((group) => ({
        title: group.title,
        meta: group.meta,
        rows: group.shots.map(({ scene, shot }) => ({
          cells: columns.map((c) => c.read(project, scene, shot).text),
          faded: shot.status === "cut",
          ...(options.colorDot ? { dot: shot.color } : {}),
        })),
      })),
    },
    options,
    measure,
    extra.printedOn
  );
}
