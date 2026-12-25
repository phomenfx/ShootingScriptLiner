import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProject, createScene } from "../model/defaults";
import { addScene } from "../model/edits";
import { markProjectSaved, replaceProject, useProjectStore } from "../stores/projectStore";
import * as pdfCache from "../lib/pdfCache";
import { clearRestorePoints, copyText, keepAsRestorePoint, readAutosave, readRestorePoints, startAutosave } from "./autosave";

describe("autosave", () => {
  const store = new Map<string, string>();
  let stop: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    replaceProject(createProject());
    stop = startAutosave();
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps a copy put off at the start as a restore point, once", () => {
    clearRestorePoints();
    const copy = { savedAt: "2026-12-24T10:00:00.000Z", name: "Film", json: "{}" };
    expect(keepAsRestorePoint(copy)).toBe(true);
    expect(keepAsRestorePoint(copy)).toBe(true);
    expect(readRestorePoints()).toEqual([copy]);
  });

  it("keeps unsaved work a few seconds after a change and drops it once saved", () => {
    useProjectStore.getState().apply(addScene(createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" })));
    expect(readAutosave()).toBeNull();
    vi.advanceTimersByTime(3500);
    expect(readAutosave()?.json).toContain("KITCHEN");
    markProjectSaved();
    expect(readAutosave()).toBeNull();
  });
});

describe("a project too long for local storage", () => {
  const store = new Map<string, string>();
  const cache = new Map<string, File>();
  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    cache.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    clearRestorePoints();
    replaceProject(createProject());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const long = () => useProjectStore.getState().apply(addScene(createScene({ indicator: "INT.", location: "K".repeat(500_000), time: "DAY" })));

  it("is kept in the database, with a note of where", async () => {
    vi.spyOn(pdfCache, "savePdfToCache").mockImplementation(async (key, file) => void cache.set(key, file));
    vi.spyOn(pdfCache, "loadPdfFromCache").mockImplementation(async (key) => cache.get(key) ?? null);
    vi.spyOn(pdfCache, "removeFromCache").mockImplementation(async (keys) => keys.forEach((key) => cache.delete(key)));
    const stop = startAutosave();
    long();
    await vi.advanceTimersByTimeAsync(3500);
    expect(store.get("shooting-script-liner-autosave")!.length).toBeLessThan(500);
    expect(await copyText(readAutosave()!)).toContain("KKKK");
    expect(await copyText(readRestorePoints()[0]!)).toContain("KKKK");
    markProjectSaved();
    expect(readAutosave()).toBeNull();
    expect([...cache.keys()].filter((key) => key === "copy:autosave")).toEqual([]);
    clearRestorePoints();
    expect(cache.size).toBe(0);
    stop();
  });

  it("says so once when there is no room", async () => {
    vi.spyOn(pdfCache, "savePdfToCache").mockRejectedValue(new Error("full"));
    const told = vi.fn();
    const stop = startAutosave(told);
    long();
    await vi.advanceTimersByTimeAsync(3500);
    long();
    await vi.advanceTimersByTimeAsync(3500);
    expect(told).toHaveBeenCalledTimes(1);
    stop();
  });
});
