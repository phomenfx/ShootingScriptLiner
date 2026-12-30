/** Rooms, the items setups share through them, and new setups in the same place. */
import { type PlanKind, type PlanTool, facingCamera, followItems, itemName, lineActors, newPlanItem, putDown } from "../lib/planItems";
import { newId } from "../lib/ids";
import { PLAN_SCALES } from "../lib/planSizes";
import { closedWalls, cornerNear, isWall, removeCorner, roomWalls, splitWall, usualRoom, withOpenings, type RoomShape } from "../lib/planWalls";
import type { Point } from "../lib/geometry";
import { endsOf } from "../lib/planItems";
import { deleteMarks, updateMark, type Edit } from "../model/edits";
import { inUsualStyle } from "../model/markDefaults";
import {
  backToRoom,
  canShare,
  changedItems,
  copyRoom,
  deleteRoom,
  emptyRooms,
  findRoom,
  hiddenItems,
  hideItems,
  joinRoom,
  leaveRoom,
  makeOwn,
  makeRoom,
  newIds,
  onlyHere,
  planOf,
  planCopyOfRoom,
  planInSameRoom,
  renameRoom,
  roomOf,
  setupsInRoom,
  setupsShowing,
  shareItems,
  takeFromRoom,
  showHiddenItems,
  whereIs,
} from "../model/rooms";
import { addSetup, createSetup, findSetup, nextSetupName, shotsOf } from "../model/setups";
import { findSheet, onSheet, updateSheet } from "../model/sheets";
import type { Mark, PlanInfo, PlanScale, Project, Scene, Setup, ShapeMark, Sheet } from "../model/types";
import { suggestionsFor } from "../model/suggestions";
import { applyDrawing, currentSheet, drawing, openSetupId, watchDrawing } from "../stores/drawing";
import { applyIntoLastStep, breakUndoGroup, pointerHeld, useProjectStore } from "../stores/projectStore";
import type { Notice } from "../stores/sessionStore";
import { addAndSelect, selectedMarks } from "./marks";
import { newShotInSetup } from "./setups";
import { project, session } from "./shared";
import { sceneInUse } from "./sheets";

