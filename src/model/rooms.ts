/*
 * Rooms: places several setups are in, of any scene. What is drawn in the room
 * shows on the plan of each setup in it. A setup adds items of its own, can
 * hide items of the room, and can have its own version of one (`from`).
 *
 * A setup without a room has a plan that is all its own. A room is only made
 * when a second setup is to share that plan, or when asked for.
 */
import { followItems, tiedItems, withTies } from "../lib/planItems";
import { newId } from "../lib/ids";
import { copyMarks, retied, type Edit } from "./edits";
import { findSetup, updateSetup } from "./setups";
import type { Mark, Project, Room, Scene, Setup, Sheet } from "./types";

/** A blank sheet: Letter, on its side. */
export const blankSheet = (): Sheet => ({ widthPt: 792, heightPt: 612, marks: [] });

const BLANK = blankSheet();

/** What starts out shared: the set and pictures. People, lights and drawings start in one setup. */
const SHARED_SHAPES = ["wall", "door", "window", "furniture", "axis", "north"];
export const startsShared = (mark: Mark): boolean => mark.kind === "image" || (mark.kind === "shape" && SHARED_SHAPES.includes(mark.shape));

/** A camera always belongs to one setup. */
export const canShare = (mark: Mark): boolean => !(mark.kind === "shape" && mark.shape === "camera");

/* ---------- lookups ---------- */

export const findRoom = (project: Project, roomId: string | undefined): Room | undefined => (roomId ? project.rooms?.find((room) => room.id === roomId) : undefined);

export const roomOf = (project: Project, setup: Setup): Room | undefined => findRoom(project, setup.roomId);

export const setupsInRoom = (project: Project, roomId: string): Setup[] => project.scenes.flatMap((scene) => scene.setups ?? []).filter((setup) => setup.roomId === roomId);

/** The setups an item of a room shows in. */
export const setupsShowing = (project: Project, roomId: string, markId: string): Setup[] => setupsInRoom(project, roomId).filter((setup) => !setup.hidden?.includes(markId));

/** The setup's plan as it shows: the room's items it doesn't hide, then its own. 180° lines and arrows are where their items are. */
export function planOf(project: Project, setup: Setup): Sheet {
  const room = roomOf(project, setup);
  const sheet = room?.sheet ?? setup.plan ?? BLANK;
  const marks = room ? [...room.sheet.marks.filter((mark) => !setup.hidden?.includes(mark.id)), ...(setup.plan?.marks ?? [])] : sheet.marks;
  const drawn = followItems(marks, sheet);
  return drawn === sheet.marks ? sheet : { ...sheet, marks: drawn };
}

/** Items hidden in this setup, apart from those it has its own version of. */
export function hiddenItems(project: Project, setup: Setup): Mark[] {
  const own = new Set(setup.plan?.marks.map((mark) => mark.from));
  return roomOf(project, setup)?.sheet.marks.filter((mark) => setup.hidden?.includes(mark.id) && !own.has(mark.id)) ?? [];
}

/** Where an item of a setup's plan is kept: in its room, or with the setup, maybe as its version of a room's item. */
export function whereIs(project: Project, setup: Setup, markId: string): "room" | "setup" | "version" | undefined {
  const room = roomOf(project, setup);
  if (room?.sheet.marks.some((mark) => mark.id === markId)) return "room";
  const own = setup.plan?.marks.find((mark) => mark.id === markId);
  if (!own) return undefined;
  return own.from && room?.sheet.marks.some((mark) => mark.id === own.from) ? "version" : "setup";
}

/* ---------- writing a plan back ---------- */

const alike = (a: Mark[], b: Mark[]) => a.length === b.length && a.every((mark, i) => mark === b[i]);

const withoutFrom = (mark: Mark): Mark => {
  if (mark.from === undefined) return mark;
  const { from: _from, ...rest } = mark;
  return rest as Mark;
};

