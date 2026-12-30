/*
 * Finds the boxes on a page of storyboards drawn on paper, from a scan or a
 * photo of the sheet. The paper around the boxes is filled in from the edges of
 * the picture; what that can't reach is inside a box. Lines drawn by hand have
 * gaps, so it is tried again with the lines thicker and their gaps closed, and
 * the try that gives the most boxes of about one size is the one kept.
 */

export type Corner = [x: number, y: number];
/** Corners from the top left, clockwise. */
export type Quad = [Corner, Corner, Corner, Corner];

type Mask = Uint8Array;
type Size = { w: number; h: number };
/** A patch of the page, with the corners that fit it best. */
type Patch = Size & { x0: number; y0: number; quad: Quad; area: number; count: number; pixels: Int32Array; /** Made by dividing a bigger one. */ divided?: boolean };

/** How much thicker the lines are made, and how long the gaps closed along them. */
const TRIES = [
  { thicker: 0, gap: 0 },
  { thicker: 1, gap: 0 },
  { thicker: 1, gap: 12 },
  { thicker: 2, gap: 20 },
  { thicker: 3, gap: 0 },
];

/** Boxes in reading order, in pixels. `gray` is one byte a pixel; about 900 pixels on the longer side is enough. */
export async function findBoxes(gray: Uint8Array, w: number, h: number): Promise<Quad[]> {
  const size = { w, h };
  const ink = inkOf(gray, size);
  let best: Patch[] = [];
  for (const { thicker, gap } of TRIES) {
    const found = boxesIn(ink, size, thicker, gap);
    const usual = median(found.map((box) => box.area));
    const kept = found.filter((box) => box.area > usual * 0.35);
    if (score(kept) > score(best)) best = kept;
    // It takes a moment, so the page gets one too.
    await new Promise((resolve) => setTimeout(resolve));
  }
  return inReadingOrder(best.map((box) => box.quad));
}

/** Rows from the top, each from the left. */
export function inReadingOrder(quads: Quad[]): Quad[] {
  const boxes = quads.map((quad) => ({ quad, ...boundsOf(quad) })).sort((a, b) => a.y0 - b.y0);
  const rows: { middle: number; h: number; boxes: typeof boxes }[] = [];
  for (const box of boxes) {
    const middle = box.y0 + box.h / 2;
    const row = rows.find((one) => Math.abs(one.middle - middle) < Math.min(one.h, box.h) * 0.5);
    if (row) row.boxes.push(box);
    else rows.push({ middle, h: box.h, boxes: [box] });
  }
  return rows.flatMap((row) => row.boxes.sort((a, b) => a.x0 - b.x0).map((box) => box.quad));
}

function boundsOf(quad: Quad) {
  const [xs, ys] = [quad.map((p) => p[0]), quad.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  return { x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

const median = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

/** Many boxes of about one size are a sheet of frames. Much bigger ones among them are likely wrong. */
function score(boxes: Patch[]): number {
  const usual = median(boxes.map((box) => box.area));
  let sum = 0;
  for (const { area, divided } of boxes) {
    if (area > usual * 0.6 && area < usual * 1.7) sum += divided ? 0.95 : 1;
    if (area > usual * 2.2) sum -= 0.5;
  }
  return sum;
}

/* ---------- masks: 1 where something is ---------- */

/** What is darker than the paper around it, so a shadow over the page doesn't count. */
function inkOf(gray: Uint8Array, { w, h }: Size): Mask {
  // Sums of everything above and to the left give the average of any rectangle at once.
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += gray[y * w + x]!;
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1]! + row;
    }
  }
  const reach = Math.round(Math.max(w, h) / 28);
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const top = Math.max(0, y - reach) * (w + 1);
    const bottom = Math.min(h, y + reach + 1) * (w + 1);
    for (let x = 0; x < w; x += 1) {
      const left = Math.max(0, x - reach);
      const right = Math.min(w, x + reach + 1);
      const around = (sums[bottom + right]! - sums[top + right]! - sums[bottom + left]! + sums[top + left]!) / ((right - left) * ((bottom - top) / (w + 1)));
      if (gray[y * w + x]! < around - Math.max(9, around * 0.075)) ink[y * w + x] = 1;
    }
  }
  return ink;
}

