/*
 * Storyboard frames. They are kept with their scene, in an order of their own:
 * moving one never changes the shot list. Numbers count in frame order, so the
 * second frame of shot 3B is 3B.2 (or 3.2-2, where shots are numbered 3.2).
 */
import { newId } from "../lib/ids";
import { addShot, copyMarks, findShot, updateScene, type Edit } from "./edits";
import { mapFrames, shotCaptionText, unlinked, withFrameInOrder, withFrames, withLooseFrames } from "./frameLinks";
import { shotIdLabel } from "./shotList";
import { projectColumns } from "./shotTable";
import type { Frame, ImageMark, Mark, Project, Scene, Sheet, Shot } from "./types";

/* ---------- shape ---------- */

export const FRAME_SHAPES = [
  { id: "2.39", label: "2.39:1", ratio: 2.39 },
  { id: "1.85", label: "1.85:1", ratio: 1.85 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "9:16", label: "9:16 (upright)", ratio: 9 / 16 },
] as const;

const DEFAULT_SHAPE = FRAME_SHAPES[2];
/** How wide every frame is, in points. The height follows the shape. */
const FRAME_WIDTH = 480;

export type FrameSize = { widthPt: number; heightPt: number };

export const frameShape = (project: Pick<Project, "settings">) => FRAME_SHAPES.find((shape) => shape.id === project.settings.storyboard?.shape) ?? DEFAULT_SHAPE;

export const frameSize = (project: Pick<Project, "settings">): FrameSize => ({ widthPt: FRAME_WIDTH, heightPt: Math.round(FRAME_WIDTH / frameShape(project).ratio) });

/** A mark moved up or down. */
function lowered(mark: Mark, dy: number): Mark {
  return mark.kind === "line" ? { ...mark, points: mark.points.map((p) => ({ ...p, y: p.y + dy })) } : { ...mark, y: mark.y + dy };
}

/** Gives every frame another shape. Drawings stay in the middle, and pictures fill or fit as before. */
export const setFrameShape =
  (id: string): Edit =>
  (project) => {
    const shape = FRAME_SHAPES.find((one) => one.id === id);
    if (!shape || shape === frameShape(project)) return project;
    const next: Project = { ...project, settings: { ...project.settings, storyboard: { ...project.settings.storyboard, shape: id } } };
    const [from, to] = [frameSize(project), frameSize(next)];
    const dy = (to.heightPt - from.heightPt) / 2;
    const reshaped = (mark: Mark): Mark => {
      const ratio = mark.kind === "image" && mark.picture ? assetRatio(project, mark.assetId) : 0;
      return mark.kind === "image" && ratio ? placePicture(mark, to, ratio, pictureLook(mark, from, ratio)) : lowered(mark, dy);
    };
    return mapFrames(next, (frame) => ({
      ...frame,
      marks: frame.marks.map(reshaped),
      ...(frame.guides ? { guides: frame.guides.map((guide) => (guide.axis === "y" ? { ...guide, at: guide.at + dy } : guide)) } : {}),
    }));
  };

/** A mark moved and scaled. */
function scaled(mark: Mark, k: number, dx: number, dy: number): Mark {
  const at = <T extends { x: number; y: number }>(p: T): T => ({ ...p, x: p.x * k + dx, y: p.y * k + dy });
  const stroke = "stroke" in mark && mark.stroke ? { stroke: { ...mark.stroke, widthPt: mark.stroke.widthPt * k } } : {};
  if (mark.kind === "line") return { ...mark, ...stroke, points: mark.points.map(at) } as Mark;
  if (mark.kind === "text")
    return { ...at(mark), style: { ...mark.style, sizePt: mark.style.sizePt * k }, ...(mark.widthPt ? { widthPt: mark.widthPt * k } : {}), ...(mark.minHeightPt ? { minHeightPt: mark.minHeightPt * k } : {}) };
  if (mark.kind === "image") return { ...at(mark), widthPt: mark.widthPt * k };
  return { ...at(mark), ...stroke, widthPt: mark.widthPt * k, heightPt: mark.heightPt * k } as Mark;
}

/** What is drawn on a whole page, small enough to fit in a frame and in the middle of it. */
export function marksInFrame({ widthPt, heightPt, marks }: Sheet, size: FrameSize): Mark[] {
  const k = Math.min(size.widthPt / widthPt, size.heightPt / heightPt);
  return marks.map((mark) => scaled(mark, k, (size.widthPt - widthPt * k) / 2, (size.heightPt - heightPt * k) / 2));
}

