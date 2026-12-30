/*
 * Printed pages as simple drawing steps (top-left origin, points), and the
 * table that lists print as. Drawing the steps into a PDF lives in lib/pdfPages.ts.
 */
import type { SheetRef } from "./sheets";

export type PaperId = "letter" | "legal" | "tabloid" | "a4" | "a3";

/** Portrait sizes in points. */
export const PAPERS: { id: PaperId; label: string; widthPt: number; heightPt: number }[] = [
  { id: "letter", label: "Letter (8.5 × 11 in)", widthPt: 612, heightPt: 792 },
  { id: "legal", label: "Legal (8.5 × 14 in)", widthPt: 612, heightPt: 1008 },
  { id: "tabloid", label: "Tabloid (11 × 17 in)", widthPt: 792, heightPt: 1224 },
  { id: "a4", label: "A4 (210 × 297 mm)", widthPt: 595.28, heightPt: 841.89 },
  { id: "a3", label: "A3 (297 × 420 mm)", widthPt: 841.89, heightPt: 1190.55 },
];

export function paperSize(id: PaperId, landscape: boolean): { widthPt: number; heightPt: number } {
  const { widthPt, heightPt } = PAPERS.find((p) => p.id === id) ?? PAPERS[0]!;
  return landscape ? { widthPt: heightPt, heightPt: widthPt } : { widthPt, heightPt };
}

export type Measure = (text: string, sizePt: number, bold: boolean) => number;

export type DrawOp =
  | { op: "fill"; x: number; y: number; w: number; h: number; gray: number; /** In place of the gray, and how much of it: 1 is all. */ color?: string; amount?: number }
  | { op: "line"; x1: number; y1: number; x2: number; y2: number; widthPt: number; gray: number }
  | { op: "box"; x: number; y: number; size: number; widthPt: number; ticked?: boolean }
  /** An empty storyboard frame. */
  | { op: "frame"; x: number; y: number; w: number; h: number }
  | { op: "dot"; x: number; y: number; r: number; color: string }
  /** `y` is the text's baseline. Text that goes up is read from the side, with its baseline at `x`. */
  | { op: "text"; x: number; y: number; text: string; sizePt: number; bold: boolean; gray: number; up?: true }
  /** A drawn page, as wide as `w`. `sizes` writes the lengths of walls on a plan to scale. */
  | { op: "sheet"; ref: PrintSheet; x: number; y: number; w: number; sizes?: boolean };

/** What a drawn page is of: a setup, a storyboard frame or page, or a whole room. */
export type PrintSheet = NonNullable<SheetRef> | `room:${string}`;

export type PrintPage = { widthPt: number; heightPt: number; ops: DrawOp[] };

export type TableLayout = {
  pageWidthPt: number;
  pageHeightPt: number;
  pages: DrawOp[][];
  /** Columns that ran past the page edge and were left out. */
  dropped: string[];
  scale: number;
};

/** One rem of table width is 12 pt at 100%. */
const PT_PER_REM = 12;
export const MARGIN = 36;
const FIT_GROW_LIMIT = 1.5;

