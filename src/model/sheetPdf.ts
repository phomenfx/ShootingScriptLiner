/*
 * The printed storyboard, setup sheets, setup table and gear list: what goes in
 * and how it is laid out. Each can be a PDF of its own or go with the lined script.
 */
import { frameSize, frameText, sceneFrames, type FrameText } from "./frames";
import { gearList } from "./gearList";
import { sceneNumber } from "./numbering";
import { clipText, layoutTable, MARGIN, paperSize, wrapText, type DrawOp, type Measure, type PaperId, type PrintPage, type TableLayout, type TableLook } from "./printLayout";
import { roomOf } from "./rooms";
import { dayTitle, setupsInShooting } from "./schedule";
import { setupMinutes, setupsInScript, shotsOf, type FoundSetup } from "./setups";
import { setupColumns, type SetupColumn } from "./setupTable";
import { findSheet, frameSheet, setupSheet } from "./sheets";
import { formatMinutes, joined, projectColumns, splitList } from "./shotTable";
import type { Frame, Project, Scene } from "./types";

export type SheetKind = "storyboard" | "setups" | "setupTable" | "gear";

/** In the order they print. */
export const SHEET_KINDS: { id: SheetKind; label: string; file: string }[] = [
  { id: "storyboard", label: "Storyboard", file: "storyboard" },
  { id: "setups", label: "Setup sheets", file: "setups" },
  { id: "setupTable", label: "Setup table", file: "setup-table" },
  { id: "gear", label: "Gear list", file: "gear-list" },
];

/** The most frames side by side on a page, and one below the other. */
export const MOST_FRAMES = 6;

/** "auto" turns the page whichever way makes the frames biggest; only the storyboard has it. */
export type PageDirection = "auto" | "landscape" | "portrait";

export type SheetPdfOptions = {
  paper: PaperId;
  /** Which way the page is turned, for each kind. */
  direction: Record<SheetKind, PageDirection>;
  /** Scenes to print; null prints every scene. */
  sceneIds: string[] | null;
  /** Frames side by side, and one below the other. */
  frameColumns: number;
  frameRows: number;
  sceneOnNewPage: boolean;
  /** Setups: a sheet for each, the table of them, or that as a spreadsheet. */
  setupsAs: "sheets" | "table" | "csv";
  /** Setup sheets and the setup table: in script order or in shooting order. */
  setupOrder: "script" | "shooting";
  /** A page of each room with every camera in it, before the first of its setups. */
  rooms: boolean;
  /** Lengths of walls, on plans to scale. */
  sizes: boolean;
};

export const DEFAULT_SHEET_PDF: SheetPdfOptions = {
  paper: "letter",
  direction: { storyboard: "auto", setups: "landscape", setupTable: "landscape", gear: "portrait" },
  sceneIds: null,
  frameColumns: 3,
  frameRows: 2,
  sceneOnNewPage: true,
  setupsAs: "sheets",
  setupOrder: "script",
  rooms: false,
  sizes: true,
};

export type PrintExtra = {
  measure: Measure;
  formatDate?: (iso: string) => string;
  printedOn?: string;
};

/* ---------- what prints ---------- */

/** A scene choice saved with another project prints everything. */
const pickedScenes = (project: Project, options: SheetPdfOptions): string[] | null =>
  options.sceneIds?.some((id) => project.scenes.some((scene) => scene.id === id)) ? options.sceneIds : null;

const scenesOf = (project: Project, options: SheetPdfOptions): Scene[] => {
  const ids = pickedScenes(project, options);
  return ids ? project.scenes.filter((scene) => ids.includes(scene.id)) : project.scenes;
};

const setupsOf = (project: Project, options: SheetPdfOptions): FoundSetup[] => {
  const scenes = new Set(scenesOf(project, options));
  return (options.setupOrder === "shooting" ? setupsInShooting(project) : setupsInScript(project)).filter(({ scene }) => scenes.has(scene));
};

/** Whether there is anything of a kind to print. */
export function hasSheets(project: Project, kind: SheetKind): boolean {
  if (kind === "storyboard") return sceneFrames(project).length > 0;
  if (kind === "gear") return gearList(project).length > 0;
  return project.scenes.some((scene) => !!scene.setups?.length);
}

