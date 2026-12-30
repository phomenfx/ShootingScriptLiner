/**
 * Reads a project file of any supported version.
 *
 * Versions 2, 3 (2 with setups) and 4 (with shooting days) are read record by record. A broken or unknown scene, shot or mark
 * is skipped with a notice that names it, instead of failing the whole file.
 * Unknown fields are ignored. Unknown choice keys are kept as they are.
 * Version 1 files go through `migrateV1` first.
 */
import { DATA_REVISION } from "../model/defaults";
import type {
  Frame,
  GuideLine,
  Asset,
  Mark,
  Project,
  Sheet,
  Room, Scene,
  ScriptInfo,
  ScriptPage,
} from "../model/types";
import { isClockTime } from "../model/schedule";
import { blankSheet } from "../model/rooms";
import { framesFollowShots } from "../model/frameLinks";
import { frameSize, marksInFrame } from "../model/frames";
import { migrateV1 } from "./migrateV1";
import { ProjectReadError, type ReadResult, Skip, isRecord, nonEmpty, num, optString } from "./readValues";
import { datesToDays, type OldProject, readDays } from "./readDays";
import { readTakes } from "./readTakes";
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

function readMarkList(raw: unknown, ctx: MarkContext, seenIds: Set<string>, notices: string[], where = ""): Mark[] {
  const marks: Mark[] = [];
  (Array.isArray(raw) ? raw : []).forEach((rawMark, index) => {
    const what = describeMark(rawMark, index);
    try {
      const mark = readMark(rawMark, ctx, notices, what);
      if (seenIds.has(mark.id)) throw new Skip("its id is used twice");
      seenIds.add(mark.id);
      marks.push(mark);
    } catch (error) {
      if (!(error instanceof Skip)) throw error;
      notices.push(`Skipped ${what.charAt(0).toLowerCase()}${what.slice(1)}${where}: ${error.message}.`);
    }
  });
  return marks;
}

function readGuides(raw: unknown): GuideLine[] {
  return (Array.isArray(raw) ? raw : []).flatMap((g): GuideLine[] => {
    if (!isRecord(g)) return [];
    const at = num(g.at);
    const id = nonEmpty(g.id);
    if (at === undefined || !id || (g.axis !== "x" && g.axis !== "y")) return [];
    const page = num(g.page);
    return [{ id, axis: g.axis, at, ...(page !== undefined && page >= 1 ? { page: Math.floor(page) } : {}) }];
  });
}

/** A sheet's marks link to no shot and are all on its one page. */
function readSheet(raw: unknown, ctx: MarkContext, notices: string[], where: string): Sheet {
  const blank = blankSheet();
  if (!isRecord(raw)) return blank;
  const size = (value: unknown, fallback: number) => {
    const pt = num(value);
    return pt !== undefined && pt >= 72 && pt <= 14400 ? pt : fallback;
  };
  const sheet: Sheet = {
    widthPt: size(raw.widthPt, blank.widthPt),
    heightPt: size(raw.heightPt, blank.heightPt),
    marks: readMarkList(raw.marks, { ...ctx, shotIds: new Set() }, new Set(), notices, ` ${where}`).map((mark) => ({ ...mark, page: 1 })),
  };
  const guides = readGuides(raw.guides).map(({ page: _page, ...guide }) => guide);
  if (guides.length > 0) sheet.guides = guides;
  if (isRecord(raw.scale)) {
    const pt = num(raw.scale.pt);
    const { unit } = raw.scale;
    if (pt !== undefined && pt > 0 && (unit === "ft" || unit === "m")) sheet.scale = { unit, pt };
  }
  return sheet;
}

/** Rooms, whose items may not share an id: each is one item in every setup. */
function readRooms(raw: unknown, ctx: MarkContext, notices: string[]): Room[] {
  const rooms: Room[] = [];
  (Array.isArray(raw) ? raw : []).forEach((rawRoom, index) => {
    const id = isRecord(rawRoom) ? nonEmpty(rawRoom.id) : undefined;
    if (!isRecord(rawRoom) || !id || rooms.some((room) => room.id === id)) {
      notices.push(`Skipped room ${index + 1}: it has no id of its own.`);
      return;
    }
    const name = nonEmpty(rawRoom.name) ?? `Room ${index + 1}`;
    rooms.push({ id, name, sheet: readSheet(rawRoom.sheet, ctx, notices, `in the room ${name}`) });
  });
  return rooms;
}

/** A setup only keeps a link to a room that is there, and to items in it. */
function checkRoomLinks(scenes: Scene[], rooms: Room[]): void {
  for (const setup of scenes.flatMap((scene) => scene.setups ?? [])) {
    const room = rooms.find((one) => one.id === setup.roomId);
    const items = new Set(room?.sheet.marks.map((mark) => mark.id));
    if (!room) delete setup.roomId;
    const hidden = (setup.hidden ?? []).filter((id) => items.has(id));
    if (hidden.length > 0) setup.hidden = hidden;
    else delete setup.hidden;
    for (const mark of setup.plan?.marks ?? []) if (mark.from && !hidden.includes(mark.from)) delete mark.from;
  }
}

/** Plans are read after the scenes, since their marks need the project's pictures. */
function readPlans(rawScenes: unknown, scenes: Scene[], ctx: MarkContext, notices: string[]): void {
  const plans = new Map(
    (Array.isArray(rawScenes) ? rawScenes : []).filter(isRecord).flatMap((scene) => (Array.isArray(scene.setups) ? scene.setups : []).filter(isRecord).map((setup) => [setup.id, setup.plan] as const))
  );
  for (const setup of scenes.flatMap((scene) => scene.setups ?? [])) {
    const plan = plans.get(setup.id);
    if (isRecord(plan)) setup.plan = readSheet(plan, ctx, notices, `on the plan of setup ${setup.name}`);
  }
}