/** Runs over every row, then every column: `each` gets the first place, the step to the next, and how many there are. */
function alongLines({ w, h }: Size, rows: (from: number, step: number, count: number) => void, columns = rows): void {
  for (let y = 0; y < h; y += 1) rows(y * w, 1, w);
  for (let x = 0; x < w; x += 1) columns(x, w, h);
}

/** Everything made bigger by some pixels on every side. */
function grown(mask: Mask, size: Size, by: number): Mask {
  const spread = (from: Mask, to: Mask) => (start: number, step: number, count: number) => {
    const end = start + (count - 1) * step;
    for (const [at, dir] of [[start, step], [end, -step]] as const) {
      let since = by + 1;
      for (let i = 0, p = at; i < count; i += 1, p += dir) {
        since = from[p] ? 0 : since + 1;
        if (since <= by) to[p] = 1;
      }
    }
  };
  const wide = new Uint8Array(mask.length);
  const out = new Uint8Array(mask.length);
  alongLines(size, spread(mask, wide), () => {});
  alongLines(size, () => {}, spread(wide, out));
  return out;
}

/** Short gaps along rows and columns closed, without joining lines that run side by side. */
function bridged(mask: Mask, size: Size, gap: number): Mask {
  const out = mask.slice();
  alongLines(size, (start, step, count) => {
    let last = -Infinity;
    for (let i = 0; i < count; i += 1) {
      if (!mask[start + i * step]) continue;
      if (i - last > 1 && i - last <= gap) for (let j = last + 1; j < i; j += 1) out[start + j * step] = 1;
      last = i;
    }
  });
  return out;
}

/** Fills from places outwards until a wall, marking what it reaches in `reached`. Gives back the pixels. */
function fill(from: Iterable<number>, walls: Mask, reached: Mask, { w, h }: Size, order: Int32Array): Int32Array {
  let count = 0;
  const go = (p: number) => {
    if (walls[p] || reached[p]) return;
    reached[p] = 1;
    order[count++] = p;
  };
  for (const p of from) go(p);
  for (let i = 0; i < count; i += 1) {
    const p = order[i]!;
    const x = p % w;
    if (x > 0) go(p - 1);
    if (x < w - 1) go(p + 1);
    if (p >= w) go(p - w);
    if (p < w * (h - 1)) go(p + w);
  }
  return order.subarray(0, count);
}

const opposite = (mask: Mask): Mask => mask.map((one) => (one ? 0 : 1));

/** The separate patches of what isn't a wall, but for specks. */
function patches(walls: Mask, size: Size, least: number): Int32Array[] {
  const seen = new Uint8Array(walls.length);
  const order = new Int32Array(walls.length);
  const out: Int32Array[] = [];
  for (let p = 0; p < walls.length; p += 1) {
    if (walls[p] || seen[p]) continue;
    const pixels = fill([p], walls, seen, size, order);
    if (pixels.length > least) out.push(pixels.slice());
  }
  return out;
}

/* ---------- patches that are boxes ---------- */

function patchOf(pixels: Int32Array, w: number): Patch {
  let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
  // The corners are the pixels farthest along the two diagonals.
  const far = [-Infinity, -Infinity, -Infinity, -Infinity];
  const quad: Quad = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (const p of pixels) {
    const x = p % w;
    const y = (p - x) / w;
    for (let i = 0; i < 4; i += 1) {
      const along = (i === 1 || i === 2 ? x : -x) + (i >= 2 ? y : -y);
      if (along <= far[i]!) continue;
      far[i] = along;
      quad[i] = [x, y];
    }
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const area = Math.abs(quad.reduce((sum, [x, y], i) => sum + x * quad[(i + 1) % 4]![1] - y * quad[(i + 1) % 4]![0], 0) / 2);
  return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, quad, area, count: pixels.length, pixels };
}

