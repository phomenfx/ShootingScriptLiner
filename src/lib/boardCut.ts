/*
 * Cutting drawings out of a page of storyboards: the boxes of a grid, and the
 * piece of a picture in a box, straightened when the page was photographed at an angle.
 */
import { within, type Corner, type Quad } from "./findBoxes";

/** Boxes in even rows. The gaps are percent of the whole width and height. */
export type BoardGrid = { across: number; down: number; gapAcross: number; gapDown: number };

/** The sheets most boards are drawn on have two rows of six. */
export const USUAL_GRID: BoardGrid = { across: 6, down: 2, gapAcross: 2, gapDown: 8 };
export const MOST_ACROSS = 12;
export const MOST_GAP = 30;

/** The boxes of a grid that fills an area, row by row. */
export function gridBoxes(area: Quad, { across, down, gapAcross, gapDown }: BoardGrid): Quad[] {
  const [gapX, gapY] = [gapAcross / 100, gapDown / 100];
  const [w, h] = [(1 - gapX * (across - 1)) / across, (1 - gapY * (down - 1)) / down];
  if (w <= 0 || h <= 0) return [];
  return Array.from({ length: across * down }, (_, i): Quad => {
    const x = (i % across) * (w + gapX);
    const y = Math.floor(i / across) * (h + gapY);
    return [within(area, x, y), within(area, x + w, y), within(area, x + w, y + h), within(area, x, y + h)];
  });
}

const distance = (a: Corner, b: Corner): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The grid that boxes in reading order look like, and the area it fills. */
export function gridOf(boxes: Quad[]): { area: Quad; grid: BoardGrid } | null {
  if (boxes.length < 2) return null;
  const rows: Quad[][] = [];
  boxes.forEach((box, i) => {
    if (i > 0 && box[0][0] > boxes[i - 1]![0][0]) rows[rows.length - 1]!.push(box);
    else rows.push([box]);
  });
  const longest = rows.reduce((a, b) => (b.length > a.length ? b : a));
  const firsts = rows.map((row) => row[0]!);
  /** The average gap between boxes, as a share of the whole. */
  const gap = (gaps: number[], whole: number) => (gaps.length === 0 || whole === 0 ? 0 : Math.max(0, Math.min(MOST_GAP, Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length / whole) * 100))));
  const corners = boxes.flat();
  const farthest = (by: (p: Corner) => number) => [...corners.reduce((a, b) => (by(b) < by(a) ? b : a))] as Corner;
  return {
    area: [farthest(([x, y]) => x + y), farthest(([x, y]) => y - x), farthest(([x, y]) => -x - y), farthest(([x, y]) => x - y)],
    grid: {
      across: Math.min(MOST_ACROSS, longest.length),
      down: Math.min(MOST_ACROSS, rows.length),
      gapAcross: gap(longest.slice(1).map((box, i) => distance(longest[i]![1], box[0])), distance(longest[0]![0], longest[longest.length - 1]![1])),
      gapDown: gap(firsts.slice(1).map((box, i) => distance(firsts[i]![3], box[0])), distance(firsts[0]![0], firsts[firsts.length - 1]![3])),
    },
  };
}

/** How wide and tall the drawing in a box is, in pixels: the average of its sides. */
export const cutSize = ([a, b, c, d]: Quad): { width: number; height: number } => ({
  width: Math.max(1, Math.round((distance(a, b) + distance(d, c)) / 2)),
  height: Math.max(1, Math.round((distance(a, d) + distance(b, c)) / 2)),
});

/** Where each place of a flat picture is in the page: a square seen at an angle, worked out from its four corners. */
export function seenFrom([a, b, c, d]: Quad): (across: number, down: number) => Corner {
  const [ex, ey] = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]];
  const [bx, by, dx, dy] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]];
  const all = bx * dy - dx * by;
  const g = all === 0 ? 0 : (ex * dy - dx * ey) / all;
  const h = all === 0 ? 0 : (bx * ey - ex * by) / all;
  const [px, py, qx, qy] = [b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], d[0] - a[0] + h * d[0], d[1] - a[1] + h * d[1]];
  return (u, v) => {
    const depth = g * u + h * v + 1;
    return [(px * u + qx * v + a[0]) / depth, (py * u + qy * v + a[1]) / depth];
  };
}

type Pixels = { data: Uint8ClampedArray; width: number; height: number };

/** The piece of a page in a box, straight. */
export function cutBox(page: Pixels, box: Quad): Pixels {
  const { width, height } = cutSize(box);
  const place = seenFrom(box);
  const data = new Uint8ClampedArray(width * height * 4);
  const inside = (value: number, most: number) => Math.max(0, Math.min(most - 1.001, value));
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [u, v] = place((x + 0.5) / width, (y + 0.5) / height);
      const [px, py] = [inside(u - 0.5, page.width), inside(v - 0.5, page.height)];
      const [x0, y0] = [Math.floor(px), Math.floor(py)];
      const [right, low] = [px - x0, py - y0];
      const from = (y0 * page.width + x0) * 4;
      const to = (y * width + x) * 4;
      const under = page.width * 4;
      for (let i = from; i < from + 3; i += 1) {
        const top = page.data[i]! * (1 - right) + page.data[i + 4]! * right;
        const bottom = page.data[i + under]! * (1 - right) + page.data[i + under + 4]! * right;
        data[to + i - from] = top * (1 - low) + bottom * low;
      }
      data[to + 3] = 255;
    }
  return { data, width, height };
}
