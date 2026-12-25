/* The floor plan tools: putting items down, rooms, walls corner after corner, and the Movement tool. */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { isTyping } from "../../../hooks/useGlobalShortcuts";
import { alongWall, canMoveOn, canTie, endsOf, facing, followItems, isTwoEnded, newPlanItem, ontoWall, positionsOf, stopAt, withEnds, withPosition, withTies, type PlanKind } from "../../../lib/planItems";
import { lineUpCorner, lineUpLength, roomWalls, usualRoom } from "../../../lib/planWalls";
import { hitsShape, MIN_SHAPE_PT, rotationToward, shapeCenter } from "../../../lib/shapeGeometry";
import * as edits from "../../../model/edits";
import { inUsualStyle } from "../../../model/markDefaults";
import type { ShapeMark } from "../../../model/types";
import { applyDrawing, drawing } from "../../../stores/drawing";
import { breakUndoGroup } from "../../../stores/projectStore";
import { useSessionStore } from "../../../stores/sessionStore";
import { ShapeGraphic } from "../ShapeGraphic";
import { boxFrom, type Pt } from "./newShape";
import { outlinePoints } from "./ShapeHandles";
import type { ShapeHits } from "./shapeHits";
import { pickPoint } from "./usePathPoints";
import { apart, capture, DRAG_PX, type ShapePage } from "./useShapePage";

type Keys = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
/** One of an item's positions: 0 is where it starts. */
type Position = { shape: ShapeMark; at: number };

type PlanDrag =
  | { type: "place"; start: Pt }
  /** The next corner of walls drawn one after another. */
  | { type: "corner" }
  /** The Movement tool, from an item or from the floor. */
  | { type: "movement"; start: Pt; source: Position | null };

