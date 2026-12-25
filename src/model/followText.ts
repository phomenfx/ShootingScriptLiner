/*
 * Moves the marks of a script to where their text is in an updated one. Each
 * end of a line goes with the text beside it, so text added in between makes the
 * line longer. A passage that now crosses a page is split with "(cont.)", and
 * pieces that fit on one page again are joined. Whatever isn't sure keeps its
 * place on its page and is listed to check.
 */
import { newId } from "../lib/ids";
import type { Draft, TextMatch } from "./textMatch";
import type { LineMark, Mark, Point, Project, SegmentStyle } from "./types";

/** A mark to look at after an update, and why. */
export type MarkToCheck = { id: string; reason: string };
/** `revised`: the shots whose own text was changed, cut or added to, rather than only moved. */
export type Followed = { marks: Mark[]; check: MarkToCheck[]; moved: number; revised: string[] };

type PageSize = { heightPt: number };
/** A line of text with its place in points. */
type Place = { page: number; top: number; bottom: number };
type Spot = Point & { page: number };

const REASON = {
  scan: "This page has no text to compare, so it stayed as it was.",
  noText: "There is no text beside it to follow.",
  notFound: "Its text wasn't found in the new script.",
  rewritten: "Most of its text was rewritten.",
  apart: "Its text is in different places now.",
  start: "The text at its start was cut or rewritten.",
  end: "The text at its end was cut or rewritten.",
  longer: "A lot of text was added inside it.",
  pieces: "It has pieces that look different and no longer cross a page.",
  carriesOn: "It ran on to the next page, and its text no longer does.",
};

/** Lines that run off a page stop this far from its edge. */
const MARGIN_PT = 18;
/** How far past the text a line's middle may be to count as beside it. */
const SLACK_PT = 1;
/** Ends that move less than this haven't moved. */
const STILL_PT = 0.75;
/** At least this much of a line's text has to be found. */
const MOST = 0.4;

