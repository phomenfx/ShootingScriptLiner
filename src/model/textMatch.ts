/*
 * Where the text of one draft of a script is in another. Scenes are paired
 * first, by their headings and words. Then the words of each pair are lined up
 * in order, so text that wraps differently still matches. Last, passages that
 * went to another scene are looked for by themselves.
 *
 * Words are compared loosely: punctuation, capitals and the letters text
 * recognition mixes up don't count, and one wrong letter in a longer word is fine.
 */
import type { PageText } from "./findText";
import { isPageHeader } from "./scriptCompare";
import { parseSceneHeading, type FoundHeading } from "./sceneDetect";

/** A line of text in a draft: its page (from 0) and its place on it. */
export type TextPlace = { page: number; line: number };

type Word = { key: string; row: number };
type Row = TextPlace & { from: number; to: number };
export type DraftScene = { heading: string; from: number; to: number; found?: FoundHeading };
type Scene = DraftScene;
/** A draft as one run of words, with the text line of each. `rows` leaves out page numbers and running headers. */
export type Draft = { pages: PageText[]; rows: Row[]; words: Word[]; scenes: Scene[]; rowAt: Map<string, number> };

/** Words as compared: letters and digits only, with those recognition mixes up made one. */
const keyOf = (word: string) =>
  word
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}|]/gu, "")
    .replace(/[l1|!]/g, "i")
    .replace(/0/g, "o")
    .replace(/5/g, "s")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");

const at = (page: number, line: number) => `${page}:${line}`;

export function readDraft(pages: PageText[]): Draft {
  const header = isPageHeader(pages.map((page) => page.lines.map((line) => line.text)));
  const rows: Row[] = [];
  const words: Word[] = [];
  const scenes: Scene[] = [{ heading: "", from: 0, to: 0 }];
  pages.forEach((page, p) =>
    page.lines.forEach((line, i) => {
      if (header(p, i)) return;
      const keys = line.text.split(/[\s\-–—/]+/).map(keyOf).filter(Boolean);
      if (keys.length === 0) return;
      const found = parseSceneHeading(line.text);
      if (found) {
        scenes[scenes.length - 1]!.to = words.length;
        scenes.push({ heading: keyOf(`${found.heading.indicator}${found.heading.location}${found.heading.time}`), from: words.length, to: 0, found: { ...found, page: p + 1 } });
      }
      const from = words.length;
      for (const key of keys) words.push({ key, row: rows.length });
      rows.push({ page: p, line: i, from, to: words.length });
    })
  );
  scenes[scenes.length - 1]!.to = words.length;
  return { pages, rows, words, scenes: scenes.filter((scene) => scene.to > scene.from), rowAt: new Map(rows.map((row, i) => [at(row.page, row.line), i])) };
}

/* ---------- words ---------- */

/** One letter wrong, missing or extra; two in a long word. */
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  const most = Math.max(a.length, b.length);
  if (most < 4) return false;
  const allowed = most >= 9 ? 2 : 1;
  if (Math.abs(a.length - b.length) > allowed) return false;
  let before = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) row.push(Math.min(before[j]! + 1, row[j - 1]! + 1, before[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    before = row;
  }
  return before[b.length]! <= allowed;
}

/** Words that follow each other in both drafts say more than words that happen to be in both. */
const RUN_BONUS = 0.6;
/** The most pairs of words compared at once. More are split up at words that are in both only once. */
const MOST_PAIRS = 6_000_000;

type Pairs = Int32Array;

/** Lines up words [a0, a1) of the old draft with [b0, b1) of the new one, in order. Writes the pairs into `out`. */
function lineUp(a: Word[], a0: number, a1: number, b: Word[], b0: number, b1: number, same: (x: string, y: string) => boolean, out: Pairs): void {
  while (a0 < a1 && b0 < b1 && same(a[a0]!.key, b[b0]!.key)) out[a0++] = b0++;
  while (a0 < a1 && b0 < b1 && same(a[a1 - 1]!.key, b[b1 - 1]!.key)) out[--a1] = --b1;
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0 || m === 0) return;
  if (n * m > MOST_PAIRS) return splitUp(a, a0, a1, b, b0, b1, same, out);

  // Best score from here on: `best` for any pairing, `run` when these two words are paired.
  const way = new Uint8Array(n * m); // 1: pair, 2: pair and go on with the next two, 3: skip an old word, 4: skip a new one
  let best = new Float32Array(m + 1);
  let run = new Float32Array(m + 1).fill(-Infinity);
  for (let i = n - 1; i >= 0; i -= 1) {
    const [bestNow, runNow] = [new Float32Array(m + 1), new Float32Array(m + 1).fill(-Infinity)];
    const key = a[a0 + i]!.key;
    for (let j = m - 1; j >= 0; j -= 1) {
      let pair = -Infinity;
      let on = false;
      if (same(key, b[b0 + j]!.key)) {
        on = run[j + 1]! + RUN_BONUS > best[j + 1]!;
        pair = 1 + (on ? run[j + 1]! + RUN_BONUS : best[j + 1]!);
      }
      runNow[j] = pair;
      const skip = Math.max(best[j]!, bestNow[j + 1]!);
      bestNow[j] = Math.max(pair, skip);
      way[i * m + j] = pair >= skip ? (on ? 2 : 1) : (best[j]! >= bestNow[j + 1]! ? 3 : 4) + (pair > -Infinity ? (on ? 20 : 10) : 0);
    }
    [best, run] = [bestNow, runNow];
  }
  let [i, j, must] = [0, 0, false];
  while (i < n && j < m) {
    const step = way[i * m + j]!;
    const pairs = step <= 2 ? step : step >= 20 ? 2 : step >= 10 ? 1 : 0;
    if (step <= 2 || (must && pairs)) {
      out[a0 + i] = b0 + j;
      must = pairs === 2;
      i += 1;
      j += 1;
    } else if (step % 10 === 3) i += 1;
    else j += 1;
  }
}