const sceneTitle = (project: Project, scene: Scene): string => {
  const { indicator, location, time } = scene.heading;
  const slug = [[indicator, location].filter(Boolean).join(" "), time].filter(Boolean).join(" - ");
  return `Scene ${sceneNumber(project, project.scenes.indexOf(scene))}${slug ? `   ${slug}` : ""}`;
};

const nameOf = (project: Project) => project.name || "Untitled";

/* ---------- pages ---------- */

const TITLE_PT = 14;
const SMALL_PT = 8;

type Opts = { bold?: boolean; gray?: number };
const textOp = (x: number, y: number, text: string, sizePt: number, { bold = false, gray = 0.1 }: Opts = {}): DrawOp => ({ op: "text", x, y, text, sizePt, bold, gray });

/** Text in at most `most` lines; the last is cut short with "…" when there is more. */
function fitLines(text: string, width: number, most: number, measure: (t: string) => number): string[] {
  const lines = wrapText(text, width, measure);
  return lines.length <= most ? lines : [...lines.slice(0, most - 1), clipText(`${lines.slice(most - 1).join(" ")}`, width, measure)];
}

/** Titles at the top of each page and numbers at the bottom, once the page count is known. */
function withTitles<Page extends PrintPage>(pages: (Page & { title: string; right?: string })[], { measure, printedOn }: PrintExtra): Page[] {
  return pages.map(({ title, right = printedOn ?? "", ...page }, i) => {
    const edge = page.widthPt - MARGIN;
    const label = `Page ${i + 1} of ${pages.length}`;
    const rightW = measure(right, SMALL_PT, false);
    const ops = [
      ...page.ops,
      textOp(MARGIN, MARGIN + TITLE_PT, clipText(title, edge - MARGIN - rightW - 12, (t) => measure(t, TITLE_PT, true)), TITLE_PT, { bold: true }),
      ...(right ? [textOp(edge - rightW, MARGIN + TITLE_PT, right, SMALL_PT, { gray: 0.4 })] : []),
      textOp(edge - measure(label, SMALL_PT, false), page.heightPt - MARGIN, label, SMALL_PT, { gray: 0.4 }),
    ];
    return { ...(page as unknown as Page), ops };
  });
}

const TOP = MARGIN + TITLE_PT + 14;
const FOOT = SMALL_PT + 10;

/* ---------- storyboard ---------- */

const GAP = 16;
/** From one line of words to the next, for each point of their size. */
const LINE = 1.28;

/** The words under each frame: their size, the lines they get, and the room those take. */
type Words = { size: number; details: number; caption: number; textH: number };

/** Room for words only where some frame has them, and less of it when that leaves the frames too little. */
function wordsIn(cellH: number, perPage: number, has: { number: boolean; details: boolean; caption: boolean }): Words {
  const size = perPage === 1 ? 12 : perPage === 2 ? 10.5 : 9;
  const most = perPage === 1 ? 5 : 3;
  const tries = [...Array.from({ length: most }, (_, i) => ({ size, details: 2, caption: most - i })), { size, details: 1, caption: 1 }, { size: 7, details: 1, caption: 1 }];
  const all = tries.map((one): Words => {
    const details = has.details ? one.details : has.number ? 1 : 0;
    const lines = details + (has.caption ? one.caption : 0);
    return { ...one, details, textH: lines ? lines * one.size * LINE + 6 : 0 };
  });
  return all.find(({ textH }) => textH <= cellH * 0.45) ?? all[all.length - 1]!;
}

type Shape = Pick<SheetPdfOptions, "paper" | "direction" | "frameColumns" | "frameRows">;

/** The page divided into columns and rows. When the direction is left to it, it is turned so that the frames come out biggest. */
export function frameGrid({ paper, direction, frameColumns: cols, frameRows: rows }: Shape, ratio: number, has: { number: boolean; details: boolean; caption: boolean }) {
  const turns = direction.storyboard === "auto" ? [true, false] : [direction.storyboard === "landscape"];
  const grids = turns.map((landscape) => {
    const { widthPt, heightPt } = paperSize(paper, landscape);
    const cellW = (widthPt - MARGIN * 2 - GAP * (cols - 1)) / cols;
    const cellH = (heightPt - TOP - MARGIN - FOOT - GAP * (rows - 1)) / rows;
    const words = wordsIn(cellH, cols * rows, has);
    return { landscape, cols, rows, cellW, cellH, words, frameW: Math.min(cellW, (cellH - words.textH) / ratio) };
  });
  return grids.reduce((best, one) => (one.frameW > best.frameW + 0.5 ? one : best));
}