/* ---------- pictures ---------- */

/** Height over width of a picture file, or 0 when it is unknown. */
export function assetRatio(project: Project, assetId: string): number {
  const asset = project.assets.find((one) => one.id === assetId);
  return asset && asset.widthPx > 0 ? asset.heightPx / asset.widthPx : 0;
}

/**
 * How a picture sits in its frame: covering it or whole, how much bigger than that
 * (1: exactly), and where, from -1 (as far left or up as it goes) to 1.
 */
export type PictureLook = { fit: "fill" | "fit"; zoom: number; across: number; down: number };
export const PLAIN_LOOK: PictureLook = { fit: "fill", zoom: 1, across: 0, down: 0 };

/** How wide a picture is at zoom 1. */
function baseWidth(size: FrameSize, ratio: number, fit: "fill" | "fit"): number {
  const [byWidth, byHeight] = [size.widthPt, size.heightPt / ratio];
  return fit === "fill" ? Math.max(byWidth, byHeight) : Math.min(byWidth, byHeight);
}

const NO_ROOM = 0.5;

export function pictureLook(image: ImageMark, size: FrameSize, ratio: number): PictureLook {
  const fit = image.picture ?? "fill";
  const share = (at: number, length: number, room: number) => {
    const play = Math.abs(length - room) / 2;
    return play < NO_ROOM ? 0 : Math.max(-1, Math.min(1, (at + length / 2 - room / 2) / play));
  };
  return {
    fit,
    zoom: image.widthPt / baseWidth(size, ratio, fit),
    across: share(image.x, image.widthPt, size.widthPt),
    down: share(image.y, image.widthPt * ratio, size.heightPt),
  };
}

/** Whether there is room to move a picture across or down. */
export const pictureRoom = (image: ImageMark, size: FrameSize, ratio: number) => ({
  across: Math.abs(image.widthPt - size.widthPt) / 2 >= NO_ROOM,
  down: Math.abs(image.widthPt * ratio - size.heightPt) / 2 >= NO_ROOM,
});

export function placePicture(image: ImageMark, size: FrameSize, ratio: number, look: PictureLook): ImageMark {
  const widthPt = baseWidth(size, ratio, look.fit) * look.zoom;
  const heightPt = widthPt * ratio;
  const at = (length: number, room: number, share: number) => (room - length) / 2 + (share * Math.abs(length - room)) / 2;
  return { ...image, picture: look.fit, widthPt, x: at(widthPt, size.widthPt, look.across), y: at(heightPt, size.heightPt, look.down) };
}

export const pictureOf = (marks: Mark[]): ImageMark | undefined => marks.find((mark): mark is ImageMark => mark.kind === "image" && !!mark.picture);

/** A picture file filling a page, or whole on it. */
export const newPicture = (assetId: string, size: FrameSize, ratio: number, fit = PLAIN_LOOK.fit): ImageMark =>
  placePicture({ id: newId(), kind: "image", page: 1, assetId, x: 0, y: 0, widthPt: 1 }, size, ratio, { ...PLAIN_LOOK, fit });

/** How much of a drawing may be cut off to fill the frame. */
const SMALL_LOSS = 0.1;

/** A drawing in a frame: filling it when the two are about the same shape, else whole. */
export function newDrawing(assetId: string, size: FrameSize, ratio: number): ImageMark {
  const shapes = [ratio, size.heightPt / size.widthPt];
  return newPicture(assetId, size, ratio, Math.min(...shapes) / Math.max(...shapes) < 1 - SMALL_LOSS ? "fit" : "fill");
}

/** Gives a frame a picture in place of the one it has, or takes it away. */
export const setPicture = (frameId: string, picture: ImageMark | undefined): Edit =>
  updateFrame(frameId, (frame) => {
    const marks = frame.marks.filter((mark) => mark.kind !== "image" || !mark.picture);
    if (!picture && marks.length === frame.marks.length) return frame;
    return { ...frame, marks: picture ? [picture, ...marks] : marks };
  });

