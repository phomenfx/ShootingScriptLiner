/* Search everything: scenes, shots, setups, storyboard frames and pages, and notes on the script. */
import { frameCaption, frameLabels } from "./frames";
import { sceneTitle, type Place } from "./projectCheck";
import { choiceLabel } from "./registry";
import { fieldOn } from "./shotFields";
import { listScenes } from "./shotList";
import { setupOf } from "./setups";
import type { Frame, Mark, Project } from "./types";

export type SearchHit = { label: string; detail: string; to: Exclude<Place, { kind: "page" }> };
export type SearchGroup = { label: string; hits: SearchHit[]; more: number };

const PER_GROUP = 8;

/** What is written on a page: notes, and what floor plan items are called. */
const written = (marks: Mark[] | undefined): string[] =>
  (marks ?? []).flatMap((mark) => (mark.kind === "text" && mark.text ? [mark.text] : mark.kind === "shape" && mark.plan ? [mark.plan.label ?? "", mark.plan.light ?? "", ...(mark.plan.models ?? []), mark.plan.notes ?? ""] : []));

export function searchAll(project: Project, query: string): SearchGroup[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const { lists } = project.settings;
  const groups: { label: string; hits: (SearchHit & { rank: number })[] }[] = ["Scenes", "Shots", "Setups", "Storyboard", "Notes on the script"].map((label) => ({ label, hits: [] }));
  const [inScenes, inShots, inSetups, inFrames, inNotes] = groups.map(({ hits }) => hits);
  /** `name` is its number: typing just that puts it first. */
  const look = (hits: typeof inScenes, name: string, texts: (string | undefined)[], hit: SearchHit) => {
    const [short, all] = [name.toLowerCase(), [name, ...texts].filter(Boolean).join(" \n").toLowerCase()];
    if (!words.every((word) => all.includes(word))) return;
    hits!.push({ ...hit, rank: short === words.join(" ") ? 0 : short.startsWith(words[0]!) ? 1 : 2 });
  };

  const frameNames = frameLabels(project);
  const lookAtFrame = (frame: Frame, detail: string) => {
    const name = frameNames.get(frame.id) ?? "";
    const caption = frameCaption(project, frame);
    look(inFrames, name, [caption, ...written(frame.marks)], { label: `Frame ${name || "not linked"}  ${caption}`.trim(), detail, to: { kind: "frame", id: frame.id } });
  };
  const rooms = new Map((project.rooms ?? []).map((room) => [room.id, room]));
  for (const { scene, number, shots } of listScenes(project)) {
    const place = [scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ");
    look(inScenes, number, [sceneTitle(number, scene), scene.heading.time], { label: sceneTitle(number, scene), detail: shots.length === 1 ? "1 shot" : `${shots.length} shots`, to: { kind: "scene", id: scene.id } });
    for (const { shot, id } of shots) {
      const what = [shot.type, shot.subject, shot.additionalInfo && `(${shot.additionalInfo})`].filter(Boolean).join(" ");
      look(inShots, id, [what, shot.angle, shot.notes, ...(shot.cast ?? []), ...(shot.tags ?? []).map((tag) => choiceLabel("tags", tag, lists)), setupOf(scene, shot)?.name], { label: `${id}  ${what}`.trim(), detail: place, to: { kind: "shot", id: shot.id } });
    }
    if (fieldOn(project, "setup"))
      for (const setup of scene.setups ?? []) {
        const room = setup.roomId ? rooms.get(setup.roomId) : undefined;
        look(inSetups, setup.name, [setup.description, room?.name, ...written(setup.plan?.marks), ...written(room?.sheet.marks)], { label: [setup.name, setup.description].filter(Boolean).join("  "), detail: place, to: { kind: "setup", id: setup.id } });
      }
    for (const frame of scene.frames ?? []) lookAtFrame(frame, place);
  }
  for (const frame of project.looseFrames ?? []) lookAtFrame(frame, "Unorganized");
  for (const board of project.boards ?? []) look(inFrames, board.name, written(board.sheet.marks), { label: board.name, detail: "Page", to: { kind: "board", id: board.id } });
  for (const mark of project.marks) {
    if (mark.kind === "text" && mark.text) look(inNotes, "", [mark.text], { label: mark.text.replace(/\s+/g, " "), detail: `Page ${mark.page}`, to: { kind: "mark", id: mark.id } });
  }

  return groups.flatMap(({ label, hits }) => {
    if (hits.length === 0) return [];
    const sorted = [...hits].sort((a, b) => a.rank - b.rank);
    return [{ label, hits: sorted.slice(0, PER_GROUP).map(({ rank: _rank, ...hit }) => hit), more: Math.max(0, hits.length - PER_GROUP) }];
  });
}