/** The frames to print, what is written under each, and the page they are laid out on. */
function storyboardLayout(project: Project, options: SheetPdfOptions) {
  const scenes = scenesOf(project, options).filter((scene) => scene.frames?.length);
  const { widthPt, heightPt } = frameSize(project);
  const ratio = heightPt / widthPt;
  const texts = new Map<Frame, FrameText>(scenes.flatMap((scene) => scene.frames!.map((frame) => [frame, frameText(project, frame)] as const)));
  const some = (part: keyof FrameText) => [...texts.values()].some((text) => text[part]);
  return { scenes, ratio, texts, grid: frameGrid(options, ratio, { number: some("number"), details: some("details"), caption: some("caption") }) };
}

/** Turns the storyboard's pages. Columns and rows change places with them: 3 wide and 2 tall is 2 wide and 3 tall on an upright page. */
export function turnStoryboard(project: Project, options: SheetPdfOptions, to: PageDirection): Partial<SheetPdfOptions> {
  const turns = to !== "auto" && (to === "landscape") !== storyboardLayout(project, options).grid.landscape;
  return { direction: { ...options.direction, storyboard: to }, ...(turns && { frameColumns: options.frameRows, frameRows: options.frameColumns }) };
}

/** Columns and rows for the "1, 2, 4 or 6 frames on a page" of older saves. */
export function gridOfOld(perPage: unknown, direction: unknown): Partial<SheetPdfOptions> {
  const upright = direction === "portrait";
  const [frameColumns, frameRows] = perPage === 1 ? [1, 1] : perPage === 2 ? (upright ? [1, 2] : [2, 1]) : perPage === 4 ? [2, 2] : upright ? [2, 3] : [3, 2];
  return { frameColumns, frameRows };
}

/** A frame's place on a page: what it takes up with its words, and in that the frame itself. */
export type FramePlace = { frame: Frame; x: number; y: number; w: number; h: number; frameX: number; frameW: number };
/** A page of frames. Pages with a scene each say which. */
export type FramePage = PrintPage & { places: FramePlace[]; sceneId?: string };

/** The frames as they print, page by page. */
export function framePages(project: Project, options: SheetPdfOptions, extra: PrintExtra): FramePage[] {
  const { scenes, ratio, texts, grid } = storyboardLayout(project, options);
  const per = grid.cols * grid.rows;
  const { size, textH, details: detailLines, caption: captionLines } = grid.words;
  const lh = size * LINE;
  const measure = (bold: boolean) => (t: string) => extra.measure(t, size, bold);
  const page = paperSize(options.paper, grid.landscape);
  const frameH = grid.frameW * ratio;
  const placeOf = (i: number) => {
    const cellX = MARGIN + (i % grid.cols) * (grid.cellW + GAP);
    return { cellX, x: cellX + (grid.cellW - grid.frameW) / 2, y: TOP + Math.floor(i / grid.cols) * (grid.cellH + GAP) };
  };

  const groups: { title: string; frames: Frame[]; sceneId?: string }[] = options.sceneOnNewPage
    ? scenes.map((scene) => ({ title: sceneTitle(project, scene), frames: scene.frames!, sceneId: scene.id }))
    : [{ title: `${nameOf(project)}: Storyboard`, frames: scenes.flatMap((scene) => scene.frames!) }];
  const right = options.sceneOnNewPage ? [`${nameOf(project)}: Storyboard`, extra.printedOn].filter(Boolean).join("   ") : extra.printedOn;

  const pages = groups.flatMap(({ title, frames, sceneId }) =>
    Array.from({ length: Math.ceil(frames.length / per) }, (_, n) => {
      const ops: DrawOp[] = [];
      const places: FramePlace[] = [];
      frames.slice(n * per, (n + 1) * per).forEach((frame, i) => {
        const { cellX, x, y: top } = placeOf(i);
        let y = top;
        ops.push({ op: "sheet", ref: frameSheet(frame.id)!, x, y, w: grid.frameW });
        const text = texts.get(frame)!;
        // Upright frames are narrow: their words may use the whole cell.
        const narrow = grid.frameW < grid.cellW * 0.6;
        const [left, width] = narrow ? [cellX, grid.cellW] : [x, grid.frameW];
        places.push({ frame, x: left, y, w: width, h: frameH + textH, frameX: x, frameW: grid.frameW });
        y += frameH + 6 + size;
        if (text.number || text.details) {
          const indent = text.number ? extra.measure(text.number, size, true) + size * 0.7 : 0;
          if (text.number) ops.push(textOp(left, y, text.number, size, { bold: true }));
          const details = text.details ? fitLines(text.details, width - indent, detailLines, measure(false)) : [""];
          details.forEach((line, j) => line && ops.push(textOp(left + indent, y + j * lh, line, size, { gray: 0.3 })));
          y += details.length * lh;
        }
        if (text.caption) fitLines(text.caption, width, captionLines, measure(false)).forEach((line, j) => ops.push(textOp(left, y + j * lh, line, size)));
      });
      // Places with no frame are boxes to draw in by hand.
      for (let i = places.length; i < per; i++) {
        const { x, y } = placeOf(i);
        ops.push({ op: "frame", x, y, w: grid.frameW, h: frameH });
      }
      return { ...page, ops, places, sceneId, title, right };
    })
  );
  return withTitles<FramePage>(pages, extra);
}

