/* In place of the Outliner on the On set tab: what is shot on a day, in order, and the sound recorded with no shot. */
import { AudioLines, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import * as commands from "../../commands";
import { pickKeys } from "../../lib/picking";
import { findSetup } from "../../model/setups";
import { choiceLabel } from "../../model/registry";
import { dayTitle } from "../../model/schedule";
import { formatClock } from "../../model/shotTable";
import { firstToFilm, looseTakes, setRows, takeCounts, type SetRow } from "../../model/takes";
import { useOnSet } from "../../stores/onSet";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { boardLinks, setupLinks } from "../boardMenus";
import { openContextMenu } from "../ContextMenu";
import { Select } from "../properties/parts";
import { ChoiceMark } from "../scenes/GridParts";
import { choiceMenus, pickedHeading } from "../scenes/shotMenu";
import { UnitTag } from "../schedule/UnitTag";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function SetList() {
  const project = useProjectStore((s) => s.project);
  const { dayId, found, sound } = useOnSet();
  const rows = useMemo(() => setRows(project, dayId), [project, dayId]);
  const counts = useMemo(() => takeCounts(project), [project]);
  const recordings = looseTakes(project, dayId).length;
  const shotId = found?.shot.id;

  const selection = useSessionStore((s) => s.selection);
  const picked = !sound && selection?.kind === "shot" && selection.ids.length > 1 ? selection.ids : [];
  const order = [...new Set(rows.flatMap((row) => row.shot?.id ?? []))];

  const rowMenu = (e: MouseEvent, row: SetRow) => {
    if (row.shot && picked.includes(row.shot.id)) return openContextMenu(e, [pickedHeading(picked), ...choiceMenus(project, picked)]);
    if (row.shot) {
      commands.pickSetShot(row.shot.id);
      return openContextMenu(e, [...choiceMenus(project, [row.shot.id]), "separator", { label: "Show on script", onSelect: () => void commands.jumpToShot(row.shot!.id) }, ...boardLinks(project, row.shot.id)]);
    }
    const shots = row.shots ?? [];
    const found = findSetup(project, shots[0]?.setupId ?? row.id);
    openContextMenu(e, [...(shots.length > 0 ? [...choiceMenus(project, shots.map((shot) => shot.id)), "separator" as const] : []), ...(found ? setupLinks(project, found.scene, found.setup.id) : [])]);
  };

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector(".shot-row.selected")?.scrollIntoView({ block: "nearest" });
  }, [shotId, dayId]);

  /** What is at a row's end: its time, or its takes and how it stands. */
  const end = (row: SetRow): ReactNode => {
    const takes = row.shot && counts.get(row.shot.id);
    return (
      <>
        {row.start !== undefined && <span className="row-days">{formatClock(project, row.start)}</span>}
        {takes && <span className="row-days">{plural(takes, "take")}</span>}
        {row.shot && row.shot.status !== "planned" && <ChoiceMark field="status" value={row.shot.status} label={choiceLabel("status", row.shot.status, project.settings.lists)} named={false} />}
      </>
    );
  };

  const line = (row: SetRow) => {
    if (row.kind === "block")
      return (
        <div key={row.id} className="shot-row onset-block">
          <span className="setup-about">{row.name}</span>
          {end(row)}
        </div>
      );
    const isSetup = row.kind === "setup";
    const target = row.shot ?? firstToFilm(row.shots ?? []);
    const selected = !isSetup && !sound && (row.shot?.id === shotId || picked.includes(row.shot?.id ?? ""));
    const pick = () => target && commands.pickSetShot(target.id);
    return (
      <div
        key={row.id}
        role="row"
        tabIndex={0}
        aria-selected={selected}
        style={{ "--unit": row.color } as CSSProperties}
        className={["shot-row setup-row", isSetup && "is-setup", row.inSetup && "in-setup", row.shot?.status === "cut" && "is-cut", selected && "selected"].filter(Boolean).join(" ")}
        onMouseDown={(e) => e.shiftKey && e.preventDefault()}
        onClick={(e) => {
          const keys = row.shot && pickKeys(e);
          if (keys) commands.pickSetShots(row.shot!.id, order, keys);
          else pick();
        }}
        onContextMenu={(e) => rowMenu(e, row)}
        onKeyDown={(e) => e.key === "Enter" && !e.altKey && pick()}
      >
        <UnitTag kind={isSetup ? "setup" : "shot"} color={row.color!} />
        <span className={isSetup ? "setup-name" : "shot-id"}>{row.name}</span>
        <span className="setup-about">{row.about}</span>
        {end(row)}
      </div>
    );
  };

  return (
    <div className="scene-panel onset-shots">
      <div className="scene-tools onset-tools">
        <Select
          label="Day"
          value={dayId ?? ""}
          options={[...(project.days ?? []).map((day) => ({ value: day.id, label: dayTitle(project, day) })), { value: "", label: "Not on a day" }]}
          onChange={(id) => commands.pickSetDay(id || undefined)}
        />
        <button type="button" className="tool-btn" disabled={!found} title="Adds a shot nobody planned after this one, in the same scene and setup" onClick={commands.addShotOnSet}>
          <Plus size={13} strokeWidth={2} /> Shot
        </button>
      </div>
      {/* Always in view, over the shots: room tone and the like can be recorded at any time. */}
      <div role="button" tabIndex={0} aria-pressed={sound} title="Sound recorded with no shot" className={sound ? "shot-row setup-row onset-sound selected" : "shot-row setup-row onset-sound"} onClick={commands.showSound} onKeyDown={(e) => e.key === "Enter" && commands.showSound()}>
        <AudioLines size={14} strokeWidth={1.75} />
        <span className="setup-name">
          Sound<span className="onset-sound-only"> only</span>
        </span>
        <span className="setup-about">Room tone, wild lines</span>
        {recordings > 0 && <span className="row-days">{recordings}</span>}
      </div>
      <div className="scene-list onset-list" ref={list} role="grid" aria-label="Shots of the day">
        {rows.length === 0 && <p className="scene-list-empty">{dayId ? "Nothing is on this day." : project.scenes.length === 0 ? "No shots yet. Add scenes and shots in the Script tab." : "Everything is on a day."}</p>}
        {rows.map(line)}
      </div>
    </div>
  );
}