export const setPictureLook =
  (frameId: string, patch: Partial<PictureLook>): Edit =>
  (project) => {
    const picture = pictureOf(findFrame(project, frameId)?.frame.marks ?? []);
    const ratio = picture ? assetRatio(project, picture.assetId) : 0;
    if (!picture || !ratio) return project;
    const size = frameSize(project);
    return updateFrame(frameId, (frame) => ({
      ...frame,
      marks: frame.marks.map((mark) => (mark === picture ? placePicture(picture, size, ratio, { ...pictureLook(picture, size, ratio), ...patch }) : mark)),
    }))(project);
  };

/* ---------- finding ---------- */

/** Where frames in no scene are kept, in place of a scene's id. */
export const UNORGANIZED = "unorganized";

/** `home` is the id of its scene, or UNORGANIZED, and `frames` are all there. */
export type FoundFrame = { home: string; frames: Frame[]; frame: Frame; frameIndex: number; scene?: Scene; sceneIndex: number };

export function findFrame(project: Project, frameId: string | undefined | null): FoundFrame | null {
  if (!frameId) return null;
  const homes = [{ home: UNORGANIZED, frames: project.looseFrames ?? [], sceneIndex: -1 }, ...project.scenes.map((scene, sceneIndex) => ({ home: scene.id, frames: scene.frames ?? [], scene, sceneIndex }))];
  for (const found of homes) {
    const frameIndex = found.frames.findIndex((frame) => frame.id === frameId);
    if (frameIndex >= 0) return { ...found, frame: found.frames[frameIndex]!, frameIndex };
  }
  return null;
}

/** The storyboard as it is printed and presented: the frames of every scene, in order. */
export const sceneFrames = (project: Project): Frame[] => project.scenes.flatMap((scene) => scene.frames ?? []);

/** Every frame, in order. Those in no scene come first. */
export const allFrames = (project: Project): Frame[] => [...(project.looseFrames ?? []), ...sceneFrames(project)];

export const framesOf = (project: Project, shotId: string): Frame[] => allFrames(project).filter((frame) => frame.shotId === shotId);

const labels = new WeakMap<Project, Map<string, string>>();

/** What each linked frame is called: 3B, 3B.2, 3B.3… in frame order. */
export function frameLabels(project: Project): Map<string, string> {
  const known = labels.get(project);
  if (known) return known;
  const shots = new Map(project.scenes.flatMap((scene, i) => scene.shots.map((shot, j) => [shot.id, shotIdLabel(project, i, j)] as const)));
  const counts = new Map<string, number>();
  const out = new Map<string, string>();
  const mark = project.settings.general.shotIdStyle === "decimal" ? "-" : ".";
  for (const { id, shotId } of allFrames(project)) {
    const shot = shotId && shots.get(shotId);
    if (!shotId || !shot) continue;
    const n = (counts.get(shotId) ?? 0) + 1;
    counts.set(shotId, n);
    out.set(id, n === 1 ? shot : `${shot}${mark}${n}`);
  }
  labels.set(project, out);
  return out;
}

export const NOT_LINKED = "Not linked";
export const frameLabel = (project: Project, frameId: string): string => frameLabels(project).get(frameId) ?? NOT_LINKED;

/* ---------- what is written under a frame ---------- */

export const frameCaption = (project: Project, frame: Frame): string => frame.caption ?? shotCaptionText(findShot(project, frame.shotId)?.shot);

export const DEFAULT_FRAME_FIELDS = ["shot", "type", "lens", "movement", "caption"];
const NEVER_UNDER = ["pages", "eighths", "lines"];

/** What can be written under frames, in the order it is written. The caption comes last, on its own line. */
export const frameFieldChoices = (project: Project): { id: string; label: string }[] => [
  ...projectColumns(project)
    .filter((column) => !NEVER_UNDER.includes(column.id))
    .map(({ id, label }) => ({ id, label: id === "shot" ? "Number" : label })),
  { id: "caption", label: "Caption" },
];

export const frameFields = (project: Project): string[] => project.settings.storyboard?.fields ?? DEFAULT_FRAME_FIELDS;

export const toggleFrameField =
  (id: string): Edit =>
  (project) => {
    const now = frameFields(project);
    const fields = now.includes(id) ? now.filter((one) => one !== id) : [...now, id];
    return { ...project, settings: { ...project.settings, storyboard: { ...project.settings.storyboard, fields } } };
  };