/** Frames too: their drawings need the pictures, and their links the shots. Gives back those in no scene. */
function readFrames(rawProject: Record<string, unknown>, scenes: Scene[], ctx: MarkContext, notices: string[]): Frame[] {
  const seen = new Set<string>();
  const byScene = new Map((Array.isArray(rawProject.scenes) ? rawProject.scenes : []).filter(isRecord).map((scene) => [scene.id, scene.frames] as const));
  const read = (list: unknown, where: string) =>
    (Array.isArray(list) ? list : []).flatMap((raw: unknown, index): Frame[] => {
      const id = isRecord(raw) ? nonEmpty(raw.id) : undefined;
      if (!isRecord(raw) || !id || seen.has(id)) {
        notices.push(`Skipped storyboard frame ${index + 1} ${where}: it has no id of its own.`);
        return [];
      }
      seen.add(id);
      const { marks, guides } = readSheet(raw, ctx, notices, `in storyboard frame ${index + 1}`);
      const shotId = nonEmpty(raw.shotId);
      const caption = optString(raw.caption);
      return [{ id, ...(shotId && ctx.shotIds.has(shotId) ? { shotId } : {}), ...(caption !== undefined ? { caption } : {}), marks, ...(guides ? { guides } : {}) }];
    });
  for (const scene of scenes) {
    const frames = read(byScene.get(scene.id), "of a scene");
    if (frames.length > 0) scene.frames = frames;
  }
  return read(rawProject.looseFrames, "in no scene").map(({ shotId: _none, ...frame }) => frame);
}

/** Older saves could have whole storyboard pages. Each opens as a frame, so nothing drawn on them is lost. */
function readOldPages(raw: unknown, settings: Project["settings"], ctx: MarkContext, notices: string[]): Frame[] {
  const frames = (Array.isArray(raw) ? raw : []).flatMap((page: unknown, index): Frame[] => {
    const id = isRecord(page) ? nonEmpty(page.id) : undefined;
    if (!isRecord(page) || !id) return [];
    const caption = nonEmpty(page.name) ?? `Page ${index + 1}`;
    const sheet = readSheet(page.sheet, ctx, notices, `on storyboard page ${caption}`);
    return sheet.marks.length > 0 ? [{ id, caption, marks: marksInFrame(sheet, frameSize({ settings })) }] : [];
  });
  if (frames.length > 0) notices.push(`${frames.length === 1 ? "A storyboard page is now a frame" : `${frames.length} storyboard pages are now frames`} in Unorganized, on the Storyboards tab.`);
  return frames;
}

function readV2(input: unknown): ReadResult {
  if (!isRecord(input) || (input.version !== 2 && input.version !== 3 && input.version !== 4)) throw new ProjectReadError("Not a version 2, 3 or 4 project");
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
  const marks = readMarkList(raw.marks, ctx, seenIds, notices);
  readPlans(raw.scenes, scenes, ctx, notices);
  const looseFrames = [...readFrames(raw, scenes, ctx, notices), ...readOldPages(raw.boards, settings, ctx, notices)];
  const rooms = readRooms(raw.rooms, ctx, notices);
  checkRoomLinks(scenes, rooms);

  const project: OldProject = {
    version: 2,
    dataRevision: DATA_REVISION,
    name: nonEmpty(raw.name) ?? "Untitled",
    settings,
    scenes,
    marks,
    assets,
  };
  if (rooms.length > 0) project.rooms = rooms;
  if (looseFrames.length > 0) project.looseFrames = looseFrames;
  const setupIds = new Set(scenes.flatMap((scene) => (scene.setups ?? []).map((setup) => setup.id)));
  const setupOrder = (Array.isArray(raw.setupOrder) ? raw.setupOrder : []).filter((id, i, all): id is string => setupIds.has(id) && all.indexOf(id) === i);
  if (setupOrder.length > 0) project.setupOrder = setupOrder;
  const dayStart = nonEmpty(raw.dayStart);
  if (dayStart && isClockTime(dayStart)) project.dayStart = dayStart;
  const days = readDays(raw.days, scenes, notices);
  if (days.length > 0) project.days = days;
  const takes = readTakes(raw.takes, notices);
  if (takes.length > 0) project.takes = takes;
  const savedAt = nonEmpty(raw.savedAt);
  const appVersion = nonEmpty(raw.appVersion);
  const script = readScript(raw.script);
  if (savedAt) project.savedAt = savedAt;
  if (appVersion) project.appVersion = appVersion;
  if (script) project.script = script;
  if (Array.isArray(raw.unplacedV1Marks) && raw.unplacedV1Marks.length > 0) {
    project.unplacedV1Marks = raw.unplacedV1Marks;
  }
  const guides = readGuides(raw.guides);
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
  // A linked frame is kept with its shot. The dates of an older project become days.
  return { project: framesFollowShots(datesToDays(project)), notices };
}

/** For any file that is something else. */
export const NOT_A_PROJECT = "This file is not a project. Open a .zip or .json file that was saved here.";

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
    throw new ProjectReadError(NOT_A_PROJECT);
  }
  if (!isRecord(raw)) throw new ProjectReadError(NOT_A_PROJECT);
  if (raw.version === 1) {
    const { project, notices } = migrateV1(raw, script);
    return { project: datesToDays(project), notices };
  }
  if (raw.version === 2 || raw.version === 3 || raw.version === 4) return readV2(raw);
  if (typeof raw.version === "number" && raw.version > 4) {
    throw new ProjectReadError(
      "This project was saved by a newer version of the app. Reload the page to update, then open it again."
    );
  }
  throw new ProjectReadError("Unsupported project version");
}
