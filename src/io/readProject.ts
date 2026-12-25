/**
 * Reads a project file of any supported version.
 *
 * Versions 2 and 3 (2 with setups) are read record by record. A broken or unknown scene, shot or mark
 * is skipped with a notice that names it, instead of failing the whole file.
 * Unknown fields are ignored. Unknown choice keys are kept as they are.
 * Version 1 files go through `migrateV1` first.
 */
import { DATA_REVISION } from "../model/defaults";
import type {
  GuideLine,
  Asset,
  Mark,
  Project,
  Scene,
  ScriptInfo,
  ScriptPage,
} from "../model/types";
import { isClockTime } from "../model/setups";
import { migrateV1 } from "./migrateV1";
import { ProjectReadError, type ReadResult, Skip, isRecord, nonEmpty, num, optString } from "./readValues";
import { readScene } from "./readScenes";
import { type MarkContext, readMark } from "./readMarks";
import { readSettings } from "./readSettings";
export { type ReadResult } from "./readValues";
export { ProjectReadError } from "./readValues";

function readScript(raw: unknown): ScriptInfo | undefined {
  if (!isRecord(raw)) return undefined;
  const fileName = nonEmpty(raw.fileName);
  if (!fileName) return undefined;
  const pages: ScriptPage[] = (Array.isArray(raw.pages) ? raw.pages : [])
    .filter(isRecord)
    .map((page) => ({
      widthPt: num(page.widthPt) ?? 612,
      heightPt: num(page.heightPt) ?? 792,
      rotation: num(page.rotation) ?? 0,
    }));
  return {
    fileName,
    pageCount: num(raw.pageCount) ?? pages.length,
    pages,
    fingerprint: optString(raw.fingerprint) ?? "",
  };
}

function readAssets(raw: unknown, notices: string[]): Asset[] {
  const assets: Asset[] = [];
  (Array.isArray(raw) ? raw : []).forEach((item, index) => {
    if (
      isRecord(item) &&
      nonEmpty(item.id) &&
      (item.type === "image/jpeg" || item.type === "image/png")
    ) {
      assets.push({
        id: item.id as string,
        name: optString(item.name) ?? "",
        type: item.type,
        widthPx: num(item.widthPx) ?? 0,
        heightPx: num(item.heightPx) ?? 0,
      });
    } else {
      notices.push(`Skipped image file ${index + 1}: its record is broken.`);
    }
  });
  return assets;
}

/* ---------- entry points ---------- */

function describeMark(raw: unknown, index: number): string {
  const kind = isRecord(raw) && typeof raw.kind === "string" ? raw.kind : "mark";
  const names: Record<string, string> = { line: "Line", text: "Note", shape: "Shape", image: "Image" };
  const page = isRecord(raw) && typeof raw.page === "number" ? ` on page ${raw.page}` : "";
  return `${names[kind] ?? "Mark"} ${index + 1}${page}`;
}

/**
 * Saves from before data revision 1 kept System/Movement in "movement". That
 * data is System now; the new Movement field starts empty, printed just before it.
 */
function splitSystemFromMovement(raw: Record<string, unknown>): Record<string, unknown> {
  const out = structuredClone(raw);
  const move = (o: unknown) => {
    if (!isRecord(o) || !("movement" in o)) return;
    o.system = o.movement;
    delete o.movement;
  };
  for (const scene of Array.isArray(out.scenes) ? out.scenes : []) {
    if (!isRecord(scene)) continue;
    move(scene.defaults);
    for (const shot of Array.isArray(scene.shots) ? scene.shots : []) {
      if (!isRecord(shot)) continue;
      move(shot.own);
      move(shot.print);
    }
  }
  for (const mark of Array.isArray(out.marks) ? out.marks : []) if (isRecord(mark)) move(mark.own);
  const settings = isRecord(out.settings) ? out.settings : undefined;
  const captions = settings && isRecord(settings.captions) ? settings.captions : undefined;
  if (captions && Array.isArray(captions.fields)) {
    captions.fields = captions.fields.flatMap((f: unknown) =>
      isRecord(f) && f.id === "movement" ? [{ id: "movement", print: false }, { ...f, id: "system" }] : [f]
    );
  }
  if (settings && isRecord(settings.importMapping)) {
    for (const [header, field] of Object.entries(settings.importMapping)) {
      if (field === "movement") settings.importMapping[header] = "system";
    }
  }
  return out;
}