export function usePlanDrawing(page: ShapePage, hits: ShapeHits) {
  const { project, pageNum, widthPt, heightPt, k, clickPt, wallReach, shapes, walls, scale, activeTool, snapDegrees, toPt, snapFrom } = page;
  const tool = useSessionStore((s) => s.planKind);
  const roomShape = useSessionStore((s) => s.roomShape);
  const placeSeveral = useSessionStore((s) => s.placeSeveral);
  const nextActor = useSessionStore((s) => s.nextActor);
  const dragRef = useRef<PlanDrag | null>(null);
  /** What a click would put down, or a drag is making. */
  const [preview, setPreview] = useState<ShapeMark | null>(null);
  const [room, setRoom] = useState<ShapeMark[]>([]);
  /** Outlined while the Movement tool is on: what a drag starts from or is tied to. */
  const [rings, setRings] = useState<ShapeMark[]>([]);
  /** Dashed lines from corners the pointer was pulled in line with. */
  const [levels, setLevels] = useState<[Pt, Pt][]>([]);
  /** Walls being drawn corner after corner: the corners so far, and the walls between them. */
  const chainRef = useRef<{ points: Pt[]; ids: string[] } | null>(null);
  const [chain, setChain] = useState<{ points: Pt[]; hover?: Pt } | null>(null);

  /** Stops showing what a click would put down. */
  const clearShown = () => {
    setPreview(null);
    setRoom([]);
    setRings([]);
  };
  useEffect(() => {
    if (!dragRef.current) clearShown();
  }, [activeTool, tool, nextActor]);

  /** Shorter than this was a click. */
  const isClick = (a: Pt, b: Pt) => apart(a, b) < DRAG_PX / k;
  const newItem = (kind: PlanKind, at: Pt) => inUsualStyle(project.settings, newPlanItem(kind, pageNum, at, shapes, scale));
  const addToPlan = (made: ShapeMark[]) => {
    breakUndoGroup();
    applyDrawing(edits.addMarks(made));
    breakUndoGroup();
  };
  const ontoAnyWall = (p: Pt) => ontoWall(shapes, "wall", p, wallReach);

  /* ---------- lining up corners ---------- */

  /** How close a wall comes to another corner's level before it is pulled there. Ctrl turns it off, as for guides. */
  const levelReach = (e: Pick<Keys, "ctrlKey" | "metaKey">) => (e.ctrlKey || e.metaKey ? 0 : DRAG_PX / k);
  /** Shows what a corner was pulled in line with, and returns where it is now. */
  const lineUpWith = (found: { at: Pt; with: Pt[] }): Pt => {
    setLevels(found.with.map((q) => [q, found.at]));
    return found.at;
  };
  const clearLevels = () => setLevels([]);
  const levelRoom = (p: Pt, e: Keys) => lineUpCorner(walls.flatMap(endsOf), p, levelReach(e));

  /* ---------- the Movement tool ---------- */

  const isAt = (shape: ShapeMark, p: Pt) => hitsShape(shape, p, clickPt) || stopAt(shape, p, clickPt) >= 0;
  /** What the Movement tool would take further from a point: an item, and which of its positions that is. */
  const moverAt = (p: Pt): Position | null => {
    const shape = hits.front().find((one) => canMoveOn(one.shape) && !one.locked && isAt(one, p));
    return shape ? { shape, at: hitsShape(shape, p, clickPt) ? 0 : stopAt(shape, p, clickPt) + 1 } : null;
  };
  /** What an arrow let go at a point is tied to. */
  const tieAt = (p: Pt, but?: string): ShapeMark | undefined => hits.front().find((one) => canTie(one) && one.id !== but && isAt(one, p));
  /**
   * What dragging with the Movement tool makes. From an item: its next position,
   * or an arrow to the camera, actor or light it is let go on. From the floor:
   * an arrow. Null when it was only a click on an item.
   */
  const movementAt = (from: Pt, to: Pt, source: Position | null, shift: boolean): { made: ShapeMark; tied: ShapeMark[]; position?: number } | null => {
    if (isClick(from, to)) return source ? null : { made: newItem("move", from), tied: [] };
    const start = source?.shape ?? tieAt(from);
    const end = tieAt(to, start?.id);
    if (source && !end) {
      const straight = shift ? snapFrom(shapeCenter(positionsOf(source.shape)[source.at]!), to, true) : to;
      return { made: withPosition(source.shape, source.at, straight), tied: [], position: source.at };
    }
    const drawn = withEnds(newItem("move", from), from, end ? to : snapFrom(from, to, shift));
    const arrow = withTies(drawn, { ...(start ? { from: start.id } : {}), ...(end ? { to: end.id } : {}) });
    return { made: followItems([...shapes, arrow], { widthPt, heightPt }).at(-1) as ShapeMark, tied: [start, end].flatMap((one) => one ?? []) };
  };

  /* ---------- rooms and single items ---------- */

  /** The walls of the room a press at `a` and a drag to `b` make. */
  const roomAt = (a: Pt, b: Pt, e: Keys): ShapeMark[] => {
    const wallsOf = (from: Pt, to: Pt) => roomWalls(roomShape, pageNum, from, to, shapes, scale).map((wall) => inUsualStyle(project.settings, wall));
    if (isClick(a, b)) return wallsOf(...usualRoom(roomShape, b, scale));
    const from = ontoAnyWall(a) ?? a;
    let to = ontoAnyWall(b) ?? levelRoom(b, e).at;
    if (e.shiftKey) {
      const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      to = { x: from.x + Math.sign(to.x - from.x || 1) * side, y: from.y + Math.sign(to.y - from.y || 1) * side };
    }
    return wallsOf(from, to);
  };

  /** The item a press at `a` and a drag to `b` make. A press alone puts down one of the usual size. */
  const itemAt = (a: Pt, b: Pt, shift: boolean): ShapeMark => {
    const kind = tool === "room" ? "wall" : tool;
    const dragged = !isClick(a, b);
    if (kind === "furniture" && dragged) return { ...newItem(kind, a), ...boxFrom(a, b, shift) };
    if (kind === "camera" || kind === "light" || kind === "actor") {
      // Pressed where it stands and dragged to where it looks.
      const made = newItem(kind, a);
      const item = kind === "actor" && nextActor ? { ...made, plan: { ...made.plan, label: nextActor } } : made;
      return { ...item, rotation: dragged ? rotationToward(item, b, shift ? 15 : (snapDegrees ?? undefined)) : facing(shapes, a) };
    }
    if (!isTwoEnded(kind)) return newItem(kind, b);
    const item = newItem(kind, a);
    if (!dragged) return kind === "door" || kind === "window" ? alongWall(shapes, item, a, wallReach) : item;
    const from = ontoWall(shapes, kind, a, wallReach) ?? a;
    return withEnds(item, from, ontoWall(shapes, kind, b, wallReach) ?? snapFrom(from, b, shift));
  };

  /* ---------- walls corner after corner ---------- */

  /** The walls being drawn, without those taken back with undo. */
  const chainNow = () => {
    const now = chainRef.current;
    if (!now) return null;
    const there = new Set(drawing().marks.map((mark) => mark.id));
    while (now.ids.length > 0 && !there.has(now.ids[now.ids.length - 1]!)) {
      now.ids.pop();
      now.points.pop();
    }
    return now;
  };
  const endChain = () => {
    chainRef.current = null;
    setChain(null);
    clearLevels();
  };
  // Undo took a wall back: the next one starts from the corner before it.
  useEffect(() => {
    const now = chain && chainNow();
    if (now && now.points.length !== chain.points.length) setChain({ points: [...now.points] });
  }, [project.marks]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Where the next corner goes for a pointer: the first corner, a wall close by, or a straight angle level with another corner. */
  const nextCorner = (p: Pt, e: Keys): Pt => {
    const { points, ids } = chainRef.current!;
    const [first, last] = [points[0]!, points[points.length - 1]!];
    const near = ids.length >= 2 && apart(first, p) <= wallReach ? first : ontoAnyWall(p);
    if (near) {
      clearLevels();
      return near;
    }
    return lineUpWith(lineUpLength(walls, last, snapFrom(last, p, e.shiftKey), levelReach(e)));
  };
  const addCorner = (to: Pt) => {
    const now = chainRef.current!;
    const last = now.points[now.points.length - 1]!;
    // The same place again, as in a double-click: that was the last one.
    if (apart(to, last) < (DRAG_PX * 1.5) / k) return endChain();
    const wall = withEnds(newItem("wall", last), last, to);
    addToPlan([wall]);
    useSessionStore.getState().select("mark", wall.id);
    now.points.push(to);
    now.ids.push(wall.id);
    if (now.ids.length >= 3 && to === now.points[0]) return endChain();
    setChain({ points: [...now.points] });
  };
  useEffect(() => {
    if (!chain) return;
    if (activeTool !== "plan" || tool !== "wall") return endChain();
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.key === "Enter" || e.key === "Escape") endChain();
      else if (e.key === "Backspace" || e.key === "Delete") {
        const now = chainNow()!;
        const id = now.ids.pop();
        now.points.pop();
        if (id) {
          breakUndoGroup();
          applyDrawing(edits.deleteMarks([id]));
          breakUndoGroup();
        }
        if (now.points.length === 0) endChain();
        else setChain({ points: [...now.points], hover: chain.hover });
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  /* ---------- the pointer ---------- */

  /** Puts an item down, or starts drawing one. */
  const start = (n: Pt, e: ReactPointerEvent) => {
    const at = toPt(n);
    capture(e);
    if (chainNow()) {
      dragRef.current = { type: "corner" };
      return;
    }
    if (tool === "move") {
      dragRef.current = { type: "movement", start: at, source: moverAt(at) };
      return;
    }
    setRings([]);
    dragRef.current = { type: "place", start: at };
    if (tool === "room") setRoom(roomAt(at, at, e));
    // A press alone starts walls corner by corner, so there is nothing to show yet.
    else if (tool !== "wall") setPreview(itemAt(at, at, e.shiftKey));
  };

  /** Shows what a click would do before it is made. A finger has nothing to show. */
  const hover = (p: Pt, e: ReactPointerEvent) => {
    if (e.pointerType === "touch") return;
    if (tool === "move") {
      const source = moverAt(p);
      setRings(source ? [positionsOf(source.shape)[source.at]!] : []);
    } else if (tool === "room") setRoom(roomAt(p, p, e));
    else if (tool !== "wall" && tool !== "axis") setPreview(itemAt(p, p, e.shiftKey));
  };

  /** Returns true when a plan tool used the event. */
  const move = (n: Pt, e: ReactPointerEvent): boolean => {
    const drag = dragRef.current;
    if (!drag && activeTool !== "plan" && !chainRef.current) return false;
    const p = toPt(n);
    if (chainRef.current && drag?.type !== "movement" && drag?.type !== "place") setChain({ points: [...chainNow()!.points], hover: nextCorner(p, e) });
    else if (!drag) hover(p, e);
    else if (drag.type === "movement") {
      const now = movementAt(drag.start, p, drag.source, e.shiftKey);
      setPreview(now?.made ?? null);
      setRings(now?.tied ?? []);
    } else if (drag.type === "place" && tool === "room") {
      setRoom(roomAt(drag.start, p, e));
      if (!e.shiftKey && !ontoAnyWall(p)) lineUpWith(levelRoom(p, e));
      else clearLevels();
    } else if (drag.type === "place") setPreview(tool === "wall" && isClick(drag.start, p) ? null : itemAt(drag.start, p, e.shiftKey));
    return true;
  };

  const up = (n: Pt, e: ReactPointerEvent): boolean => {
    const drag = dragRef.current;
    if (!drag) return false;
    dragRef.current = null;
    clearShown();
    clearLevels();
    const p = toPt(n);
    /** Another one can follow with Shift held, or when the tool was double-clicked. */
    const several = e.shiftKey || placeSeveral;
    const session = useSessionStore.getState;

    if (drag.type === "corner") {
      if (chainNow()) addCorner(nextCorner(p, e));
    } else if (drag.type === "movement") {
      const done = movementAt(drag.start, p, drag.source, e.shiftKey);
      if (!done) {
        session().select("mark", drag.source!.shape.id);
        return true;
      }
      const { made, position } = done;
      breakUndoGroup();
      applyDrawing(position === undefined ? edits.addMarks([made]) : edits.replaceMark(made));
      breakUndoGroup();
      if (several) return true;
      session().setActiveTool("select");
      session().select("mark", made.id);
      if (position !== undefined) pickPoint(made, position);
    } else if (tool === "room") {
      const made = roomAt(drag.start, p, e);
      if (made.length === 0) return true;
      addToPlan(made);
      if (several) return true;
      session().setActiveTool("select");
      session().selectMarks(made.map((wall) => wall.id));
    } else if (tool === "wall" && isClick(drag.start, p)) {
      const first = ontoAnyWall(drag.start) ?? drag.start;
      chainRef.current = { points: [first], ids: [] };
      setChain({ points: [first] });
    } else {
      const shape = itemAt(drag.start, p, e.shiftKey);
      if (shape.shape === "furniture") {
        shape.widthPt = Math.max(MIN_SHAPE_PT, shape.widthPt);
        shape.heightPt = Math.max(MIN_SHAPE_PT, shape.heightPt);
      }
      addToPlan([shape]);
      // Someone picked from the cast is put down once.
      if (nextActor) session().setPlanKind("actor", { several: placeSeveral });
      // Walls come several at a time; anything else is adjusted next.
      if (several && shape.shape !== "wall") return session().clearSelection(), true;
      if (shape.shape !== "wall") session().setActiveTool("select");
      session().select("mark", shape.id);
    }
    return true;
  };
  const cancel = () => {
    dragRef.current = null;
    clearShown();
    clearLevels();
  };
  /** The pointer left the page: nothing would be put down. */
  const leave = () => {
    if (!dragRef.current && activeTool === "plan") clearShown();
  };

  const chainEnd = chain?.points[chain.points.length - 1];
  /** The wall on to the pointer. */
  const nextWall = chainEnd && chain.hover && apart(chain.hover, chainEnd) > DRAG_PX / k ? { ...withEnds(newItem("wall", chainEnd), chainEnd, chain.hover), id: "next-wall" } : null;
  const drawnWalls = [...room, ...(nextWall ? [nextWall] : [])];
  const layer: ReactNode = (
    <>
      {[...(preview ? [preview] : []), ...drawnWalls].map((shape, i) => (
        <g key={i} opacity={0.7}>
          <ShapeGraphic project={project} shape={shape} k={k} />
        </g>
      ))}
      {rings.map((shape, i) => (
        <polygon key={i} className="plan-ring" points={outlinePoints(shape, k, 5 / k)} />
      ))}
      {levels.map(([a, b], i) => (
        <line key={i} className="plan-level" x1={a.x * k} y1={a.y * k} x2={b.x * k} y2={b.y * k} />
      ))}
      {chain?.points.map((p, i) => (
        <circle key={i} cx={p.x * k} cy={p.y * k} r={i === 0 && chain.points.length >= 3 && chain.hover === p ? 7 : 4} fill="#ffffff" stroke="#4a9eff" strokeWidth={1.5} />
      ))}
    </>
  );

  return {
    start,
    move,
    up,
    cancel,
    leave,
    levelReach,
    lineUpWith,
    clearLevels,
    tieAt,
    showRings: setRings,
    preview,
    /** Walls being drawn. */
    drawnWalls: nextWall || preview?.shape !== "wall" ? drawnWalls : [...drawnWalls, preview],
    /** How many corners of walls are down. */
    placed: chain?.points.length ?? 0,
    layer,
  };
}
