/* What a printed page shows of a setup's plan, a storyboard frame or page, or a whole room. */
import type { WallEdges } from "../lib/planDrawing";
import { camerasOver } from "../lib/planItems";
import { wallEdges } from "../lib/planWalls";
import { cameraCaption } from "./cameraCaption";
import type { PrintSheet } from "./printLayout";
import { findRoom, setupsInRoom } from "./rooms";
import { findSheet, sheetView } from "./sheets";
import { findSetup, type FoundSetup } from "./setups";
import type { Mark, PlanScale, Project, ShapeMark } from "./types";

export type PrintView = {
  /** The project with the page's marks in place of the script's. */
  view: Project;
  widthPt: number;
  heightPt: number;
  scale?: PlanScale;
  /** What is written under cameras, and those over a 180-degree line. */
  captions: Map<string, string>;
  over: Set<string>;
  /** Walls with a look of their own: their outlines. */
  edges: Map<string, WallEdges>;
};

const isCamera = (mark: Mark): mark is ShapeMark => mark.kind === "shape" && mark.shape === "camera";
const captionsOf = (project: Project, found: FoundSetup, marks: Mark[]) => marks.filter(isCamera).map((camera) => [camera.id, cameraCaption(project, found, camera)] as const);

export function printView(project: Project, ref: PrintSheet): PrintView | undefined {
  if (ref.startsWith("room:")) return roomView(project, ref.slice(5));
  const sheet = findSheet(project, ref as Exclude<PrintSheet, `room:${string}`>);
  if (!sheet) return undefined;
  const found = ref.startsWith("setup:") ? findSetup(project, ref.slice(6)) : null;
  return {
    view: sheetView(project, ref as Exclude<PrintSheet, `room:${string}`>),
    widthPt: sheet.widthPt,
    heightPt: sheet.heightPt,
    ...(sheet.scale ? { scale: sheet.scale } : {}),
    captions: new Map(found ? captionsOf(project, found, sheet.marks) : []),
    over: found ? camerasOver(sheet.marks) : new Set(),
    edges: wallEdges(sheet.marks),
  };
}

/** A room with the cameras of all its setups. */
function roomView(project: Project, roomId: string): PrintView | undefined {
  const room = findRoom(project, roomId);
  if (!room) return undefined;
  const setups = setupsInRoom(project, roomId).map((setup) => findSetup(project, setup.id)!);
  const cameras = setups.map((found) => ({ found, marks: (found.setup.plan?.marks ?? []).filter(isCamera) }));
  const { widthPt, heightPt, scale } = room.sheet;
  const { guides: _guides, ...rest } = project;
  return {
    view: {
      ...rest,
      marks: [...room.sheet.marks, ...cameras.flatMap(({ marks }) => marks)],
      script: { fileName: "", pageCount: 1, pages: [{ widthPt, heightPt, rotation: 0 }], fingerprint: "" },
    },
    widthPt,
    heightPt,
    ...(scale ? { scale } : {}),
    captions: new Map(cameras.flatMap(({ found, marks }) => captionsOf(project, found, marks))),
    over: new Set(),
    edges: wallEdges(room.sheet.marks),
  };
}
