import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  BringToFront,
  SendToBack,
} from "lucide-react";
import * as commands from "../../commands";
import { formatRoom } from "../../lib/planSizes";
import { roomSize } from "../../lib/planWalls";
import * as edits from "../../model/edits";
import { findSheet } from "../../model/sheets";
import type { Project, ShapeMark } from "../../model/types";
import { ShotRow } from "./drawnParts";
import { PlanLook, PlanText } from "./PlanLook";
import { Footer, FooterButton, Group } from "./parts";
import { useSheetRef } from "../../stores/drawing";
import { keysFor, useShortcutKeys } from "../../hooks/useShortcutKeys";

const NAMES: Record<string, [string, string]> = {
  line: ["line", "lines"],
  text: ["note", "notes"],
  shape: ["shape", "shapes"],
  image: ["image", "images"],
};

const ARRANGE = [
  { title: "Align left edges", Icon: AlignStartVertical, run: () => commands.alignSelection("left") },
  { title: "Align centers", Icon: AlignCenterVertical, run: () => commands.alignSelection("center") },
  { title: "Align right edges", Icon: AlignEndVertical, run: () => commands.alignSelection("right") },
  { title: "Align tops", Icon: AlignStartHorizontal, run: () => commands.alignSelection("top") },
  { title: "Align middles", Icon: AlignCenterHorizontal, run: () => commands.alignSelection("middle") },
  { title: "Align bottoms", Icon: AlignEndHorizontal, run: () => commands.alignSelection("bottom") },
  { title: "Space evenly across", Icon: AlignHorizontalSpaceBetween, run: () => commands.distributeSelection("x"), least: 3 },
  { title: "Space evenly down", Icon: AlignVerticalSpaceBetween, run: () => commands.distributeSelection("y"), least: 3 },
  { title: "Bring to front", Icon: BringToFront, run: () => commands.restackSelection("front") },
  { title: "Send to back", Icon: SendToBack, run: () => commands.restackSelection("back") },
];

/** Several marks selected: a count, a shared shot link, and actions for all of them. */
export function MultiMarkInspector({ project, ids }: { project: Project; ids: string[] }) {
  useShortcutKeys(); // redraw when a key changes
  const marks = ids.map((id) => edits.findMark(project, id)).filter((m): m is NonNullable<typeof m> => !!m);
  const items = marks.filter((m): m is ShapeMark => m.kind === "shape" && !!m.plan);
  const sheetRef = useSheetRef();
  const onScript = sheetRef === null;
  const counts = new Map<string, number>();
  for (const mark of marks) counts.set(mark.kind, (counts.get(mark.kind) ?? 0) + 1);
  const summary = [...counts].map(([kind, n]) => `${n} ${NAMES[kind]![n === 1 ? 0 : 1]}`).join(", ");
  const room = roomSize(marks);
  const scale = sheetRef ? findSheet(project, sheetRef)?.scale : undefined;
  const title = room ? (scale ? `Room, ${formatRoom(room, scale)}` : "Room") : `${marks.length} marks`;
  const shotIds = new Set(marks.map((m) => edits.markShotId(m) ?? ""));
  return (
    <>
      <div className="pf-scroll pf-drawn">
        <Group name="multi-arrange" title={title}>
          <p className="pf-none">{summary}. Drag any of them to move them together; the color bar recolors them all.</p>
          {onScript && <ShotRow project={project} ids={ids} label="Link all to shot" shotId={[...shotIds][0]!} mixed={shotIds.size > 1} />}
          <div className="pf-arrange">
            {ARRANGE.map(({ title, Icon, run, least = 2 }) => (
              <button
                key={title}
                type="button"
                className="pf-icon-btn"
                title={marks.length < least ? `${title} (needs ${least} marks)` : title}
                aria-label={title}
                disabled={marks.length < least}
                onClick={run}
              >
                <Icon size={15} strokeWidth={1.75} />
              </button>
            ))}
          </div>
          {onScript && <p className="pf-none">{keysFor("hideShot") || "Hide shot, in the right-click menu,"} hides the shots of every selected mark.</p>}
        </Group>
        {items.length > 0 && (
          <>
            <Group name="look" title="Look" note={items.length < marks.length ? "floor plan items" : undefined}>
              <PlanLook project={project} shapes={items} />
            </Group>
            <PlanText project={project} shapes={items} />
          </>
        )}
      </div>
      <Footer>
        <FooterButton onClick={commands.duplicateSelection}>Duplicate all</FooterButton>
        <FooterButton danger onClick={commands.deleteSelection}>
          Delete all
        </FooterButton>
      </Footer>
    </>
  );
}