export const updateRoom =
  (roomId: string, recipe: (room: Room) => Room): Edit =>
  (project) => {
    const room = findRoom(project, roomId);
    const next = room && recipe(room);
    return !next || next === room ? project : { ...project, rooms: project.rooms!.map((one) => (one === room ? next : one)) };
  };

const setRoomMarks = (roomId: string, marks: Mark[]): Edit =>
  updateRoom(roomId, (room) => (alike(room.sheet.marks, marks) ? room : { ...room, sheet: { ...room.sheet, marks } }));

/** Sets what belongs to the setup alone. */
const setOwnMarks = (setupId: string, marks: Mark[]): Edit =>
  updateSetup(setupId, (setup) => (alike(setup.plan?.marks ?? [], marks) ? setup : { ...setup, plan: { ...(setup.plan ?? BLANK), marks } }));

const setHidden = (setupId: string, ids: string[]): Edit =>
  updateSetup(setupId, (setup) => {
    const { hidden = [], ...rest } = setup;
    const next = [...new Set(ids)];
    if (next.length === hidden.length && next.every((id, i) => id === hidden[i])) return setup;
    return next.length > 0 ? { ...rest, hidden: next } : rest;
  });

/**
 * Stores a plan that was changed. Items of the room go back to the room, so
 * they change for every setup in it; new ones go where their kind starts out.
 */
export const writePlan =
  (setupId: string, shown: Sheet, next: Sheet): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    if (!setup) return project;
    const room = roomOf(project, setup);
    const kept = new Map([...(room?.sheet.marks ?? []), ...(setup.plan?.marks ?? [])].map((mark) => [mark.id, mark]));
    const before = new Map(shown.marks.map((mark) => [mark.id, mark]));
    // A 180° line or an arrow between items is where they are: what it was drawn as stays.
    const store = (mark: Mark): Mark => {
      const old = kept.get(mark.id);
      const was = before.get(mark.id);
      if (!old || !was || old === was) return mark;
      if (mark.kind !== "shape" || old.kind !== "shape") return mark === was ? old : mark;
      if (mark.shape === "move") {
        // An arrow whose item was taken off the plan stays where it was last.
        const [had, has] = [tiedItems(shown.marks, mark), tiedItems(next.marks, mark)];
        if ((had.from && !has.from) || (had.to && !has.to)) return withTies(mark, { ...(has.from ? { from: mark.plan!.ties!.from } : {}), ...(has.to ? { to: mark.plan!.ties!.to } : {}) });
        return JSON.stringify(mark) === JSON.stringify(was) ? old : mark;
      }
      if (mark === was) return old;
      const { x, y, widthPt, heightPt, rotation } = old;
      const placed = { ...mark, x, y, widthPt, heightPt, rotation };
      return JSON.stringify(placed) === JSON.stringify(old) ? old : placed;
    };
    const marks = next.marks.map(store);
    if (!room) return updateSetup(setupId, (one) => ({ ...one, plan: { ...next, marks } }))(project);

    const after = new Map(marks.map((mark) => [mark.id, mark]));
    const inRoom = new Set(room.sheet.marks.map((mark) => mark.id));
    const fresh = marks.filter((mark) => !kept.has(mark.id));
    const joins = (mark: Mark) => startsShared(mark) && !mark.from;
    const roomMarks = [...room.sheet.marks.flatMap((mark) => (before.has(mark.id) ? (after.get(mark.id) ?? []) : mark)), ...fresh.filter(joins)];
    const own = marks.filter((mark) => !inRoom.has(mark.id) && (kept.has(mark.id) || !joins(mark)));
    const { marks: _marks, ...page } = next;
    const withPage = updateRoom(room.id, (one) => {
      const sheet = { ...page, marks: alike(one.sheet.marks, roomMarks) ? one.sheet.marks : roomMarks };
      return JSON.stringify({ ...one.sheet, marks: [] }) === JSON.stringify({ ...sheet, marks: [] }) && sheet.marks === one.sheet.marks ? one : { ...one, sheet };
    })(project);
    // Deleting the setup's version of an item brings the room's back.
    const dropped = new Set((setup.plan?.marks ?? []).filter((mark) => mark.from && !after.has(mark.id)).map((mark) => mark.from!));
    return setHidden(setupId, (setup.hidden ?? []).filter((id) => !dropped.has(id)))(setOwnMarks(setupId, own)(withPage));
  };