/* ---------- setup sheets ---------- */

/** What the sheet of a setup says about it: every value it has, named as in the setup table. */
export function setupFacts(project: Project, { scene, setup }: FoundSetup, formatDate: (iso: string) => string = (d) => d): { label: string; text: string }[] {
  return setupColumns(project)
    .filter((column) => !["setup", "description", "shots"].includes(column.id))
    .map((column) => {
      const text = column.read(project, scene, setup).text.trim();
      return { label: column.label, text: column.id === "date" ? joined(splitList(text).map((day) => formatDate(day) || day)) : text };
    })
    .filter(({ text }) => text);
}

const SHOT_COLUMNS: { id: string; share: number }[] = [
  { id: "shot", share: 0.8 },
  { id: "type", share: 1.6 },
  { id: "subject", share: 2 },
  { id: "lens", share: 1.2 },
  { id: "movement", share: 1.4 },
  { id: "notes", share: 4 },
];

function setupPages(project: Project, options: SheetPdfOptions, extra: PrintExtra): PrintPage[] {
  const upright = options.direction.setups === "portrait";
  const page = paperSize(options.paper, !upright);
  const right = page.widthPt - MARGIN;
  const bottom = page.heightPt - MARGIN - FOOT;
  const size = 9.5;
  const lh = size * 1.28;
  const measure = (bold: boolean) => (t: string) => extra.measure(t, size, bold);
  const pages: (PrintPage & { title: string; right?: string })[] = [];
  const roomsDone = new Set<string>();

  for (const found of setupsOf(project, options)) {
    const { scene, setup } = found;
    const room = roomOf(project, setup);
    if (options.rooms && room && !roomsDone.has(room.id)) {
      roomsDone.add(room.id);
      const ratio = room.sheet.heightPt / room.sheet.widthPt;
      const w = Math.min(page.widthPt - MARGIN * 2, (bottom - TOP) / ratio);
      pages.push({
        ...page,
        title: `Room: ${room.name}`,
        ops: [{ op: "sheet", ref: `room:${room.id}`, x: (page.widthPt - w) / 2, y: TOP, w, sizes: options.sizes }],
      });
    }

    const title = `Setup ${setup.name}`.replace(/^Setup (setup\b)/i, "$1");
    const heading = [sceneTitle(project, scene), extra.printedOn].filter(Boolean).join("   ");
    let ops: DrawOp[] = [];
    let y = TOP;
    const start = (name: string) => {
      ops = [];
      pages.push({ ...page, ops, title: name, right: heading });
      y = TOP;
    };
    /** Starts another page when so much doesn't fit on this one. */
    const need = (height: number) => {
      if (y + height <= bottom || y === TOP) return false;
      start(`${title} (cont.)`);
      return true;
    };
    start(title);

    if (setup.description) {
      for (const line of fitLines(setup.description, right - MARGIN, 4, measure(false))) {
        ops.push(textOp(MARGIN, y + size, line, size, { gray: 0.25 }));
        y += lh;
      }
      y += 6;
    }

    // The plan on the left, with what the setup says beside it. Without a plan that takes the whole width.
    // On an upright page the plan is on top, with what the setup says under it, two to a line.
    const sheet = findSheet(project, setupSheet(setup.id));
    const facts = setupFacts(project, found, extra.formatDate);
    const shots = shotsOf(scene, setup.id);
    let factX = MARGIN;
    let factW = right - MARGIN;
    let planBottom = y;
    if (sheet?.marks.length && upright) {
      const ratio = sheet.heightPt / sheet.widthPt;
      // As big as leaves room for the rest, but never less than two fifths of the page.
      const rest = Math.ceil(facts.length / 2) * (lh + 4) + (shots.length + 1) * (lh + 5) + GAP * 2;
      const w = Math.min(right - MARGIN, Math.max(bottom - y - rest, (bottom - TOP) * 0.4) / ratio);
      ops.push({ op: "sheet", ref: setupSheet(setup.id)!, x: (page.widthPt - w) / 2, y, w, sizes: options.sizes });
      y += w * ratio + GAP;
    } else if (sheet?.marks.length) {
      const w = Math.min((right - MARGIN) * 0.62, (bottom - y - 60) / (sheet.heightPt / sheet.widthPt));
      ops.push({ op: "sheet", ref: setupSheet(setup.id)!, x: MARGIN, y, w, sizes: options.sizes });
      planBottom = y + w * (sheet.heightPt / sheet.widthPt);
      factX = MARGIN + w + GAP;
      factW = right - factX;
    }
    const across = upright ? 2 : 1;
    const oneW = () => (factW - GAP * (across - 1)) / across;
    const labelW = Math.min(oneW() * 0.42, Math.max(0, ...facts.map(({ label }) => extra.measure(label, size, false))) + 10);
    for (let n = 0; n < facts.length; n += across) {
      const row = facts.slice(n, n + across).map(({ label, text }) => ({ label, lines: wrapText(text, oneW() - labelW, measure(false)) }));
      const height = Math.max(...row.map(({ lines }) => lines.length)) * lh + 4;
      // A long list carries on over the page, at its full width.
      if (need(height)) [factX, factW, planBottom] = [MARGIN, right - MARGIN, TOP];
      row.forEach(({ label, lines }, c) => {
        const x = factX + c * (oneW() + GAP);
        ops.push(textOp(x, y + size, clipText(label, labelW - 6, measure(false)), size, { gray: 0.45 }));
        lines.forEach((line, i) => ops.push(textOp(x + labelW, y + size + i * lh, line, size)));
      });
      y += height;
    }
    // Its shots, under the plan when what the setup says beside it goes further down.
    const beside = factX > MARGIN && y > planBottom;
    const tableW = beside ? factX - GAP - MARGIN : right - MARGIN;
    y = (beside ? planBottom : Math.max(y, planBottom)) + 14;
    const columns = projectColumns(project);
    const used = SHOT_COLUMNS.flatMap(({ id, share }) => {
      const column = columns.find((one) => one.id === id);
      return column && shots.some((shot) => column.read(project, scene, shot).text.trim()) ? [{ column, share }] : [];
    });
    const shares = used.reduce((sum, { share }) => sum + share, 0);
    const place = (width: number) => {
      let at = MARGIN;
      return used.map(({ column, share }) => {
        const w = (width * share) / shares;
        at += w;
        return { column, x: at - w, w };
      });
    };
    let [width, placed] = [tableW, place(tableW)];
    const header = () => {
      ops.push({ op: "fill", x: MARGIN, y, w: width, h: lh + 5, gray: 0.9 });
      for (const { column, x, w } of placed) ops.push(textOp(x + 4, y + size + 2, clipText(column.label, w - 8, measure(true)), size, { bold: true }));
      y += lh + 5;
    };
    shots.forEach((shot, i) => {
      const wrapped = () => {
        const cells = placed.map(({ column, w }) => wrapText(column.read(project, scene, shot).text, w - 8, measure(column.id === "shot")));
        return { cells, height: Math.max(1, ...cells.map((lines) => lines.length)) * lh + 5 };
      };
      let { cells, height } = wrapped();
      const turned = need(height + (i === 0 ? lh + 5 : 0));
      if (turned) {
        [width, placed] = [right - MARGIN, place(right - MARGIN)];
        ({ cells, height } = wrapped());
      }
      if (turned || i === 0) header();
      const gray = shot.status === "cut" ? 0.55 : 0.1;
      placed.forEach(({ column, x }, c) => cells[c]!.forEach((line, j) => line && ops.push(textOp(x + 4, y + size + 2 + j * lh, line, size, { bold: column.id === "shot", gray }))));
      y += height;
      ops.push({ op: "line", x1: MARGIN, y1: y, x2: MARGIN + width, y2: y, widthPt: 0.5, gray: 0.75 });
    });
  }
  return withTitles(pages, extra);
}

