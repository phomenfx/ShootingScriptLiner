/* The left panel on the On set tab: what is shot on a day, in order, and the sound recorded with no shot. */
import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import * as commands from "../../commands";
import { choiceLabel } from "../../model/registry";
import { dayTitle } from "../../model/schedule";
import { formatClock } from "../../model/shotTable";
import { firstToFilm, looseTakes, setRows, takeCounts, type SetRow } from "../../model/takes";
import { onSetNow } from "../../stores/onSet";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { Select } from "../properties/parts";
import { ChoiceMark } from "../scenes/GridParts";
import { UnitTag } from "../schedule/UnitTag";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function SetList() {
  const project = useProjectStore((s) => s.project);
  const selection = useSessionStore((s) => s.selection);
  const onSetDay = useSessionStore((s) => s.onSetDay);
  const soundOnly = useSessionStore((s) => s.soundOnly);
  const { dayId, found, sound } = useMemo(() => onSetNow(project, { selection, onSetDay, soundOnly }), [project, selection, onSetDay, soundOnly]);
  const rows = useMemo(() => setRows(project, dayId), [project, dayId]);
  const counts = useMemo(() => takeCounts(project), [project]);
  const recordings = looseTakes(project, dayId).length;
  const shotId = found?.shot.id;

  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.querySelector(".shot-row.selected")?.scrollIntoView({ block: "nearest" }), [shotId, dayId]);

  /** What is at a row's end: its time, or its takes and how it stands. */
  const end = (row: SetRow): ReactNode => {
    const takes = row.shot && counts.get(row.shot.id);
    return (
      <>
        {row.start !== undefined && <span className="setup-shots">{formatClock(row.start)}</span>}
        {takes && <span className="setup-shots">{plural(takes, "take")}</span>}
        {row.shot && row.shot.status !== "planned" && <ChoiceMark field="status" value={row.shot.status} title={choiceLabel("status", row.shot.status, project.settings.lists)} />}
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
    const selected = !isSetup && !sound && row.id === shotId;
    const pick = () => target && commands.pickSetShot(target.id);
    return (
      <div
        key={row.id}
        role="row"
        tabIndex={0}
        aria-selected={selected}
        style={{ "--unit": row.color } as CSSProperties}
        className={["shot-row setup-row", isSetup && "is-setup", row.inSetup && "in-setup", row.shot?.status === "cut" && "is-cut", selected && "selected"].filter(Boolean).join(" ")}
        onClick={pick}
        onKeyDown={(e) => e.key === "Enter" && pick()}
      >
        <UnitTag kind={isSetup ? "setup" : "shot"} color={row.color!} />
        <span className={isSetup ? "setup-name" : "shot-id"}>{row.name}</span>
        <span className="setup-about">{row.about}</span>
        {end(row)}
      </div>
    );
  };

  return (
    <div className="scene-panel">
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
      <div className="scene-list onset-list" ref={list} role="grid" aria-label="Shots of the day">
        {rows.length === 0 && <p className="scene-list-empty">{dayId ? "Nothing is on this day." : project.scenes.length === 0 ? "No shots yet. Add scenes and shots in the Script tab." : "Everything is on a day."}</p>}
        {rows.map(line)}
        <div role="row" tabIndex={0} aria-selected={sound} className={sound ? "shot-row setup-row onset-sound selected" : "shot-row setup-row onset-sound"} onClick={commands.showSound} onKeyDown={(e) => e.key === "Enter" && commands.showSound()}>
          <span className="setup-name">Sound only</span>
          <span className="setup-about">Room tone, wild lines</span>
          {recordings > 0 && <span className="setup-shots">{recordings}</span>}
        </div>
      </div>
    </div>
  );
}