function step(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

/** The setup whose plan is in front. */
export function planSetup(p: Project = project()): Setup | undefined {
  const ref = currentSheet();
  return ref?.startsWith("setup:") ? findSetup(p, ref.slice("setup:".length))?.setup : undefined;
}

const inSetups = (n: number) => (n === 1 ? "1 setup" : `${n} setups`);

/* ---------- "Only here", after changing something shared ---------- */

/** Changes this close together, such as those of one drag, are told about once. */
const SETTLE_MS = 500;

let watching: { setupId: string; roomId: string; before: Mark[]; timer: ReturnType<typeof setTimeout> } | null = null;
let shown: Notice | null = null;

function drop(): void {
  if (shown) session().clearNotice(shown);
  shown = null;
}

/** Says that a change to something shared reached other setups too, and offers to keep it here. */
function tell(): void {
  if (!watching) return;
  if (pointerHeld()) {
    watching.timer = setTimeout(tell, SETTLE_MS);
    return;
  }
  const { setupId, roomId, before } = watching;
  watching = null;
  const p = project();
  const after = findRoom(p, roomId)?.sheet.marks;
  if (!after) return;
  const old = new Map(before.map((mark) => [mark.id, mark]));
  const ids = changedItems(before, after).filter((id) => setupsShowing(p, roomId, id).length > 1);
  const first = old.get(ids[0] ?? "");
  if (!first) return;
  const now = new Map(after.map((mark) => [mark.id, mark]));
  const kinds = new Set(
    ids.map((id) => {
      const [was, is] = [old.get(id)!, now.get(id)];
      if (!is) return "removed from";
      const still = ({ x: _x, y: _y, points: _points, plan, ...rest }: Mark & { x?: number; y?: number; points?: unknown; plan?: ShapeMark["plan"] }) => JSON.stringify({ ...rest, plan: { ...plan, stops: 0 } });
      return still(was as never) === still(is as never) ? "moved in" : "changed in";
    })
  );
  const count = Math.max(...ids.map((id) => setupsShowing(p, roomId, id).length));
  const what = ids.length === 1 ? itemName(now.get(first.id) ?? first) : `${ids.length} items`;
  const notice: Notice = {
    over: true,
    text: `${what} ${kinds.size === 1 ? [...kinds][0] : "changed in"} ${inSetups(count)}.`,
    action: {
      label: "Only here",
      run: () => {
        const own = newIds(ids);
        const picked = session().selection;
        drop();
        // Walls that came with the change, such as the sides of a part pushed out, go along.
        const came = after.filter((mark) => isWall(mark) && !before.some((old) => old.id === mark.id)).map((mark) => mark.id);
        applyIntoLastStep((now) => takeFromRoom(setupId, came)(onlyHere(setupId, before, own)(now)));
        if (picked?.kind === "mark") {
          const there = new Set(drawing().marks.map((mark) => mark.id));
          session().selectMarks(picked.ids.map((id) => own.get(id) ?? id).filter((id) => there.has(id)));
        }
      },
    },
  };
  shown = notice;
  session().flashNotice(notice);
  // It only ever keeps this change here: the message goes at the next one.
  const stop = useProjectStore.subscribe((s) => {
    if (s.project === p) return;
    stop();
    if (shown === notice) drop();
  });
}

watchDrawing((before, after) => {
  const setup = planSetup(after);
  const room = setup && roomOf(after, setup);
  const old = room && findRoom(before, room.id);
  if (!setup || !room || !old || old.sheet.marks === room.sheet.marks) return;
  if (watching && (watching.setupId !== setup.id || watching.roomId !== room.id)) {
    clearTimeout(watching.timer);
    tell();
  }
  if (watching) clearTimeout(watching.timer);
  watching = { setupId: setup.id, roomId: room.id, before: watching?.before ?? old.sheet.marks, timer: setTimeout(tell, SETTLE_MS) };
});

/** Undo, redo and other changes end what was being watched: there is nothing left to offer. */
export function forgetSharedChange(): void {
  if (watching) clearTimeout(watching.timer);
  watching = null;
  drop();
}

/* ---------- sharing one item or several ---------- */

export type Sharing = {
  setup: Setup;
  room: string;
  /** The picked items by where they are kept. */
  shared: string[];
  own: string[];
  versions: string[];
  /** How many setups the shared ones show in. */
  count: number;
};

/** Where items of the open plan are kept, or null when the setup isn't in a room or they are only cameras. */
export function sharingOf(p: Project, setup: Setup | undefined, marks: Mark[]): Sharing | null {
  const room = setup && roomOf(p, setup);
  if (!room) return null;
  const at = (place: ReturnType<typeof whereIs>) => marks.filter((mark) => canShare(mark) && whereIs(p, setup, mark.id) === place).map((mark) => mark.id);
  const [shared, own, versions] = [at("room"), at("setup"), at("version")];
  if (shared.length + own.length + versions.length === 0) return null;
  return { setup, room: room.name, shared, own, versions, count: Math.max(0, ...shared.map((id) => setupsShowing(p, room.id, id).length)) };
}

const picked = (): Sharing | null => sharingOf(project(), planSetup(), selectedMarks());

/** What stays picked after items got other ids. */
function reselect(ids: Map<string, string>): void {
  const there = new Set(drawing().marks.map((mark) => mark.id));
  session().selectMarks((session().selection?.ids ?? []).map((id) => ids.get(id) ?? id).filter((id) => there.has(id)));
}

export function keepHere(): void {
  const at = picked();
  if (!at?.shared.length) return;
  const ids = newIds(at.shared);
  step(makeOwn(at.setup.id, ids));
  reselect(ids);
}

/** Shares what is picked with the room. A version of a room's item replaces it in every setup. */
export function shareWithRoom(): void {
  const at = picked();
  const moving = at ? [...at.own, ...at.versions] : [];
  if (!at || moving.length === 0) return;
  const from = new Map((at.setup.plan?.marks ?? []).flatMap((mark) => (moving.includes(mark.id) && mark.from ? [[mark.id, mark.from] as const] : [])));
  step(shareItems(at.setup.id, moving));
  reselect(from);
}

export function followRoom(): void {
  const at = picked();
  if (!at?.versions.length) return;
  const from = new Map((at.setup.plan?.marks ?? []).flatMap((mark) => (mark.from ? [[mark.id, mark.from] as const] : [])));
  step(backToRoom(at.setup.id, at.versions));
  reselect(from);
}

export function hideHere(): void {
  const at = picked();
  if (!at?.shared.length) return;
  step(hideItems(at.setup.id, withOpenings(drawing().marks, at.shared)));
  reselect(new Map());
}

export function showHiddenHere(): void {
  const setup = planSetup();
  if (!setup) return;
  const ids = hiddenItems(project(), setup).map((mark) => mark.id);
  step(showHiddenItems(setup.id));
  session().selectMarks(ids);
}

/** What can be done about sharing what is picked, for menus and buttons. */
/** What can be done about it. `short` is the name on a button beside the words. */
export function sharingActions(at: Sharing): { label: string; short: string; hint: string; run: () => void }[] {
  return [
    ...(at.shared.length ? [{ label: "Only in this setup", short: "Only here", hint: `${at.setup.name} gets its own. The other setups keep theirs.`, run: keepHere }] : []),
    ...(at.shared.length ? [{ label: "Hide in this setup", short: "Hide here", hint: "It stays in the other setups.", run: hideHere }] : []),
    ...(at.versions.length ? [{ label: "Go back to the room's version", short: "Use the room's", hint: "Share it again, as it is in the other setups.", run: followRoom }] : []),
    ...(at.versions.length ? [{ label: "Use this version in every setup", short: "Use in all", hint: "Share it again, as it is here.", run: shareWithRoom }] : []),
    ...(at.own.length && !at.versions.length ? [{ label: "Share with the room", short: "Share with room", hint: "It shows in every setup in the room.", run: shareWithRoom }] : []),
  ];
}

/* ---------- rooms of setups ---------- */

/** Puts a setup in a room, by id. `with:ID` is the place another setup is in, which becomes a room; blank is none. */
export function setRoom(setupId: string, choice: string): void {
  const p = project();
  const setup = findSetup(p, setupId)?.setup;
  if (!setup || choice === (setup.roomId ?? "")) return;
  session().clearSelection();
  if (choice === "") step(leaveRoom(setupId));
  else if (choice === "new") step(makeRoom(setupId, newId()));
  else if (choice.startsWith("with:")) {
    const roomId = newId();
    step((now) => joinRoom(setupId, roomId)(makeRoom(choice.slice("with:".length), roomId)(now)));
  } else step(joinRoom(setupId, choice));
  session().select("setup", setupId);
}

export function separateRoom(setupId: string): void {
  session().clearSelection();
  step(copyRoom(setupId, newId()));
  session().select("setup", setupId);
}

export function nameRoom(roomId: string, name: string): void {
  const before = project();
  step(renameRoom(roomId, name));
  if (name.trim() && project() === before && findRoom(before, roomId)?.name !== name.trim()) session().flashNotice(`There already is a room ${name.trim()}.`);
}

export const deleteEmptyRooms = (): void => step((p) => emptyRooms(p).reduce((next, room) => deleteRoom(room.id)(next), p));

export function setPlanScale(scale: PlanScale | undefined): void {
  const id = planSetup()?.id;
  if (id) session().setSketches(scale ? session().sketches.filter((one) => one !== id) : [...session().sketches, id]);
  step(
    updateSheet(currentSheet(), (sheet) => {
      const { scale: _before, ...rest } = sheet;
      return scale ? { ...rest, scale } : rest;
    })
  );
}

/** Changes how long one foot or meter is on the page. Goes on one undo step while a slider moves or a number is typed. */
export const setScaleLength = (pt: number): void =>
  useProjectStore.getState().apply(updateSheet(currentSheet(), (sheet) => (sheet.scale && sheet.scale.pt !== pt ? { ...sheet, scale: { ...sheet.scale, pt } } : sheet)));

/**
 * Before something is put on a blank plan: gives it the scale other plans of
 * its scene have, or else the project's. When there are none, asks for one first.
 */
function withScale(then: () => void): void {
  const p = project();
  const setup = planSetup(p);
  const sheet = findSheet(p, currentSheet());
  if (!setup || !sheet || sheet.scale || sheet.marks.length > 0 || session().sketches.includes(setup.id)) return then();
  const started = (plans: (Sheet | undefined)[]) => plans.filter((plan): plan is Sheet => !!plan && (!!plan.scale || plan.marks.length > 0));
  const plansOf = (scene: Scene) => started((scene.setups ?? []).map((one) => roomOf(p, one)?.sheet ?? one.plan));
  const last = plansOf(findSetup(p, setup.id)!.scene).at(-1) ?? started([...(p.rooms ?? []).map((room) => room.sheet), ...p.scenes.flatMap(plansOf)]).at(-1);
  if (last) {
    if (last.scale) setPlanScale({ ...last.scale });
    return then();
  }
  session().askScale((unit) => {
    if (unit) setPlanScale(PLAN_SCALES[unit]);
    else session().setSketches(p.scenes.flatMap((scene) => (scene.setups ?? []).map((one) => one.id)));
    then();
  });
}

/** Picks what the plan tool puts down next: one, or with `several` one after another. An actor can come with a name. */
export function pickPlanTool(kind: PlanTool, { several = false, actor = null }: { several?: boolean; actor?: string | null } = {}): void {
  if (kind === "axis") return addAxis();
  withScale(() => session().setPlanKind(kind, { several, actor }));
}

/** How far from a wall a door put down by the menu still goes on it. */
const NEAR_WALL_PT = 14;

/** Puts an item of the usual size down at a point, as a click with its tool does. */
export function addPlanItem(kind: PlanKind, at: Point, info: Pick<PlanInfo, "label" | "light"> = {}): void {
  if (kind === "axis") return addAxis();
  withScale(() => {
    const { marks, settings } = drawing();
    const item = inUsualStyle(settings, newPlanItem(kind, 1, at, marks, findSheet(project(), currentSheet())?.scale));
    session().setActiveTool("select");
    addAndSelect([putDown({ ...item, plan: { ...item.plan, ...info } }, at, marks, NEAR_WALL_PT)]);
  });
}

/** Puts a room of the usual size down around a point. */
export function addRoomAt(shape: RoomShape, at: Point): void {
  withScale(() => {
    const { marks, settings } = drawing();
    const scale = findSheet(project(), currentSheet())?.scale;
    const walls = roomWalls(shape, 1, ...usualRoom(shape, at, scale), marks, scale).map((wall) => inUsualStyle(settings, wall));
    session().setActiveTool("select");
    addAndSelect(walls);
    session().selectMarks(walls.map((wall) => wall.id));
  });
}

/** Names nobody on the plan has yet. */
function notOnPlan(p: Project, setup: Setup, names: string[]): string[] {
  const there = new Set(planOf(p, setup).marks.flatMap((mark) => (mark.kind === "shape" && mark.shape === "actor" && mark.plan?.label ? [mark.plan.label.trim().toLowerCase()] : [])));
  return [...new Set(names)].filter((name) => name.trim() && !there.has(name.trim().toLowerCase()));
}

const inShotsOf = (p: Project, setup: Setup): string[] => shotsOf(findSetup(p, setup.id)!.scene, setup.id).flatMap((shot) => shot.cast ?? []);

/** Who the Actor tool puts down next when nobody was picked: the first in the setup's shots who isn't on the plan. */
export function nextInShots(): string | undefined {
  const p = project();
  const setup = planSetup(p);
  return setup && notOnPlan(p, setup, inShotsOf(p, setup))[0];
}

/** The cast to put on the plan: who is in the setup's shots first, then everyone else, without those who are there. */
export function castForPlan(p: Project): string[] {
  const setup = planSetup(p);
  if (!setup) return [];
  const { scene } = findSetup(p, setup.id)!;
  const inScene = scene.shots.flatMap((shot) => shot.cast ?? []);
  return notOnPlan(p, setup, [...inShotsOf(p, setup), ...inScene, ...suggestionsFor(p, "cast", {})]);
}

/** Writes the length of every wall. On a plan without a scale, asks for one first. */
export function toggleSizes(): void {
  if (findSheet(project(), currentSheet())?.scale) return session().setShowSizes(!session().showSizes);
  session().askScale((unit) => {
    if (!unit) return;
    setPlanScale(PLAN_SCALES[unit]);
    session().setShowSizes(true);
  });
}

/* ---------- a new setup from the open one ---------- */

export type SetupStart = "same" | "copy" | "blank";

/**
 * Adds a setup to the scene in use: in the same room as the open one, with a
 * copy of its set, or with a blank plan. The first time a plan is shared it
 * becomes a room.
 */
export function newSetupFrom(start: SetupStart): void {
  const p = project();
  const from = findSetup(p, openSetupId(p, session().planId))?.setup;
  const scene = sceneInUse(p);
  if (!from || !scene) return;
  const id = newId();
  const roomId = newId();
  step((now) => {
    const ready = start === "same" ? makeRoom(from.id, roomId)(now) : now;
    const like = findSetup(ready, from.id)!.setup;
    const setup: Setup = {
      ...createSetup(nextSetupName(ready, scene)),
      id,
      ...(start === "same" ? planInSameRoom(like) : start === "copy" ? { plan: planCopyOfRoom(ready, like) } : {}),
    };
    return addSetup(scene.id, setup)(ready);
  });
  session().select("setup", id);
  const made = findSetup(project(), id)?.setup;
  const room = made && roomOf(project(), made);
  if (room) session().flashNotice({ over: true, text: `${made.name} shares ${room.name} with ${setupsInRoom(project(), room.id).length === 2 ? from.name : "the other setups in it"}. Cameras, actors and lights stay with their setup.` });
}

/* ---------- plan items ---------- */

/** The 180° line tool: a line between the plan's first two actors, or one to draw when there aren't two. */
export function addAxis(): void {
  const marks = drawing().marks;
  const known = marks.find((mark) => mark.kind === "shape" && mark.shape === "axis" && lineActors(marks, mark));
  if (known) {
    session().setActiveTool("select");
    session().select("mark", known.id);
    return;
  }
  const names = [...new Set(marks.flatMap((mark) => (mark.kind === "shape" && mark.shape === "actor" && mark.plan?.label ? [mark.plan.label] : [])))];
  if (names.length < 2) {
    session().setPlanKind("axis");
    session().flashNotice({ over: true, text: "With two actors on the plan the line runs between them. Without them, drag to draw it." });
    return;
  }
  const page = drawing().script!.pages[0]!;
  const axis = inUsualStyle(drawing().settings, newPlanItem("axis", 1, { x: page.widthPt / 2, y: page.heightPt / 2 }, marks));
  // Placed on its actors at once: that is where it stays in setups that don't have them.
  const placed = followItems([...marks, { ...axis, plan: { between: [names[0]!, names[1]!] } }], page).at(-1) as ShapeMark;
  session().setActiveTool("select");
  addAndSelect([facingCamera(placed, marks)]);
}

/* ---------- corners ---------- */

/**
 * After a wall was cut or pushed out: drops walls that were pushed level again,
 * and keeps new parts of a wall that is this setup's own out of the room.
 */
export function settleWalls(before: Mark[], wallId: string): void {
  const { marks } = drawing();
  const closed = closedWalls(before, marks);
  if (closed.length > 0) applyIntoLastStep(onSheet(currentSheet(), deleteMarks(closed)));
  const setup = planSetup();
  if (!setup || whereIs(project(), setup, wallId) === "room") return;
  const known = new Set(before.map((mark) => mark.id));
  const fresh = marks.filter((mark) => isWall(mark) && !known.has(mark.id)).map((mark) => mark.id);
  if (fresh.length > 0) applyIntoLastStep(takeFromRoom(setup.id, fresh));
}

/** Adds a corner on a wall, at a point or where it was last clicked, and picks the longer part. */
export function addCorner(id: string, at?: Point): void {
  const before = drawing().marks;
  const wall = before.find((mark) => mark.id === id);
  if (!wall || !isWall(wall)) return;
  const [a, b] = endsOf(wall);
  const spot = session().wallSpot;
  const share = spot?.id === id ? spot.share : 0.5;
  const cut = splitWall(before, id, at ?? { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
  if (!cut) return session().flashNotice({ over: true, text: "This wall is too short for another corner." });
  breakUndoGroup();
  applyDrawing((p) => ({ ...p, marks: cut.marks }));
  settleWalls(before, id);
  breakUndoGroup();
  session().setWallSpot(null);
  session().select("mark", (cut.parts[0].widthPt >= cut.parts[1].widthPt ? cut.parts[0] : cut.parts[1]).id);
}

/** Takes out the corner of a wall near a point, when only two walls meet there. */
export function takeOutCorner(id: string, at: Point, reachPt: number): void {
  breakUndoGroup();
  applyDrawing((p) => {
    const wall = p.marks.find((mark) => mark.id === id);
    const corner = wall && isWall(wall) ? cornerNear(p.marks, wall, at, reachPt) : null;
    return corner ? { ...p, marks: removeCorner(p.marks, wall as ShapeMark, corner) } : p;
  });
  breakUndoGroup();
  session().select("mark", id);
}

/** Changes one plan item as its own undo step. */
export function editPlanItem(id: string, edit: (shape: ShapeMark) => ShapeMark): void {
  breakUndoGroup();
  applyDrawing(updateMark(id, (mark) => (mark.kind === "shape" ? edit(mark) : mark)));
  breakUndoGroup();
}

/** Names an item on the plan. A blank name takes its name away. */
export const nameItem = (id: string, name: string): void =>
  editPlanItem(id, (shape) => {
    const { label: _before, ...plan } = shape.plan ?? {};
    return { ...shape, plan: name.trim() ? { ...plan, label: name.trim() } : plan };
  });

export const flipItem = (id: string): void => editPlanItem(id, (shape) => ({ ...shape, plan: { ...shape.plan, flip: !shape.plan?.flip } }));

/** Adds a shot to the camera's setup, on that camera when the setup lists it. */
export function newShotFromCamera(id: string): void {
  const setup = planSetup();
  const camera = drawing().marks.find((mark) => mark.id === id);
  if (!setup || camera?.kind !== "shape") return;
  const letter = camera.plan?.label?.trim().toLowerCase();
  const rows = setup.defaults.cameras ?? [];
  const row = rows.length > 1 ? rows.findIndex((one) => letter && one.name.trim().toLowerCase() === letter) : -1;
  newShotInSetup(setup.id, row >= 0 ? row : undefined);
}