/* ---------- tables ---------- */

export const TABLE_LOOK: TableLook = { paper: "letter", landscape: true, fit: true, scalePct: 100, fontSizePt: 9, newPagePerGroup: false, checkbox: false, wrap: true, titles: true };

const minutesText = (minutes: number) => (minutes ? `Est. ${formatMinutes(minutes)}` : "");
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The setup table with the columns and widths it has on screen. */
export function setupTableLayout(project: Project, options: SheetPdfOptions, columns: SetupColumn[], widths: Record<string, number>, extra: PrintExtra): TableLayout {
  const setups = setupsOf(project, options);
  const row = ({ scene, setup }: FoundSetup) => ({ cells: columns.map((column) => column.read(project, scene, setup).text) });
  const meta = (found: FoundSetup[]) => [count(found.length, "setup"), minutesText(found.reduce((sum, { scene, setup }) => sum + (setupMinutes(scene, setup) ?? 0), 0))].filter(Boolean).join(" · ");
  const groups =
    options.setupOrder === "shooting"
      ? [{ title: "Shooting order", meta: meta(setups), rows: setups.map(row) }]
      : [...new Set(setups.map(({ scene }) => scene))].map((scene) => {
          const own = setups.filter((found) => found.scene === scene);
          return { title: sceneTitle(project, scene), meta: meta(own), rows: own.map(row) };
        });
  return layoutTable(
    { title: `${nameOf(project)}: Setups`, columns: columns.map(({ id, label, width }) => ({ id, label, width: widths[`setups:${id}`] ?? width })), nameColumn: "setup", groups },
    { ...TABLE_LOOK, paper: options.paper, landscape: options.direction.setupTable !== "portrait" },
    extra.measure,
    extra.printedOn
  );
}