/** Text broken into lines no wider than `width`. */
export function wrapText(text: string, width: number, measure: (t: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      // A word wider than the cell breaks between letters.
      let rest = word;
      while (measure(rest) > width && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && measure(rest.slice(0, n)) > width) n--;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

/** Text cut short with "…" to fit `width`. */
export function clipText(text: string, width: number, measure: (t: string) => number): string {
  const flat = text.replace(/\s*\n\s*/g, " ");
  if (measure(flat) <= width) return flat;
  let n = flat.length;
  while (n > 0 && measure(`${flat.slice(0, n)}…`) > width) n--;
  return n > 0 ? `${flat.slice(0, n).trimEnd()}…` : "";
}

/** How a table is laid out on its pages. */
export type TableLook = {
  paper: PaperId;
  landscape: boolean;
  /** Fit the columns to the page width, or use `scalePct`. */
  fit: boolean;
  scalePct: number;
  /** Text size at 100%. */
  fontSizePt: number;
  newPagePerGroup: boolean;
  /** An empty box per row for ticking it off. */
  checkbox: boolean;
  wrap: boolean;
  titles: boolean;
};

/** Widths are in rem, as on screen. */
export type PrintColumn = { id: string; label: string; width: number };
/** Its cells are in the order of the columns. */
export type PrintRow = {
  cells: string[];
  dot?: string;
  faded?: boolean;
  /** Its box prints ticked. */
  ticked?: boolean;
  /** Text over the whole width, in place of the cells. */
  across?: string;
  /** What each of the group's people does meanwhile. */
  bars?: ("in" | "waits" | undefined)[];
  /** A strong line of color down its left side, and a light one behind it. */
  edge?: string;
  tint?: string;
  /** How far in its name is, in steps. */
  indent?: number;
  bold?: boolean;
};
export type PrintGroup = {
  title: string;
  meta: string;
  rows: PrintRow[];
  /** Named over the bars of its rows, in the column that shows them. */
  people?: { name: string; note: string }[];
};
export type PrintTable = {
  title: string;
  columns: PrintColumn[];
  /** The column that names a row: bold, with the row's color dot. */
  nameColumn: string;
  /** The column with a bar for each of a group's people. Their names are said again on every page. */
  barColumn?: string;
  groups: PrintGroup[];
};

export function layoutTable(table: PrintTable, look: TableLook, measure: Measure, printedOn?: string): TableLayout {
  const { columns } = table;
  const { widthPt: pageW, heightPt: pageH } = paperSize(look.paper, look.landscape);
  const avail = pageW - MARGIN * 2;

  const natural = (look.checkbox ? 1.5 : 0) + columns.reduce((n, c) => n + c.width, 0);
  const s = look.fit ? Math.min(FIT_GROW_LIMIT, avail / (natural * PT_PER_REM)) : look.scalePct / 100;

  const size = look.fontSizePt * s;
  const lh = size * 1.25;
  const padX = 4 * s;
  const padY = 3 * s;
  const rule = Math.max(0.25, 0.5 * s);

  // Columns left to right until the page edge.
  const boxW = look.checkbox ? 1.5 * PT_PER_REM * s : 0;
  let x = MARGIN + boxW;
  const placed: { column: PrintColumn; index: number; x: number; w: number }[] = [];
  const dropped: string[] = [];
  for (const [index, column] of columns.entries()) {
    const w = column.width * PT_PER_REM * s;
    if (x + w > pageW - MARGIN + 0.5 || dropped.length) {
      dropped.push(column.label);
      continue;
    }
    placed.push({ column, index, x, w });
    x += w;
  }
  const tableW = x - MARGIN;

  const m = (bold: boolean, sz = size) => (t: string) => measure(t, sz, bold);
  const titleSize = size * 1.6;
  const footSize = size * 0.85;
  const top = MARGIN + (look.titles ? titleSize + size * 1.2 : 0);
  const bottom = pageH - MARGIN - (look.titles ? footSize + size : 0);

  const pages: DrawOp[][] = [];
  let ops: DrawOp[] = [];
  let y = top;

  const cellLines = (text: string, w: number, bold = false) =>
    look.wrap ? wrapText(text, w - padX * 2, m(bold)) : [clipText(text, w - padX * 2, m(bold))];

  const headerH = lh + padY * 2;
  const drawHeader = () => {
    ops.push({ op: "fill", x: MARGIN, y, w: tableW, h: headerH, gray: 0.9 });
    for (const p of placed) {
      ops.push({ op: "text", x: p.x + padX, y: y + padY + size, text: clipText(p.column.label, p.w - padX * 2, m(true)), sizePt: size, bold: true, gray: 0.15 });
    }
    gridLines(headerH);
    y += headerH;
  };
  const gridLines = (h: number) => {
    ops.push({ op: "line", x1: MARGIN, y1: y + h, x2: MARGIN + tableW, y2: y + h, widthPt: rule, gray: 0.7 });
    for (const p of placed) ops.push({ op: "line", x1: p.x, y1: y, x2: p.x, y2: y + h, widthPt: rule, gray: 0.8 });
    ops.push({ op: "line", x1: MARGIN, y1: y, x2: MARGIN, y2: y + h, widthPt: rule, gray: 0.8 });
    ops.push({ op: "line", x1: MARGIN + tableW, y1: y, x2: MARGIN + tableW, y2: y + h, widthPt: rule, gray: 0.8 });
  };
  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = top;
    ops.push({ op: "line", x1: MARGIN, y1: y, x2: MARGIN + tableW, y2: y, widthPt: rule, gray: 0.7 });
    drawHeader();
  };

  newPage();
  const barsAt = placed.find((p) => p.column.id === table.barColumn);
  /** The names over their bars: across, or up when one of them is too long for its place. */
  const namesOf = (people: PrintGroup["people"] = []) => {
    if (!barsAt || people.length === 0) return undefined;
    const each = barsAt.w / people.length;
    const small = size * 0.9;
    const up = people.some(({ name, note }) => Math.max(measure(name, small, true), measure(note, small, false)) > each - 2);
    const long = Math.max(...people.map(({ name, note }) => measure(`${name}  `, small, true) + measure(note, small, false)));
    return { people, each, small, up, height: up ? Math.min(long, lh * 10) + padY * 2 : lh * 2 + padY * 2 };
  };
  const groupHeight = (group: PrintGroup) => namesOf(group.people)?.height ?? lh + padY * 2;
  const drawGroup = (group: PrintGroup, again = false) => {
    const groupH = groupHeight(group);
    const names = namesOf(group.people);
    ops.push({ op: "fill", x: MARGIN, y, w: tableW, h: groupH, gray: 0.82 });
    const said = again ? `${group.title} (cont.)` : group.title;
    if (names && barsAt) {
      // What is said of the day is on the wider side of the names, on two lines.
      const [before, after] = [barsAt.x - MARGIN, MARGIN + tableW - barsAt.x - barsAt.w];
      const [tx, room] = before >= after ? [MARGIN + padX, before - padX * 2] : [barsAt.x + barsAt.w + padX, after - padX * 2];
      ops.push({ op: "text", x: tx, y: y + padY + size, text: clipText(said, room, m(true)), sizePt: size, bold: true, gray: 0.1 });
      ops.push({ op: "text", x: tx, y: y + padY + lh + size, text: clipText(group.meta, room, m(false)), sizePt: size, bold: false, gray: 0.35 });
      const { small, each, up } = names;
      names.people.forEach(({ name, note }, i) => {
        const middle = barsAt.x + each * (i + 0.5);
        if (up) {
          const own = clipText(name, groupH - padY * 2, (t) => measure(t, small, true));
          const start = y + groupH - padY;
          const next = measure(`${own}  `, small, true);
          ops.push({ op: "text", x: middle + small * 0.35, y: start, text: own, sizePt: small, bold: true, gray: 0.1, up: true });
          const rest = clipText(note, groupH - padY * 2 - next, (t) => measure(t, small, false));
          if (rest) ops.push({ op: "text", x: middle + small * 0.35, y: start - next, text: rest, sizePt: small, bold: false, gray: 0.35, up: true });
        } else {
          ops.push({ op: "text", x: middle - measure(name, small, true) / 2, y: y + padY + size, text: name, sizePt: small, bold: true, gray: 0.1 });
          ops.push({ op: "text", x: middle - measure(note, small, false) / 2, y: y + padY + lh + size, text: note, sizePt: small, bold: false, gray: 0.35 });
        }
      });
    } else {
      const title = clipText(said, tableW * 0.7, m(true));
      ops.push({ op: "text", x: MARGIN + padX, y: y + padY + size, text: title, sizePt: size, bold: true, gray: 0.1 });
      const tx = MARGIN + padX + measure(title, size, true) + size;
      ops.push({ op: "text", x: tx, y: y + padY + size, text: clipText(group.meta, MARGIN + tableW - tx - padX, m(false)), sizePt: size, bold: false, gray: 0.35 });
    }
    ops.push({ op: "line", x1: MARGIN, y1: y + groupH, x2: MARGIN + tableW, y2: y + groupH, widthPt: rule, gray: 0.7 });
    y += groupH;
  };

  table.groups.forEach((group, gi) => {
    const firstRowH = group.rows[0] ? rowHeight(group.rows[0]) : 0;
    const atTop = y === top + headerH;
    if ((look.newPagePerGroup && gi > 0 && !atTop) || y + groupHeight(group) + firstRowH > bottom) newPage();
    drawGroup(group);

    for (const row of group.rows) {
      let h = rowHeight(row);
      if (y + h > bottom) {
        newPage();
        if (table.barColumn) drawGroup(group, true);
      }
      // A row taller than a whole page is cut at the page bottom.
      h = Math.min(h, bottom - y);
      const gray = row.faded ? 0.55 : 0.1;
      if (row.across !== undefined) {
        wrapText(row.across, tableW - padX * 2, m(false)).forEach((line, i) => ops.push({ op: "text", x: MARGIN + padX, y: y + padY + size + i * lh, text: line, sizePt: size, bold: false, gray: 0.25 }));
        for (const at of [MARGIN, MARGIN + tableW]) ops.push({ op: "line", x1: at, y1: y, x2: at, y2: y + h, widthPt: rule, gray: 0.8 });
        ops.push({ op: "line", x1: MARGIN, y1: y + h, x2: MARGIN + tableW, y2: y + h, widthPt: rule, gray: 0.7 });
        y += h;
        continue;
      }
      if (row.tint) ops.push({ op: "fill", x: MARGIN, y, w: tableW, h, gray: 0.95, color: row.tint, amount: 0.16 });
      if (row.edge) ops.push({ op: "fill", x: MARGIN, y, w: padX * 0.6, h, gray: 0.5, color: row.edge });
      if (look.checkbox) {
        const box = Math.min(size, boxW - padX * 2);
        ops.push({ op: "box", x: MARGIN + (boxW - box) / 2, y: y + padY + (lh - box) / 2, size: box, widthPt: Math.max(0.5, 0.75 * s), ...(row.ticked && { ticked: true }) });
      }
      if (row.bars && barsAt) {
        const each = barsAt.w / row.bars.length;
        const wide = Math.min(each * 0.5, size * 0.9);
        row.bars.forEach((does, i) => does && ops.push({ op: "fill", x: barsAt.x + each * (i + 0.5) - wide / 2, y, w: wide, h, gray: does === "in" ? 0.25 : 0.8 }));
      }
      for (const p of placed) {
        if (row.bars && p === barsAt) continue;
        let cx = p.x + padX;
        let w = p.w;
        if (p.column.id === table.nameColumn && row.indent) {
          cx += row.indent * size;
          w -= row.indent * size;
        }
        if (p.column.id === table.nameColumn && row.dot) {
          const r = size * 0.3;
          ops.push({ op: "dot", x: cx + r, y: y + padY + lh / 2, r, color: row.dot });
          cx += r * 2 + size * 0.35;
          w -= r * 2 + size * 0.35;
        }
        const lines = cellLines((row.cells[p.index] ?? ""), w);
        const fit = Math.max(1, Math.floor((h - padY * 2) / lh + 0.01));
        lines.slice(0, fit).forEach((line, i) => {
          if (line) ops.push({ op: "text", x: cx, y: y + padY + size + i * lh, text: line, sizePt: size, bold: row.bold || p.column.id === table.nameColumn, gray });
        });
      }
      gridLines(h);
      if (look.checkbox) ops.push({ op: "line", x1: MARGIN + boxW, y1: y, x2: MARGIN + boxW, y2: y + h, widthPt: rule, gray: 0.8 });
      y += h;
    }
  });
  pages.push(ops);

  function rowHeight(row: PrintRow): number {
    if (row.across !== undefined) return wrapText(row.across, tableW - padX * 2, m(false)).length * lh + padY * 2;
    if (!look.wrap) return lh + padY * 2;
    let lines = 1;
    for (const p of placed) {
      if (row.bars && p === barsAt) continue;
      const w = p.column.id === table.nameColumn ? p.w - (row.dot ? size * 0.95 : 0) - (row.indent ?? 0) * size : p.w;
      lines = Math.max(lines, cellLines((row.cells[p.index] ?? ""), w).length);
    }
    return lines * lh + padY * 2;
  }

  // Titles and page numbers, now that the page count is known.
  if (look.titles) {
    pages.forEach((page, i) => {
      page.push({ op: "text", x: MARGIN, y: MARGIN + titleSize, text: clipText(table.title, avail * 0.7, m(true, titleSize)), sizePt: titleSize, bold: true, gray: 0.1 });
      if (printedOn) {
        const w = measure(printedOn, footSize, false);
        page.push({ op: "text", x: pageW - MARGIN - w, y: MARGIN + titleSize, text: printedOn, sizePt: footSize, bold: false, gray: 0.4 });
      }
      const label = `Page ${i + 1} of ${pages.length}`;
      const w = measure(label, footSize, false);
      page.push({ op: "text", x: pageW - MARGIN - w, y: pageH - MARGIN, text: label, sizePt: footSize, bold: false, gray: 0.4 });
    });
  }

  return { pageWidthPt: pageW, pageHeightPt: pageH, pages, dropped, scale: s };
}