/* ---------- rooms and setups ---------- */

const nameTaken = (project: Project, name: string) => project.rooms?.some((room) => room.name.toLowerCase() === name.toLowerCase());

/** The first free name: "Kitchen", "Kitchen 2"… */
function freeName(project: Project, name: string): string {
  let n = 2;
  let next = name;
  while (nameTaken(project, next)) next = `${name} ${n++}`;
  return next;
}

const roomName = (project: Project, scene: Scene | undefined): string => {
  const place = scene?.heading.location.trim().toLowerCase();
  return freeName(project, place ? place.charAt(0).toUpperCase() + place.slice(1) : "Room");
};

/** Turns a setup's own plan into a room: the set is shared from now on, the rest stays the setup's. */
export const makeRoom =
  (setupId: string, roomId: string): Edit =>
  (project) => {
    const found = findSetup(project, setupId);
    if (!found || roomOf(project, found.setup)) return project;
    const plan = found.setup.plan ?? BLANK;
    const room: Room = { id: roomId, name: roomName(project, found.scene), sheet: { ...plan, marks: plan.marks.filter(startsShared).map(withoutFrom) } };
    const { hidden: _hidden, ...setup } = found.setup;
    const own = plan.marks.filter((mark) => !startsShared(mark)).map(withoutFrom);
    return updateSetup(setupId, () => ({ ...setup, roomId, plan: { widthPt: plan.widthPt, heightPt: plan.heightPt, marks: own } }))({ ...project, rooms: [...(project.rooms ?? []), room] });
  };

/** Puts a setup in a room. Its own items stay its own. */
export const joinRoom =
  (setupId: string, roomId: string): Edit =>
  (project) => {
    const room = findRoom(project, roomId);
    const setup = findSetup(project, setupId)?.setup;
    if (!room || !setup || setup.roomId === roomId) return project;
    return updateSetup(setupId, ({ hidden: _hidden, ...one }) => ({ ...one, roomId, ...(one.plan ? { plan: { ...one.plan, marks: one.plan.marks.map(withoutFrom) } } : {}) }))(project);
  };

/** Takes a setup out of its room. It keeps a copy of what it showed, so its plan looks the same. */
export const leaveRoom =
  (setupId: string): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    if (!room) return project;
    const shared = room.sheet.marks.filter((mark) => !setup.hidden?.includes(mark.id));
    const copies = copyMarks(shared);
    const ids = new Map(shared.map((mark, i) => [mark.id, copies[i]!.id]));
    const marks = [...copies, ...retied((setup.plan?.marks ?? []).map(withoutFrom), (id) => ids.get(id) ?? id)];
    return updateSetup(setupId, ({ hidden: _hidden, roomId: _room, ...one }) => ({ ...one, plan: { ...structuredClone(room.sheet), marks } }))(project);
  };

/** Gives a setup a copy of its room, so changes there no longer reach the other setups. */
export const copyRoom =
  (setupId: string, newRoomId: string): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    if (!room) return project;
    const marks = copyMarks(room.sheet.marks);
    const ids = new Map(room.sheet.marks.map((mark, i) => [mark.id, marks[i]!.id]));
    const copy: Room = { id: newRoomId, name: freeName(project, `${room.name} copy`), sheet: { ...structuredClone(room.sheet), marks } };
    const own = retied(setup.plan?.marks ?? [], (id) => ids.get(id) ?? id).map((mark) => {
      const from = mark.from && ids.get(mark.from);
      return from ? { ...mark, from } : withoutFrom(mark);
    });
    const joined = updateSetup(setupId, (one) => ({ ...one, roomId: newRoomId, ...(one.plan ? { plan: { ...one.plan, marks: own } } : {}) }))({ ...project, rooms: [...project.rooms!, copy] });
    return setHidden(setupId, (setup.hidden ?? []).flatMap((id) => ids.get(id) ?? []))(joined);
  };