const GEAR_COLUMNS = [
  { id: "kind", label: "Kind", width: 5 },
  { id: "item", label: "Item", width: 14 },
  { id: "amount", label: "Amount", width: 4.5 },
  { id: "usedIn", label: "Used in", width: 20 },
];

export function gearLayout(project: Project, options: SheetPdfOptions, extra: PrintExtra): TableLayout {
  const groups = gearList(project, pickedScenes(project, options)).map((day) => ({
    title: day.day ? dayTitle(project, day.day, extra.formatDate) : "Not on a day",
    meta: [day.setups ? count(day.setups, "setup") : "", count(day.shots, "shot")].filter(Boolean).join(" · "),
    rows: day.items.map(({ kind, name, amount, usedIn }) => ({ cells: [kind, name, String(amount), usedIn.join("; ")] })),
  }));
  return layoutTable({ title: `${nameOf(project)}: Gear list`, columns: GEAR_COLUMNS, nameColumn: "item", groups }, { ...TABLE_LOOK, paper: options.paper, landscape: options.direction.gear === "landscape", checkbox: true }, extra.measure, extra.printedOn);
}

/** The pages of the kinds that are drawn rather than listed. */
export const drawnPages = (project: Project, kind: "storyboard" | "setups", options: SheetPdfOptions, extra: PrintExtra): PrintPage[] =>
  kind === "storyboard" ? framePages(project, options, extra) : setupPages(project, options, extra);