export type FrameText = { number?: string; details: string; caption?: string };

/** The text under a frame, from the chosen fields. */
export function frameText(project: Project, frame: Frame): FrameText {
  const on = new Set(frameFields(project));
  const found = findShot(project, frame.shotId);
  const details = found
    ? projectColumns(project)
        .filter((column) => column.id !== "shot" && on.has(column.id))
        .map((column) => column.read(project, found.scene, found.shot).text.trim())
        .filter(Boolean)
        .join(" · ")
    : "";
  const caption = on.has("caption") ? frameCaption(project, frame) : "";
  return { ...(on.has("shot") ? { number: frameLabel(project, frame.id) } : {}), details, ...(caption ? { caption } : {}) };
}

/* ---------- edits ---------- */

export const createFrame = (shotId?: string): Frame => ({ id: newId(), ...(shotId ? { shotId } : {}), marks: [] });

/** Changes the frames of a scene, or those in none. */
const changeFrames = (home: string, change: (frames: Frame[]) => Frame[]): Edit =>
  home === UNORGANIZED ? (project) => withLooseFrames(project, change(project.looseFrames ?? [])) : updateScene(home, (scene) => withFrames(scene, change(scene.frames ?? [])));

/** Adds a frame to a scene, at a place or at the end. */
export const addFrame = (home: string, frame: Frame, at?: number): Edit => changeFrames(home, (frames) => [...frames.slice(0, at ?? frames.length), frame, ...frames.slice(at ?? frames.length)]);

export function updateFrame(frameId: string, recipe: (frame: Frame) => Frame): Edit {
  return (project) => {
    const found = findFrame(project, frameId);
    if (!found) return project;
    const next = recipe(found.frame);
    if (next === found.frame) return project;
    return changeFrames(found.home, (frames) => frames.map((frame) => (frame === found.frame ? next : frame)))(project);
  };
}

/** Adds a frame of its shot, in shot order. */
export const addFrameForShot =
  (frame: Frame): Edit =>
  (project) => {
    const found = findShot(project, frame.shotId);
    return found ? updateScene(found.scene.id, (scene) => withFrameInOrder(scene, frame))(project) : project;
  };

/** Shots with no frame yet, of one scene or all of them. */
export function shotsWithoutFrames(project: Project, sceneId?: string): Shot[] {
  const drawn = new Set(allFrames(project).map((frame) => frame.shotId));
  return project.scenes.filter((scene) => !sceneId || scene.id === sceneId).flatMap((scene) => scene.shots.filter((shot) => !drawn.has(shot.id)));
}

/** Gives every shot that has none a blank frame, in shot order. */
export const framesForShots =
  (sceneId?: string): Edit =>
  (project) =>
    shotsWithoutFrames(project, sceneId).reduce((p, shot) => addFrameForShot(createFrame(shot.id))(p), project);

export const deleteFrame =
  (frameId: string): Edit =>
  (project) => {
    const found = findFrame(project, frameId);
    return found ? changeFrames(found.home, (frames) => frames.filter((frame) => frame !== found.frame))(project) : project;
  };

/** A frame of the same shot with the same drawing, for the next moment of it. */
export const copyOfFrame = (frame: Frame): Frame => ({ ...structuredClone(frame), id: newId(), marks: copyMarks(frame.marks) });

/** Where frames can go: among those of a scene or of UNORGANIZED, before one or at the end; to a shot; or to a new shot at the end of a scene. */
export type FramePlace = { home: string; before?: string } | { shotId: string } | { home: string; newShot: Shot };

/** Moves frames, in the order they are in now. */
export const moveFrames =
  (frameIds: string[], to: FramePlace): Edit =>
  (project) => {
    const moving = allFrames(project).filter((frame) => frameIds.includes(frame.id));
    if (moving.length === 0) return project;
    if ("shotId" in to) return moving.reduce((p, { id }) => frameToShot(id, to.shotId)(p), project);
    if (to.home !== UNORGANIZED && !project.scenes.some((scene) => scene.id === to.home)) return project;
    if ("newShot" in to) {
      // One frame with a caption tells what the new shot is, as when a shot is made for it.
      const caption = moving.length === 1 ? moving[0]!.caption?.trim() : undefined;
      const withShot = addShot(to.home, caption ? { ...to.newShot, notes: caption } : to.newShot)(project);
      return moveFrames(frameIds, { shotId: to.newShot.id })(caption ? setFrameCaption(moving[0]!.id, undefined)(withShot) : withShot);
    }
    return placeFrames(moving, to.home, to.before)(project);
  };