/** A patch without what hangs from it by a thin thread, such as a note that touches the border. */
function withoutThreads(patch: Patch, size: Size, thread: number, least: number): Patch[] {
  // Worked out on a piece of the page just big enough, with room around for what is outside.
  const pad = thread + 1;
  const piece = { w: patch.w + 2 * pad, h: patch.h + 2 * pad };
  const shift = (p: number) => ((p / size.w) | 0) * piece.w - patch.y0 * piece.w + pad * piece.w + (p % size.w) - patch.x0 + pad;
  const outside = new Uint8Array(piece.w * piece.h).fill(1);
  for (const p of patch.pixels) outside[shift(p)] = 0;
  const core = opposite(grown(outside, piece, thread));
  const kept = grown(core, piece, thread);
  const walls = outside.map((one, i) => (one || !kept[i] ? 1 : 0));
  return patches(walls, piece, least).map((pixels) => patchOf(pixels.map((p) => (((p / piece.w) | 0) - pad + patch.y0) * size.w + (p % piece.w) - pad + patch.x0), size.w));
}

/** Four-sided, and big enough to be a frame. */
function isBox({ w, h, area, count }: Patch, page: Size): boolean {
  const filled = count / Math.max(1, area);
  return count > page.w * page.h * 0.008 && w > page.w * 0.09 && h > page.h * 0.05 && filled > 0.86 && filled < 1.14 && area / (w * h) > 0.72 && w / h > 0.12 && w / h < 9;
}

const hasFrameShape = ({ w, h }: Size): boolean => w / h > 0.4 && w / h < 4.2;

function boxesIn(ink: Mask, page: Size, thicker: number, gap: number): Patch[] {
  const { w, h } = page;
  const all = w * h;
  const least = all * 0.004;
  const thick = thicker ? grown(ink, page, thicker) : ink;
  const walls = gap ? bridged(thick, page, gap) : thick;
  const order = new Int32Array(all);
  /** The patches the paper around, once filled in, leaves over. */
  const leftOver = (paper: Mask) => patches(paper, page, least).flatMap((pixels) => withoutThreads(patchOf(pixels, w), page, Math.max(3, Math.round(w / 130)), least));

  const edges: number[] = [];
  for (let x = 0; x < w; x += 1) edges.push(x, all - w + x);
  for (let y = 0; y < h; y += 1) edges.push(y * w, y * w + w - 1);
  const paper = new Uint8Array(all);
  fill(edges, walls, paper, page, order);

  const found: Patch[] = [];
  for (const patch of leftOver(paper)) {
    if (patch.w * patch.h > all * 0.4 && patch.count > all * 0.25) {
      // As big as this it may be the sheet itself, photographed on a table. Then the boxes are in it.
      const inside = boxesOnSheet(patch, walls, page, leftOver, order);
      if (inside.length > 1 || (inside[0] && (inside[0].area > all * 0.12 || divided(inside[0], ink, page).length > 1))) {
        found.push(...inside);
        continue;
      }
    }
    if (isBox(patch, page)) found.push(patch);
  }
  return found
    .map((box): Patch => ({ ...box, quad: box.quad.map(([x, y], i) => [x + (i === 0 || i === 3 ? thicker : -thicker), y + (i < 2 ? thicker : -thicker)]) as Quad }))
    .flatMap((box) => (box.area > all * 0.05 ? divided(box, ink, page) : [box]))
    .filter(hasFrameShape);
}

/** The boxes on a sheet that isn't the whole picture: its paper is filled in from a little inside its edge. */
function boxesOnSheet(sheet: Patch, walls: Mask, page: Size, leftOver: (paper: Mask) => Patch[], order: Int32Array): Patch[] {
  const outside = new Uint8Array(walls.length).fill(1);
  for (const p of sheet.pixels) outside[p] = 0;
  let best: Patch[] = [];
  for (const inset of [8, 24, 40]) {
    const edge = grown(outside, page, inset);
    const wider = grown(outside, page, inset + 4);
    const seeds = sheet.pixels.filter((p) => !edge[p] && wider[p]);
    const paper = edge.slice();
    fill(seeds, walls, paper, page, order);
    const inside = leftOver(paper).filter((box) => isBox(box, page) && box.w * box.h < sheet.w * sheet.h * 0.85);
    if (score(inside) > score(best)) best = inside;
  }
  return best;
}

/* ---------- boxes that share their borders ---------- */

/** A place in a four-sided shape: 0 to 1 across, and 0 to 1 down. */
export const within = ([a, b, c, d]: Quad, across: number, down: number): Corner =>
  [0, 1].map((i) => (a[i]! * (1 - across) + b[i]! * across) * (1 - down) + (d[i]! * (1 - across) + c[i]! * across) * down) as Corner;