export const renameRoom =
  (roomId: string, name: string): Edit =>
  (project) => {
    const text = name.trim();
    if (!text || project.rooms?.some((room) => room.id !== roomId && room.name.toLowerCase() === text.toLowerCase())) return project;
    return updateRoom(roomId, (room) => (room.name === text ? room : { ...room, name: text }))(project);
  };

/** Removes a room. The setups in it keep a copy of what they showed. */
export const deleteRoom =
  (roomId: string): Edit =>
  (project) => {
    if (!findRoom(project, roomId)) return project;
    const left = setupsInRoom(project, roomId).reduce((p, setup) => leaveRoom(setup.id)(p), project);
    const { rooms, ...rest } = left;
    const kept = rooms!.filter((room) => room.id !== roomId);
    return kept.length > 0 ? { ...rest, rooms: kept } : rest;
  };

/** Rooms no setup is in. They are kept until they are deleted. */
export const emptyRooms = (project: Project): Room[] => (project.rooms ?? []).filter((room) => setupsInRoom(project, room.id).length === 0);

/* ---------- new setups from another ---------- */

/** What a new setup starts with when it is in the same place as another: its room, people and lights, but no cameras or movement. */
export function planInSameRoom(setup: Setup): Pick<Setup, "roomId" | "hidden" | "plan"> {
  const people = (setup.plan?.marks ?? []).filter((mark) => mark.from || (mark.kind === "shape" && (mark.shape === "actor" || mark.shape === "light")));
  return {
    ...(setup.roomId ? { roomId: setup.roomId } : {}),
    ...(setup.hidden ? { hidden: [...setup.hidden] } : {}),
    ...(people.length > 0 ? { plan: { ...(setup.plan ?? BLANK), marks: copyMarks(people) } } : {}),
  };
}

/** A copy of the set a setup is in: shared items and pictures, as a plan of its own. */
export const planCopyOfRoom = (project: Project, setup: Setup): Sheet => {
  const { marks, ...page } = planOf(project, setup);
  const set = marks.filter((mark) => whereIs(project, setup, mark.id) === "room" || startsShared(mark));
  return { ...structuredClone(page), marks: copyMarks(set).map(withoutFrom) };
};

/* ---------- one item ---------- */

/** Stops sharing items here: this setup gets its own versions, under new ids. The other setups keep theirs. */
export const makeOwn =
  (setupId: string, ids: Map<string, string>): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    if (!room) return project;
    const taken = room.sheet.marks.filter((mark) => ids.has(mark.id));
    const own = [...(setup.plan?.marks ?? []), ...taken.map((mark) => ({ ...structuredClone(mark), id: ids.get(mark.id)!, from: mark.id }))];
    return setHidden(setupId, [...(setup.hidden ?? []), ...taken.map((mark) => mark.id)])(setOwnMarks(setupId, own)(project));
  };

/** Makes items of a room this setup's alone, such as the new part of a wall that is its own. */
export const takeFromRoom =
  (setupId: string, ids: string[]): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    const taken = room?.sheet.marks.filter((mark) => ids.includes(mark.id)) ?? [];
    if (!room || taken.length === 0) return project;
    return setOwnMarks(setupId, [...(setup.plan?.marks ?? []), ...taken])(setRoomMarks(room.id, room.sheet.marks.filter((mark) => !taken.includes(mark)))(project));
  };

