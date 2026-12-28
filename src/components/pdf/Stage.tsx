/*
 * The middle of the window: tabs for the script, the setups' plans, the
 * storyboard pages and the schedule, and the page of the one in front. The script stays mounted
 * behind the others, so it keeps its place.
 */
import type { KeyboardEvent } from "react";
import * as commands from "../../commands";
import { fieldOn } from "../../model/shotFields";
import { shownTab, SheetContext } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore, type StageTab } from "../../stores/sessionStore";
import { ProjectCheck } from "../ProjectCheck";
import { ScheduleTable } from "../schedule/ScheduleTable";
import { ScriptPane } from "./ScriptPane";
import { SheetViewer } from "./SheetViewer";

export const STAGE_TABS: { id: StageTab; label: string }[] = [
  { id: "script", label: "Script" },
  { id: "setups", label: "Setups" },
  { id: "storyboards", label: "Storyboards" },
  { id: "schedule", label: "Schedule" },
];

export function Stage() {
  const tab = useSessionStore((s) => s.tab);
  const setupsOn = useProjectStore((s) => fieldOn(s.project, "setup"));
  const shown = useProjectStore((s) => shownTab(s.project, tab));
  const tabs = STAGE_TABS.filter((t) => t.id !== "setups" || setupsOn);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = by && tabs[tabs.findIndex((t) => t.id === shown) + by];
    if (!next) return;
    e.preventDefault();
    commands.showTab(next.id);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  };

  return (
    <div className="stage">
      <div className="stage-tabs" role="tablist" aria-label="Pages" onKeyDown={onKeyDown}>
        {tabs.map(({ id, label }) => (
          <button key={id} type="button" role="tab" data-tab={id} aria-selected={shown === id} tabIndex={shown === id ? 0 : -1} onClick={() => commands.showTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="stage-body">
        <div className={shown === "script" ? "stage-page" : "stage-page is-behind"} aria-hidden={shown !== "script" || undefined}>
          <SheetContext.Provider value={null}>
            <ScriptPane />
          </SheetContext.Provider>
        </div>
        {shown !== "script" && (
          <div className="stage-page">
            {shown === "schedule" ? <ScheduleTable /> : <SheetViewer key={shown} tab={shown} />}
          </div>
        )}
      </div>
      <ProjectCheck />
    </div>
  );
}