function readV2(input: unknown): ReadResult {
  if (!isRecord(input) || (input.version !== 2 && input.version !== 3)) throw new ProjectReadError("Not a version 2 or 3 project");
  const raw = typeof input.dataRevision === "number" && input.dataRevision >= 1 ? input : splitSystemFromMovement(input);
  const notices: string[] = [];
  const settings = readSettings(raw.settings);

  const scenes: Scene[] = [];
  const seenIds = new Set<string>();
  (Array.isArray(raw.scenes) ? raw.scenes : []).forEach((rawScene, index) => {
    try {
      const scene = readScene(rawScene, settings, notices, index + 1);
      if (seenIds.has(scene.id)) throw new Skip("its id is used twice");
      seenIds.add(scene.id);
      scene.shots = scene.shots.filter((shot) => {
        if (!seenIds.has(shot.id)) return seenIds.add(shot.id), true;
        notices.push(`Skipped a shot of scene ${index + 1}: its id is used twice.`);
        return false;
      });
      scenes.push(scene);
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      notices.push(`Skipped scene ${index + 1}: ${error.message}.`);
    }
  });

  const assets = readAssets(raw.assets, notices);
  const ctx: MarkContext = {
    settings,
    shotIds: new Set(scenes.flatMap((scene) => scene.shots.map((shot) => shot.id))),
    assetIds: new Set(assets.map((asset) => asset.id)),
  };
  const marks: Mark[] = [];
  (Array.isArray(raw.marks) ? raw.marks : []).forEach((rawMark, index) => {
    const what = describeMark(rawMark, index);
    try {
      const mark = readMark(rawMark, ctx, notices, what);
      if (seenIds.has(mark.id)) throw new Skip("its id is used twice");
      seenIds.add(mark.id);
      marks.push(mark);
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      notices.push(`Skipped ${what.charAt(0).toLowerCase()}${what.slice(1)}: ${error.message}.`);
    }
  });

  const project: Project = {
    version: 2,
    dataRevision: DATA_REVISION,
    name: nonEmpty(raw.name) ?? "Untitled",
    settings,
    scenes,
    marks,
    assets,
  };
  const setupIds = new Set(scenes.flatMap((scene) => (scene.setups ?? []).map((setup) => setup.id)));
  const setupOrder = (Array.isArray(raw.setupOrder) ? raw.setupOrder : []).filter((id, i, all): id is string => setupIds.has(id) && all.indexOf(id) === i);
  if (setupOrder.length > 0) project.setupOrder = setupOrder;
  const dayStart = nonEmpty(raw.dayStart);
  if (dayStart && isClockTime(dayStart)) project.dayStart = dayStart;
  const savedAt = nonEmpty(raw.savedAt);
  const appVersion = nonEmpty(raw.appVersion);
  const script = readScript(raw.script);
  if (savedAt) project.savedAt = savedAt;
  if (appVersion) project.appVersion = appVersion;
  if (script) project.script = script;
  if (Array.isArray(raw.unplacedV1Marks) && raw.unplacedV1Marks.length > 0) {
    project.unplacedV1Marks = raw.unplacedV1Marks;
  }
  const guides = (Array.isArray(raw.guides) ? raw.guides : []).flatMap((g): GuideLine[] => {
    if (!isRecord(g)) return [];
    const at = num(g.at);
    const id = nonEmpty(g.id);
    if (at === undefined || !id || (g.axis !== "x" && g.axis !== "y")) return [];
    const page = num(g.page);
    return [{ id, axis: g.axis, at, ...(page !== undefined && page >= 1 ? { page: Math.floor(page) } : {}) }];
  });
  if (guides.length > 0) project.guides = guides;
  if (isRecord(raw.view)) {
    const v = raw.view;
    const layout = v.layout === "single" || v.layout === "scroll" || v.layout === "spread" ? v.layout : "scroll";
    project.view = {
      page: typeof v.page === "number" && v.page >= 1 ? Math.floor(v.page) : 1,
      zoomPercent: typeof v.zoomPercent === "number" && v.zoomPercent > 0 ? v.zoomPercent : 100,
      layout,
      scenesView: v.scenesView === "table" ? "table" : "list",
    };
  }
  return { project, notices };
}

/**
 * Parses project JSON of any supported version. `script` describes the PDF
 * that came with the file, when there is one; version 1 files need its page
 * sizes to place their marks.
 */
export function readProjectJson(json: string, script?: ScriptInfo): ReadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new ProjectReadError("This file is not a project: it could not be read as JSON.");
  }
  if (!isRecord(raw)) throw new ProjectReadError("This file is not a project.");
  if (raw.version === 1) return migrateV1(raw, script);
  if (raw.version === 2 || raw.version === 3) return readV2(raw);
  if (typeof raw.version === "number" && raw.version > 3) {
    throw new ProjectReadError(
      "This project was saved by a newer version of the app. Reload the page to update, then open it again."
    );
  }
  throw new ProjectReadError("Unsupported project version");
}