/** What a page break puts in: (MORE), a name with (CONT'D), CONTINUED. */
const PAGE_BREAK = /\(CONT['’]?D\.?\)\W*$|^\W*\(?(\d+[A-Z]?\W+)?(MORE|CONTINUED)\b[\W\d]*$/i;
/** The words of some lines of a draft, however they wrap and wherever the pages end. */
const wordsOf = (draft: Draft, rows: number[]): string =>
  rows
    .map((i) => draft.rows[i]!)
    .filter((row) => !PAGE_BREAK.test(draft.pages[row.page]!.lines[row.line]!.text))
    .flatMap((row) => draft.words.slice(row.from, row.to).map((word) => word.key))
    .join("");

const before = (a: { page: number; y: number }, b: { page: number; y: number }) => a.page - b.page || a.y - b.y;

export function followText(project: Project, match: TextMatch, oldPages: PageSize[], newPages: PageSize[], pageMap: number[]): Followed {
  const placesOf = (draft: TextMatch["old"], sizes: PageSize[]): Place[] =>
    draft.rows.map((row) => {
      const line = draft.pages[row.page]!.lines[row.line]!;
      const height = sizes[row.page]!.heightPt;
      return { page: row.page + 1, top: line.top * height, bottom: line.bottom * height };
    });
  const [was, now] = [placesOf(match.old, oldPages), placesOf(match.now, newPages)];
  const oldHeight = (page: number) => oldPages[page - 1]?.heightPt ?? 792;
  const newHeight = (page: number) => newPages[page - 1]?.heightPt ?? 792;
  const hasText = new Set(was.map((place) => place.page));
  const check: MarkToCheck[] = [];
  let moved = 0;
  const revised = new Set<string>();

  /** Whether lines of the old draft now read differently, or have others in between. */
  const readsNew = (rows: number[]): boolean => {
    const [first, last] = [match.rows[rows[0]!], match.rows[rows[rows.length - 1]!]];
    if (!first || !last || last.to < first.from) return true;
    return wordsOf(match.old, rows) !== wordsOf(match.now, Array.from({ length: last.to - first.from + 1 }, (_, i) => first.from + i));
  };

  /** Room above and below a line of text, up to the next text or the edge of the page. */
  const room = (places: Place[], i: number, height: number) => {
    const [place, above, below] = [places[i]!, places[i - 1], places[i + 1]];
    return {
      above: place.top - (above?.page === place.page ? above.bottom : 0),
      below: (below?.page === place.page ? below.top : height) - place.bottom,
    };
  };

  /** Whether all text of an old page is in the same places on the page it went to. */
  const isSamePage = (page: number) =>
    hasText.has(page) &&
    was.every((place, i) => {
      if (place.page !== page) return true;
      const row = match.rows[i];
      const to = row && now[row.from]!;
      return !!row?.sure && to!.page === pageMap[page - 1] && Math.abs(to!.top - place.top) < STILL_PT;
    });

  /** Keeps a mark where it is on its page, wherever that page went. */
  const stay = <T extends Mark>(mark: T): T => {
    const page = pageMap[mark.page - 1] ?? mark.page;
    return page === mark.page ? mark : { ...mark, page };
  };

  /** Where a spot is now, going by one line of text. */
  const goWith = (spot: Spot, i: number): Spot => {
    const [from, to] = [now[match.rows[i]!.from]!, now[match.rows[i]!.to]!];
    const old = was[i]!;
    const [oldRoom, up, down] = [room(was, i, oldHeight(old.page)), room(now, match.rows[i]!.from, newHeight(from.page)), room(now, match.rows[i]!.to, newHeight(to.page))];
    const fit = (by: number, had: number, has: number) => (by <= has || has >= had - 1 ? by : Math.max(3, has));
    if (spot.y <= old.top) return { ...spot, page: from.page, y: from.top - fit(old.top - spot.y, oldRoom.above, up.above) };
    if (spot.y >= old.bottom) return { ...spot, page: to.page, y: to.bottom + fit(spot.y - old.bottom, oldRoom.below, down.below) };
    if (from.page !== to.page) return { ...spot, page: from.page, y: from.top + spot.y - old.top };
    return { ...spot, page: from.page, y: from.top + ((spot.y - old.top) / (old.bottom - old.top)) * (to.bottom - from.top) };
  };

  /* ---------- lines ---------- */

  const isDown = (line: LineMark) => line.points.every((point, i) => i === 0 || point.y >= line.points[i - 1]!.y);
  const runsOn = (line: LineMark) =>
    line.marginContinuation === "bottom" || (line.marginContinuation === "top" && line.points[line.points.length - 1]!.y >= oldHeight(line.page) - MARGIN_PT - 4);
  const lines = project.marks.filter((mark): mark is LineMark => mark.kind === "line");
  /** The piece on the next page, when there is exactly one. */
  const nextPiece = (line: LineMark) => {
    if (!line.shotId || !isDown(line) || !runsOn(line)) return undefined;
    const pieces = lines.filter((other) => other.shotId === line.shotId && other.page === line.page + 1 && other.marginContinuation === "top" && isDown(other));
    const from = lines.filter((other) => other.shotId === line.shotId && other.page === line.page && isDown(other) && runsOn(other));
    return pieces.length === 1 && from.length === 1 ? pieces[0] : undefined;
  };

  /** Moves a line, given as its pieces from the top. Returns the pieces it has now, or why it stays. */
  const followLine = (chain: LineMark[]): { pieces: LineMark[]; note?: string } | { stays: string } => {
    const first = chain[0]!;
    const last = chain[chain.length - 1]!;
    // One run of points, without the ends that only met the edge of a page.
    const spots: Spot[] = [];
    const styles: (SegmentStyle | null)[] = [];
    chain.forEach((piece, k) => {
      const points = piece.points.slice(k > 0 ? 1 : 0, k < chain.length - 1 ? -1 : undefined);
      points.forEach((point) => spots.push({ ...point, page: piece.page }));
      for (let s = k > 0 ? 1 : 0; s < piece.points.length - 1; s += 1) styles.push(piece.segments?.[s] ?? null);
    });
    const order = [...spots].sort(before);
    const [top, bottom] = [order[0]!, order[order.length - 1]!];
    const beside = was.flatMap((place, i) => {
      const middle = { page: place.page, y: (place.top + place.bottom) / 2 };
      return before({ ...top, y: top.y - SLACK_PT }, middle) <= 0 && before(middle, { ...bottom, y: bottom.y + SLACK_PT }) <= 0 ? [i] : [];
    });
    if (beside.length === 0) return { stays: hasText.has(first.page) ? REASON.noText : REASON.scan };
    if (first.shotId && !revised.has(first.shotId) && readsNew(beside)) revised.add(first.shotId);
    const found = beside.filter((i) => match.rows[i]?.sure);
    if (found.length === 0) return { stays: REASON.notFound };
    if (found.length < beside.length * MOST) return { stays: REASON.rewritten };
    if (found.some((i, k) => k > 0 && match.rows[i]!.from < match.rows[found[k - 1]!]!.from)) return { stays: REASON.apart };
    const [a, z] = [found[0]!, found[found.length - 1]!];
    const [from, to] = [match.rows[a]!.from, match.rows[z]!.to];

    let note = beside[0] !== a ? REASON.start : beside[beside.length - 1] !== z ? REASON.end : undefined;
    if (to - from + 1 > beside.length * 2 + 8) note = REASON.longer;

    const nearest = (spot: Spot) => {
      const off = (i: number) => (was[i]!.page === spot.page ? Math.max(was[i]!.top - spot.y, spot.y - was[i]!.bottom, 0) : 1e4 * Math.abs(was[i]!.page - spot.page));
      return found.reduce((best, i) => (off(i) < off(best) ? i : best));
    };
    const place = spots.map((spot): Spot => {
      const i = spot === top ? a : spot === bottom ? z : nearest(spot);
      // The text this end was beside is gone: end at the text that is left.
      if (spot === top && beside[0] !== a) return goWith({ ...spot, page: was[a]!.page, y: was[a]!.top }, a);
      if (spot === bottom && beside[beside.length - 1] !== z) return goWith({ ...spot, page: was[z]!.page, y: was[z]!.bottom }, z);
      return goWith(spot, i);
    });

    // An end that ran off its page, with nothing drawn on the next one.
    const openEnd = runsOn(last) && isDown(last);
    const openStart = first.marginContinuation === "top" && isDown(first);
    if (openEnd && now[to + 1]?.page !== now[to]!.page) place[place.length - 1]!.y = newHeight(now[to]!.page) - MARGIN_PT;
    else if (openEnd) note ??= REASON.carriesOn;
    if (openStart && now[from - 1]?.page !== now[from]!.page) place[0]!.y = MARGIN_PT;

    if (place.every((spot, i) => spot.page === spots[i]!.page && Math.abs(spot.y - spots[i]!.y) < STILL_PT)) return { pieces: chain, note };

    // Cut at every page it crosses.
    const parts: { page: number; points: Point[]; segments: (SegmentStyle | null)[] }[] = [];
    place.forEach((spot, i) => {
      const point = { x: spot.x, y: Math.min(newHeight(spot.page) - 2, Math.max(2, spot.y)) };
      const part = parts[parts.length - 1];
      if (!part) return void parts.push({ page: spot.page, points: [point], segments: [] });
      const style = styles[i - 1] ?? null;
      if (part.page === spot.page) {
        part.points.push(point);
        part.segments.push(style);
        return;
      }
      const down = spot.page > part.page ? 1 : -1;
      const start = part.points[part.points.length - 1]!;
      const [leave, enter] = [(page: number) => (down > 0 ? newHeight(page) - MARGIN_PT : MARGIN_PT), (page: number) => (down > 0 ? MARGIN_PT : newHeight(page) - MARGIN_PT)];
      const steps = Math.abs(spot.page - part.page);
      const xAt = (k: number) => start.x + ((point.x - start.x) * k) / (steps + 1);
      part.points.push({ x: xAt(1), y: leave(part.page) });
      part.segments.push(style);
      for (let k = 1; k < steps; k += 1) {
        const page = part.page + down * k;
        parts.push({ page, points: [{ x: xAt(k), y: enter(page) }, { x: xAt(k + 1), y: leave(page) }], segments: [style] });
      }
      parts.push({ page: spot.page, points: [{ x: xAt(steps), y: enter(spot.page) }, point], segments: [style] });
    });
    if (new Set(parts.map((part) => part.page)).size < parts.length) return { stays: REASON.apart };

    const looks = (piece: LineMark) => JSON.stringify([piece.color, piece.stroke, piece.segments, piece.caption.text]);
    if (parts.length < chain.length && chain.some((piece) => looks(piece) !== looks(first))) return { stays: REASON.pieces };

    const topPage = Math.min(...parts.map((part) => part.page));
    const pieces = parts.map((part, k): LineMark => {
      const base = chain[k];
      const piece: LineMark = base ? { ...base } : { ...structuredClone(first), id: newId() };
      // The caption of a new piece starts at its usual place.
      if (!base) piece.caption = Object.fromEntries(Object.entries(piece.caption).filter(([key]) => key !== "offset")) as LineMark["caption"];
      piece.page = part.page;
      piece.points = part.points;
      if (part.segments.some(Boolean)) piece.segments = part.segments;
      else delete piece.segments;
      delete piece.marginContinuation;
      if (part.page !== topPage || (openStart && k === 0)) piece.marginContinuation = "top";
      else if (parts.length > 1 || (openEnd && now[to + 1]?.page !== now[to]!.page)) piece.marginContinuation = "bottom";
      return piece;
    });
    return { pieces, note };
  };

  /* ---------- everything else ---------- */

  /** Notes, shapes and pictures go along with the text beside them. */
  const followBox = (mark: Exclude<Mark, LineMark>): Mark => {
    const asset = mark.kind === "image" ? project.assets.find((item) => item.id === mark.assetId) : undefined;
    const [top, bottom] =
      mark.kind === "text" ? [mark.y - mark.style.sizePt, mark.y] : [mark.y, mark.y + (mark.kind === "shape" ? mark.heightPt : asset ? (mark.widthPt * asset.heightPx) / asset.widthPx : 0)];
    let best: number | undefined;
    let nearest = Infinity;
    was.forEach((place, i) => {
      if (place.page !== mark.page) return;
      const off = Math.max(place.top - bottom, top - place.bottom, 0);
      if (off >= nearest) return;
      nearest = off;
      best = i;
    });
    if (best === undefined) return stay(mark);
    const row = match.rows[best];
    if (!row?.sure) {
      check.push({ id: mark.id, reason: "The text beside it was cut or rewritten." });
      return stay(mark);
    }
    const place = now[row.from]!;
    const by = place.top - was[best]!.top;
    if (place.page === mark.page && Math.abs(by) < STILL_PT) return mark;
    const lowest = Math.max(0, newHeight(place.page) - (bottom - top));
    const y = mark.y - top + Math.min(lowest, Math.max(0, top + by));
    return { ...mark, page: place.page, y };
  };

  const done = new Map<string, LineMark[]>();
  const later = new Set(lines.flatMap((line) => nextPiece(line)?.id ?? []));
  for (const line of lines) {
    if (later.has(line.id)) continue;
    const chain = [line];
    for (let next = nextPiece(line); next; next = nextPiece(next)) chain.push(next);
    const result = followLine(chain);
    if ("stays" in result) {
      for (const piece of chain) done.set(piece.id, [stay(piece)]);
      if (result.stays !== REASON.noText || !chain.every((piece) => isSamePage(piece.page))) check.push({ id: line.id, reason: result.stays });
      continue;
    }
    // Each piece keeps its place in the drawing order; new ones go right after the last.
    chain.forEach((piece, k) => done.set(piece.id, k === chain.length - 1 ? result.pieces.slice(k) : result.pieces.slice(k, k + 1)));
    if (result.note) check.push({ id: result.pieces[0]!.id, reason: result.note });
  }

  const marks = project.marks.flatMap((mark): Mark[] => {
    const next = mark.kind === "line" ? done.get(mark.id)! : [followBox(mark)];
    if (next.length !== 1 || next[0] !== mark) moved += 1;
    return next;
  });
  return { marks, check, moved, revised: [...revised] };
}
