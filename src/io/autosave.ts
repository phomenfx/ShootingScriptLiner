/*
 * Autosave: the open project is kept in this browser a few seconds after each
 * change, until it is saved as a ZIP. On the next start the app offers to
 * bring it back. The script PDF comes from the browser's PDF cache, where it
 * already sits once imported or opened.
 *
 * Small copies sit in the browser's local storage, which holds about 5 million
 * characters in all. Drawings get larger than that, so long copies go to the same
 * database as the PDFs, and local storage only notes where.
 *
 * This is a safety net, not a save: clearing the browser's site data removes it.
 */
import { loadPdfFromCache, removeFromCache, savePdfToCache } from "../lib/pdfCache";
import { withCurrentView } from "../lib/projectView";
import { usePrefsStore } from "../stores/prefsStore";
import { useProjectStore } from "../stores/projectStore";
import { serializeProject } from "./writeProject";

const AUTOSAVE_KEY = "shooting-script-liner-autosave";
const AUTOSAVE_DB_KEY = "copy:autosave";
/** Earlier copies to go back to, newest first. Kept after saving; cleared from Settings. */
const RESTORE_POINTS_KEY = "shooting-script-liner-restore-points";
/** A new restore point at most this often while working. */
const RESTORE_POINT_EVERY_MS = 5 * 60 * 1000;

/** Copies longer than this go to the database. */
const LONG_COPY = 400_000;

/** A copy of a project: its text, or the key it is kept under in the database. */
export type Autosave = { savedAt: string; name: string; json?: string; key?: string };

const isCopy = (value: Partial<Autosave> | null | undefined): value is Autosave =>
  !!value && typeof value.savedAt === "string" && (typeof value.json === "string" || typeof value.key === "string");

/** The text of a copy, or null when the browser no longer has it. */
export async function copyText(copy: Autosave): Promise<string | null> {
  if (copy.json !== undefined) return copy.json;
  const file = await loadPdfFromCache(copy.key!).catch(() => null);
  return file ? file.text() : null;
}

const forget = (copies: Autosave[]): void => void removeFromCache(copies.flatMap((copy) => copy.key ?? [])).catch(() => {});