/** Shares a setup's own items with its room. Its version of a room's item takes that item's place in every setup. */
export const shareItems =
  (setupId: string, ids: string[]): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    if (!room) return project;
    const moving = (setup.plan?.marks ?? []).filter((mark) => ids.includes(mark.id) && canShare(mark));
    if (moving.length === 0) return project;
    const instead = new Map(moving.flatMap((mark) => (mark.from ? [[mark.from, { ...withoutFrom(mark), id: mark.from }] as const] : [])));
    const known = new Set(room.sheet.marks.map((mark) => mark.id));
    const added = moving.filter((mark) => !mark.from || !known.has(mark.from)).map(withoutFrom);
    const shared = setRoomMarks(room.id, [...room.sheet.marks.map((mark) => instead.get(mark.id) ?? mark), ...added])(project);
    const own = setOwnMarks(setupId, setup.plan!.marks.filter((mark) => !moving.includes(mark)))(shared);
    return setHidden(setupId, (setup.hidden ?? []).filter((id) => !instead.has(id)))(own);
  };

/** Drops a setup's own versions of items, so the room's show again. */
export const backToRoom =
  (setupId: string, ids: string[]): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const dropped = (setup?.plan?.marks ?? []).filter((mark) => ids.includes(mark.id) && mark.from);
    if (!setup || dropped.length === 0) return project;
    const own = setOwnMarks(setupId, setup.plan!.marks.filter((mark) => !dropped.includes(mark)))(project);
    return setHidden(setupId, (setup.hidden ?? []).filter((id) => !dropped.some((mark) => mark.from === id)))(own);
  };

export const hideItems =
  (setupId: string, ids: string[]): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    return room ? setHidden(setupId, [...(setup.hidden ?? []), ...room.sheet.marks.flatMap((mark) => (ids.includes(mark.id) ? mark.id : []))])(project) : project;
  };

export const showHiddenItems =
  (setupId: string): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    if (!setup) return project;
    const back = new Set(hiddenItems(project, setup).map((mark) => mark.id));
    return setHidden(setupId, (setup.hidden ?? []).filter((id) => !back.has(id)))(project);
  };

/* ---------- a change to something shared ---------- */

const look = ({ level: _level, ...mark }: Mark) => JSON.stringify(mark);

/** The items of a room that were changed or removed between two versions of it. New ones and front to back order don't count. */
export function changedItems(before: Mark[], after: Mark[]): string[] {
  const now = new Map(after.map((mark) => [mark.id, mark]));
  return before.flatMap((mark) => {
    const next = now.get(mark.id);
    return next && (next === mark || look(next) === look(mark)) ? [] : mark.id;
  });
}

/**
 * Makes a change to shared items count for one setup only: the room goes back
 * to how it was, and the setup keeps the change as its own versions, under new
 * ids. What was removed is hidden in this setup instead.
 */
export const onlyHere =
  (setupId: string, before: Mark[], ids: Map<string, string>): Edit =>
  (project) => {
    const setup = findSetup(project, setupId)?.setup;
    const room = setup && roomOf(project, setup);
    if (!room) return project;
    const now = new Map(room.sheet.marks.map((mark) => [mark.id, mark]));
    const own = [...(setup.plan?.marks ?? [])];
    for (const [id, newMarkId] of ids) {
      const mark = now.get(id);
      if (mark) own.push({ ...mark, id: newMarkId, from: id });
    }
    const old = before.filter((mark) => ids.has(mark.id) || now.has(mark.id)).map((mark) => (ids.has(mark.id) ? mark : now.get(mark.id)!));
    const known = new Set(before.map((mark) => mark.id));
    const restored = setRoomMarks(room.id, [...old, ...room.sheet.marks.filter((mark) => !known.has(mark.id))])(project);
    return setHidden(setupId, [...(setup.hidden ?? []), ...ids.keys()])(setOwnMarks(setupId, own)(restored));
  };

/** New ids for a set of items, to give to `makeOwn` and `onlyHere`. */
export const newIds = (ids: string[]): Map<string, string> => new Map(ids.map((id) => [id, newId()]));