/** Puts frames in a row. Those from another scene lose their shot, and keep what they said. */
const placeFrames =
  (moving: Frame[], home: string, before?: string): Edit =>
  (project) => {
    const coming = moving.map((frame) => (findFrame(project, frame.id)!.home === home ? frame : unlinked(frame, findShot(project, frame.shotId)?.shot)));
    const homes = new Set(moving.map((frame) => findFrame(project, frame.id)!.home));
    // Put before one that moves along, they go before the next one that stays.
    const there = (home === UNORGANIZED ? project.looseFrames : project.scenes.find((scene) => scene.id === home)?.frames) ?? [];
    const at = there.findIndex((frame) => frame.id === before);
    const next = at < 0 ? undefined : there.slice(at).find((frame) => !moving.includes(frame));
    const from = there.indexOf(moving[0]!);
    if (from >= 0 && moving.every((frame, i) => there[from + i] === frame) && there[from + moving.length] === next) return project;
    const without = [...homes].reduce((p, one) => changeFrames(one, (frames) => frames.filter((frame) => !moving.includes(frame)))(p), project);
    return changeFrames(home, (frames) => {
      const place = next ? frames.indexOf(next) : frames.length;
      return [...frames.slice(0, place), ...coming, ...frames.slice(place)];
    })(without);
  };

/**
 * Makes a frame one of a shot. A drawing takes the place of a frame of the shot that is
 * still empty. Else a frame of the same scene stays where it is, and one from
 * elsewhere comes after those the shot has.
 */
const frameToShot =
  (frameId: string, shotId: string): Edit =>
  (project) => {
    const found = findFrame(project, frameId);
    const shot = findShot(project, shotId);
    if (!found || !shot || found.frame.shotId === shotId) return project;
    const frame: Frame = { ...found.frame, shotId };
    const blank = frame.marks.length > 0 ? shot.scene.frames?.find((one) => one.shotId === shotId && one.marks.length === 0) : undefined;
    if (!blank && found.scene === shot.scene) return linkFrame(frameId, shotId)(project);
    const without = deleteFrame(frameId)(project);
    if (!blank) return updateScene(shot.scene.id, (scene) => withFrameInOrder(scene, frame))(without);
    const caption = frame.caption ?? blank.caption;
    return updateFrame(blank.id, () => ({ ...frame, ...(caption !== undefined ? { caption } : {}) }))(without);
  };

/** Links a frame to a shot, or to none. It stays where it is, and keeps a caption of its own. */
export const linkFrame = (frameId: string, shotId: string | undefined): Edit =>
  updateFrame(frameId, (frame) => {
    if (frame.shotId === shotId) return frame;
    const { shotId: _before, ...rest } = frame;
    return shotId ? { ...rest, shotId } : rest;
  });

/** An empty caption is one that says nothing; no caption follows the shot. */
export const setFrameCaption = (frameId: string, caption: string | undefined): Edit =>
  updateFrame(frameId, (frame) => {
    if (frame.caption === caption) return frame;
    const { caption: _before, ...rest } = frame;
    return caption === undefined ? rest : { ...rest, caption };
  });

/** Makes a shot for a frame of a scene: after the shot of the frame before it, with the frame's caption as its notes. */
export const shotForFrame =
  (frameId: string, shot: Shot): Edit =>
  (project) => {
    const found = findFrame(project, frameId);
    if (!found?.scene) return project;
    const { shots } = found.scene;
    const places = found.frames.slice(0, found.frameIndex).map((frame) => shots.findIndex((one) => one.id === frame.shotId) + 1);
    const at = places.filter(Boolean).pop() ?? shots.length;
    const caption = found.frame.caption?.trim();
    const { caption: _moved, ...rest } = found.frame;
    return updateScene(found.scene.id, (scene) => ({
      ...scene,
      shots: [...scene.shots.slice(0, at), caption ? { ...shot, notes: caption } : shot, ...scene.shots.slice(at)],
      frames: scene.frames!.map((frame) => (frame === found.frame ? { ...rest, shotId: shot.id } : frame)),
    }))(project);
  };