/** A line that runs all the way across: where it is, and how much it leans. */
type Divider = { at: number; lean: number };

/** Lines in a box from side to side, going down it or, not `down`, across. */
function dividers(box: Patch, ink: Mask, page: Size, down: boolean): Divider[] {
  const [length, reach] = down ? [box.w, box.h] : [box.h, box.w];
  const isInk = (x: number, y: number) => {
    for (let d = -2; d <= 2; d += 1) if (ink[down ? y * page.w + x + d : (y + d) * page.w + x]) return true;
    return false;
  };
  /** How much of the line is there. Given up on when it is clearly none. */
  const share = (at: number, lean: number) => {
    let [seen, hit] = [0, 0];
    for (let j = Math.round(reach * 0.02); j < reach * 0.98; j += 3) {
      const along = j / reach;
      const here = at + lean * (along - 0.5);
      const [x, y] = down ? within(box.quad, here, along) : within(box.quad, along, here);
      seen += 1;
      if (isInk(Math.round(x), Math.round(y))) hit += 1;
      if (seen > 20 && hit / seen < 0.6) break;
    }
    return hit / seen;
  };
  const lines: { from: number; to: number; share: number; lean: number }[] = [];
  for (let i = Math.round(length * 0.08); i < length * 0.92; i += 1) {
    const at = i / length;
    let best = { share: 0, lean: 0 };
    for (let step = -8; step <= 8; step += 1) {
      const lean = step * 0.006;
      const there = share(at, lean);
      if (there > best.share) best = { share: there, lean };
    }
    if (best.share <= 0.9) continue;
    const last = lines[lines.length - 1];
    if (!last || at - last.to >= 0.03) lines.push({ from: at, to: at, ...best });
    else {
      last.to = at;
      if (best.share > last.share) Object.assign(last, best);
    }
  }
  return lines.map(({ from, to, lean }) => ({ at: (from + to) / 2, lean }));
}

/** The lines that divide it evenly, in as many parts as there are lines for. */
function evenly(lines: Divider[]): Divider[] {
  for (let parts = 8; parts > 1; parts -= 1) {
    const set: Divider[] = [];
    for (let i = 1; i < parts; i += 1) {
      const off = (line: Divider) => Math.abs(line.at - i / parts);
      const near = lines.filter((line) => off(line) < 0.22 / parts).sort((a, b) => off(a) - off(b))[0];
      if (near) set.push(near);
    }
    if (set.length === parts - 1) return set;
  }
  return [];
}

/** A box, or the boxes in it when lines divide it. */
function divided(box: Patch, ink: Mask, page: Size): Patch[] {
  const [down, across] = [evenly(dividers(box, ink, page, true)), evenly(dividers(box, ink, page, false))];
  if (down.length === 0 && across.length === 0) return [box];
  // A drawing has lines too. A single frame counts as divided only both ways.
  if (box.area < page.w * page.h * 0.2 && hasFrameShape(box) && !(down.length > 0 && across.length > 0)) return [box];
  const edges = (lines: Divider[]) => [{ at: 0, lean: 0 }, ...lines, { at: 1, lean: 0 }];
  const [columns, rows] = [edges(down), edges(across)];
  /** Where two of the lines cross. */
  const crossing = (column: Divider, row: Divider) => {
    let [x, y] = [column.at, row.at];
    for (let i = 0; i < 4; i += 1) {
      x = column.at + column.lean * (y - 0.5);
      y = row.at + row.lean * (x - 0.5);
    }
    return within(box.quad, x, y);
  };
  const out: Patch[] = [];
  for (let r = 1; r < rows.length; r += 1)
    for (let c = 1; c < columns.length; c += 1) {
      const quad: Quad = [crossing(columns[c - 1]!, rows[r - 1]!), crossing(columns[c]!, rows[r - 1]!), crossing(columns[c]!, rows[r]!), crossing(columns[c - 1]!, rows[r]!)];
      const part = boundsOf(quad);
      if (part.w < page.w * 0.08 || part.h < page.h * 0.05 || part.w / part.h > 2.9 || part.w / part.h < 0.35) return [box];
      out.push({ ...part, quad, area: part.w * part.h, count: part.w * part.h, pixels: box.pixels, divided: true });
    }
  return out;
}