/** Too much to compare at once: pairs the words that are in both only once, and lines up what is between them. */
function splitUp(a: Word[], a0: number, a1: number, b: Word[], b0: number, b1: number, same: (x: string, y: string) => boolean, out: Pairs): void {
  const once = (words: Word[], from: number, to: number) => {
    const places = new Map<string, number>();
    for (let i = from; i < to - 2; i += 1) {
      const key = `${words[i]!.key} ${words[i + 1]!.key} ${words[i + 2]!.key}`;
      places.set(key, places.has(key) ? -1 : i);
    }
    return places;
  };
  const inB = once(b, b0, b1);
  const pairs = [...once(a, a0, a1)].flatMap(([key, i]) => (i >= 0 && (inB.get(key) ?? -1) >= 0 ? [[i, inB.get(key)!] as const] : []));
  // The longest run of them that is in the same order in both.
  const tails: number[] = [];
  const back = new Array<number>(pairs.length);
  pairs.forEach(([, j], p) => {
    let [lo, hi] = [0, tails.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]!]![1] < j) lo = mid + 1;
      else hi = mid;
    }
    back[p] = lo > 0 ? tails[lo - 1]! : -1;
    tails[lo] = p;
  });
  const chain: (readonly [number, number])[] = [];
  for (let p = tails[tails.length - 1] ?? -1; p >= 0; p = back[p]!) chain.unshift(pairs[p]!);
  if (chain.length === 0) return;
  let [i, j] = [a0, b0];
  for (const [x, y] of chain) {
    if (x < i || y < j) continue;
    if ((x - i) * (y - j) < (a1 - a0) * (b1 - b0)) lineUp(a, i, x, b, j, y, same, out);
    out[x] = y;
    [i, j] = [x + 1, y + 1];
  }
  if ((a1 - i) * (b1 - j) < (a1 - a0) * (b1 - b0)) lineUp(a, i, a1, b, j, b1, same, out);
}

const exact = (x: string, y: string) => x === y;

/** Lines up a stretch of both drafts: equal words first, then nearly equal ones between those. */
function pairStretch(a: Word[], a0: number, a1: number, b: Word[], b0: number, b1: number, out: Pairs): void {
  lineUp(a, a0, a1, b, b0, b1, exact, out);
  let [i, j] = [a0, b0];
  const gap = (toA: number, toB: number) => {
    if (toA > i && toB > j && (toA - i) * (toB - j) <= 40_000) lineUp(a, i, toA, b, j, toB, alike, out);
  };
  for (let k = a0; k < a1; k += 1) {
    const to = out[k]!;
    if (to < 0) continue;
    gap(k, to);
    [i, j] = [k + 1, to + 1];
  }
  gap(a1, b1);
}

/* ---------- scenes ---------- */

/** How many words two scenes share, over all their words (0 to 1). */
function sharedWords(a: Word[], x: Scene, b: Word[], y: Scene): number {
  const counts = new Map<string, number>();
  for (let j = y.from; j < y.to; j += 1) counts.set(b[j]!.key, (counts.get(b[j]!.key) ?? 0) + 1);
  let shared = 0;
  for (let i = x.from; i < x.to; i += 1) {
    const left = counts.get(a[i]!.key) ?? 0;
    if (left > 0) {
      shared += 1;
      counts.set(a[i]!.key, left - 1);
    }
  }
  return (2 * shared) / (x.to - x.from + y.to - y.from);
}

const SAME_SCENE = 0.5;

