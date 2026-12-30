/*
 * The shot list as a printable table: which shots and columns, and the paper.
 * The pages themselves are laid out in printLayout.ts.
 */
import { sceneNumber } from "./numbering";
import { linedPages, sceneLength } from "./pageLength";
import { NO_SCENE_PAGES, pagesOfScenes, type ScenePages } from "./scenePages";
import { layoutTable, type Measure, type PaperId, type TableLayout } from "./printLayout";
import { dayTitle } from "./schedule";
import { groupByDay, type TableColumn, type TableScene } from "./shotTable";
import { formatMinutes } from "./shotTable";
import { shotMinutes } from "./setups";
import type { Project, Scene, Shot } from "./types";

export type ShotListPdfOptions = {
  /** Pages, or a spreadsheet of every shot. */
  format: "pdf" | "csv";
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
  /** A box per shot for ticking it off on set. It is ticked for what is filmed. */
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
  format: "pdf",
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

export type ShotGroup = {
  /** "Scene 1  INT. KITCHEN - DAY", or "Day 3" with its date. */
  title: string;
  meta: string;
  shots: { scene: Scene; shot: Shot }[];
};

const slug = (scene: Scene) =>
  [[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" "), scene.heading.time].filter(Boolean).join(" - ");

/** Shots that print, grouped by scene or by shooting day. */
export function printGroups(project: Project, options: ShotListPdfOptions, formatDate: (iso: string) => string = (d) => d, real = NO_SCENE_PAGES): ShotGroup[] {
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

  /** `scene`: the shots are all it has to print, and its own length is said. */
  const meta = (shots: { scene: Scene; shot: Shot }[], scene?: Scene) => {
    const minutes = shotMinutes(shots);
    const length = sceneLength(project, shots.map((i) => i.shot.id));
    return [
      `${shots.length} ${shots.length === 1 ? "shot" : "shots"}`,
      minutes ? `Est. ${formatMinutes(minutes)}` : "",
      scene && real.has(scene.id) ? pagesOfScenes(project, [scene], real) : length.lineCount ? linedPages(length.eighths) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };

  if (options.groupBy === "date") {
    return groupByDay(project, rows).map((g) => ({
      title: g.day ? dayTitle(project, g.day, formatDate) : "Not on a day",
      meta: meta(g.items),
      shots: g.items.map((i) => ({ scene: i.scene, shot: i.shot })),
    }));
  }
  return rows
    .filter((r) => r.shots.length > 0)
    .map((r) => ({
      title: `Scene ${sceneNumber(project, r.sceneIndex)}${slug(r.scene) ? `   ${slug(r.scene)}` : ""}`,
      meta: meta(r.shots.map((shot) => ({ scene: r.scene, shot })), r.scene),
      shots: r.shots.map((shot) => ({ scene: r.scene, shot })),
    }));
}

/* ---------- layout ---------- */

export function layoutShotList(
  project: Project,
  options: ShotListPdfOptions,
  wanted: TableColumn[],
  widthsRem: Record<string, number>,
  measure: Measure,
  extra: { formatDate?: (iso: string) => string; printedOn?: string; scenePages?: ScenePages } = {}
): TableLayout {
  // By day, the date is in the heading of each.
  const columns = options.groupBy === "date" ? wanted.filter((c) => c.id !== "date") : wanted;
  return layoutTable(
    {
      title: `${project.name || "Untitled"}: Shot list`,
      columns: columns.map((c) => ({ id: c.id, label: c.label, width: widthsRem[c.id] ?? c.width })),
      nameColumn: "shot",
      groups: printGroups(project, options, extra.formatDate, extra.scenePages).map((group) => ({
        title: group.title,
        meta: group.meta,
        rows: group.shots.map(({ scene, shot }) => ({
          cells: columns.map((c) => c.read(project, scene, shot).text),
          faded: shot.status === "cut",
          ticked: shot.status === "shot",
          ...(options.colorDot ? { dot: shot.color } : {}),
        })),
      })),
    },
    options,
    measure,
    extra.printedOn
  );
}