/** Moves the text of a long copy to the database. */
async function shelve(copy: Autosave, key: string): Promise<Autosave> {
  await savePdfToCache(key, new File([copy.json!], key, { type: "application/json" }));
  return { savedAt: copy.savedAt, name: copy.name, key };
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function readAutosave(): Autosave | null {
  try {
    const raw = storage()?.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Autosave>;
    return isCopy(parsed) ? { ...parsed, name: parsed.name ?? "" } : null;
  } catch {
    return null;
  }
}

export function readRestorePoints(): Autosave[] {
  try {
    const raw = storage()?.getItem(RESTORE_POINTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as Partial<Autosave>[]).filter(isCopy) : [];
  } catch {
    return [];
  }
}

export function clearRestorePoints(): void {
  newestKnown = null;
  forget(readRestorePoints());
  try {
    storage()?.removeItem(RESTORE_POINTS_KEY);
  } catch {
    /* nothing to clear */
  }
}

/**
 * Adds a copy to the restore points when the newest is old enough (or is
 * another project), keeping at most `keep`. Drops the oldest when the
 * browser's storage is full.
 */
/** The newest restore point's name and time, so most autosaves needn't read them all back. */
const MOST_POINTS = 10;
let newestKnown: { name: string; at: number } | null = null;

export function addRestorePoint(entry: Autosave, keep: number, force = false): void {
  if (keep <= 0) return;
  const at = Date.parse(entry.savedAt);
  const recent = (n: { name: string; at: number } | null) => !!n && n.name === entry.name && at - n.at >= 0 && at - n.at < RESTORE_POINT_EVERY_MS;
  if (!force && recent(newestKnown)) return;
  const points = readRestorePoints();
  const newest = points[0];
  newestKnown = newest ? { name: newest.name, at: Date.parse(newest.savedAt) } : null;
  if (!force && recent(newestKnown)) return;
  if ((entry.json?.length ?? 0) > LONG_COPY) {
    newestKnown = { name: entry.name, at };
    // Without room for it, the copies there are stay.
    void shelve(entry, `copy:${entry.savedAt}`).then((copy) => putRestorePoints([copy, ...readRestorePoints()], keep), () => {});
    return;
  }
  if (putRestorePoints([entry, ...points], keep)) newestKnown = { name: entry.name, at };
}

/** Keeps a copy as a restore point whatever the settings say. False when there is no room. */
export function keepAsRestorePoint(entry: Autosave & { json: string }): boolean {
  const same = (point: Autosave) => point.savedAt === entry.savedAt && point.name === entry.name;
  if (readRestorePoints().some(same)) return true;
  if (entry.json.length > LONG_COPY) {
    void shelve(entry, `copy:${entry.savedAt}`).then((copy) => putRestorePoints([copy, ...readRestorePoints()], MOST_POINTS), () => {});
    return true;
  }
  return putRestorePoints([entry, ...readRestorePoints()], MOST_POINTS);
}

function putRestorePoints(points: Autosave[], keep: number): boolean {
  for (let count = Math.min(keep, points.length); count > 0; count -= 1) {
    try {
      storage()?.setItem(RESTORE_POINTS_KEY, JSON.stringify(points.slice(0, count)));
      forget(points.slice(count));
      return true;
    } catch {
      // No room for this many.
    }
  }
  return false;
}

/** Goes up with every copy written or thrown away, so one still on its way to the database knows it is late. */
let turn = 0;

export function clearAutosave(): void {
  turn += 1;
  forget([{ savedAt: "", name: "", key: AUTOSAVE_DB_KEY }]);
  try {
    storage()?.removeItem(AUTOSAVE_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Keeps a short copy in local storage. False when it is too long for it. */
function putAutosave(entry: Autosave): boolean {
  if ((entry.json?.length ?? 0) > LONG_COPY) return false;
  try {
    storage()?.setItem(AUTOSAVE_KEY, JSON.stringify(entry));
    turn += 1;
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts watching the project. Unsaved work is written a few seconds after the
 * last change; saving the project (or opening a saved one) clears the copy.
 * `onFull` is called once when the browser has no room for a copy.
 * Returns a function that stops watching.
 */
export function startAutosave(onFull: () => void = () => {}): () => void {
  let toldFull = false;
  const full = () => {
    if (!toldFull) onFull();
    toldFull = true;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    const { project, savedProject } = useProjectStore.getState();
    // Turned off in Settings, or nothing unsaved: keep no copy.
    if (project === savedProject || !usePrefsStore.getState().autosave) {
      clearAutosave();
      return;
    }
    const entry: Autosave = { savedAt: new Date().toISOString(), name: project.name, json: serializeProject(withCurrentView(project), new Date(), true) };
    if (!putAutosave(entry)) {
      turn += 1;
      const mine = turn;
      shelve(entry, AUTOSAVE_DB_KEY).then((copy) => {
        if (mine !== turn) return;
        if (!storage()) return;
        storage()!.setItem(AUTOSAVE_KEY, JSON.stringify(copy));
      }).catch(full);
    }
    addRestorePoint(entry, usePrefsStore.getState().restorePoints);
  };
  const unsubscribe = useProjectStore.subscribe((state, previous) => {
    if (state.project === previous.project && state.savedProject === previous.savedProject) return;
    // Saved: clear at once. Changed: write once things go quiet.
    if (state.project === state.savedProject) {
      if (timer) clearTimeout(timer);
      timer = undefined;
      clearAutosave();
      return;
    }
    // A few seconds: once things go quiet. Longer: at most that often, however busy.
    const seconds = usePrefsStore.getState().autosaveSeconds;
    if (seconds <= 5) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, Math.max(1, seconds) * 1000);
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = undefined;
        write();
      }, seconds * 1000);
    }
  });
  // Last chance before the tab closes.
  const onHide = () => {
    if (timer) {
      clearTimeout(timer);
      write();
    }
  };
  const win = typeof window !== "undefined" ? window : null;
  win?.addEventListener("pagehide", onHide);
  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
    win?.removeEventListener("pagehide", onHide);
  };
}