/** Pairs scenes, most alike first. Of equally alike ones, those in the same order go together. */
function pairScenes(a: Draft, b: Draft): [Scene, Scene][] {
  const options: { x: number; y: number; score: number }[] = [];
  a.scenes.forEach((sceneA, x) =>
    b.scenes.forEach((sceneB, y) => {
      if (!sceneA.heading !== !sceneB.heading) return;
      const heading = sceneA.heading === sceneB.heading || alike(sceneA.heading, sceneB.heading) ? 1 : 0;
      const score = heading * 0.35 + sharedWords(a.words, sceneA, b.words, sceneB) * 0.65;
      if (score < SAME_SCENE) return;
      const apart = Math.abs(x / a.scenes.length - y / b.scenes.length);
      options.push({ x, y, score: score - apart * 0.05 });
    })
  );
  options.sort((p, q) => q.score - p.score);
  const [usedA, usedB] = [new Set<number>(), new Set<number>()];
  const pairs: [Scene, Scene][] = [];
  for (const { x, y } of options) {
    if (usedA.has(x) || usedB.has(y)) continue;
    usedA.add(x);
    usedB.add(y);
    pairs.push([a.scenes[x]!, b.scenes[y]!]);
  }
  // A scene rewritten too much to tell by its words is still the one between the same two scenes.
  const partner = new Map(pairs.map(([x, y]) => [a.scenes.indexOf(x), b.scenes.indexOf(y)]));
  a.scenes.forEach((scene, x) => {
    if (partner.has(x)) return;
    const y = x === 0 ? 0 : (partner.get(x - 1) ?? -2) + 1;
    const after = x === a.scenes.length - 1 ? b.scenes.length : partner.get(x + 1);
    if (y < 0 || after !== y + 1 || usedB.has(y) || !b.scenes[y]) return;
    usedB.add(y);
    partner.set(x, y);
    pairs.push([scene, b.scenes[y]]);
  });
  return pairs;
}

/** Passages of at least this many words that went somewhere else are found by themselves. */
const MOVED_WORDS = 6;

/** Looks for the words still without a place, wherever they are now. Only runs that are in both drafts once count. */
function findMoved(a: Word[], b: Word[], out: Pairs): void {
  const taken = new Set<number>(out);
  const runs = (words: Word[], free: (i: number) => boolean) => {
    const places = new Map<string, number>();
    let since = 0;
    for (let i = 0; i < words.length; i += 1) {
      since = free(i) ? since + 1 : 0;
      if (since < MOVED_WORDS) continue;
      const from = i - MOVED_WORDS + 1;
      const key = words.slice(from, i + 1).map((word) => word.key).join(" ");
      places.set(key, places.has(key) ? -1 : from);
    }
    return places;
  };
  const inB = runs(b, (j) => !taken.has(j));
  for (const [key, i] of runs(a, (k) => out[k]! < 0)) {
    const j = inB.get(key) ?? -1;
    if (i < 0 || j < 0) continue;
    for (let k = 0; k < MOVED_WORDS; k += 1) if (out[i + k]! < 0) out[i + k] = j + k;
  }
}

/* ---------- lines ---------- */

/** Where a line of text is now: from its first word still there to its last, and whether that is sure. */
export type LineMatch = { from: number; to: number; sure: boolean };

export type TextMatch = {
  old: Draft;
  now: Draft;
  /** For each row of the old draft. Undefined: its text is gone. */
  rows: (LineMatch | undefined)[];
  /** The same scene in the old draft and in the new one. */
  scenes: [DraftScene, DraftScene][];
};

/** This much of a line has to be there still. */
const SURE = 0.6;
const LEAST = 0.3;
/** Lines this short, like a name, say little alone. They go by the lines around them. */
const SHORT = 2;

export function matchText(old: Draft, now: Draft): TextMatch {
  const out: Pairs = new Int32Array(old.words.length).fill(-1);
  const scenes = pairScenes(old, now);
  for (const [x, y] of scenes) pairStretch(old.words, x.from, x.to, now.words, y.from, y.to, out);
  findMoved(old.words, now.words, out);

  const rows = old.rows.map((row): LineMatch | undefined => {
    const places: number[] = [];
    for (let i = row.from; i < row.to; i += 1) if (out[i]! >= 0) places.push(now.words[out[i]!]!.row);
    if (places.length === 0) return undefined;
    // Stray words far from the rest don't count: keep the place most words are at.
    places.sort((p, q) => p - q);
    const middle = places[places.length >> 1]!;
    const near = places.filter((place) => Math.abs(place - middle) <= 2);
    const share = near.length / (row.to - row.from);
    return share < LEAST ? undefined : { from: near[0]!, to: near[near.length - 1]!, sure: share >= SURE };
  });
  const isLong = (i: number) => old.rows[i]!.to - old.rows[i]!.from > SHORT;
  const settled = rows.map((match, i) => {
    if (!match?.sure || isLong(i)) return match;
    // A name counts where the text around it went to the same place.
    const nextTo = [i - 1, i - 2, i + 1, i + 2].some((k) => {
      const other = rows[k];
      if (!other?.sure) return false;
      const off = Math.abs(other.from - match.from - (k - i));
      return isLong(k) ? off <= 2 : off === 0 && Math.abs(k - i) === 1;
    });
    return nextTo ? match : { ...match, sure: false };
  });
  return { old, now, rows: settled, scenes };
}
