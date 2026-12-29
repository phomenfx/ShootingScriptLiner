/*
 * The middle of the window: tabs for the script, the setups' plans, the
 * storyboard pages, the tables and the takes, and the page of the one in front.
 * The script stays mounted behind the others, so it keeps its place, and shows
 * beside the takes.
 */
import type { CSSProperties, KeyboardEvent } from "react";
import * as commands from "../../commands";
import { fieldOn } from "../../model/shotFields";
import { shownTab, showsScript, SheetContext } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore, type StageTab } from "../../stores/sessionStore";
import { ProjectCheck } from "../ProjectCheck";
import { TakesSide } from "../onset/TakesSide";
import { TableView } from "../scenes/TableView";
import { ScriptPane } from "./ScriptPane";
import { SheetViewer } from "./SheetViewer";

export const STAGE_TABS: { id: StageTab; label: string }[] = [
  { id: "script", label: "Script" },
  { id: "setups", label: "Setups" },
  { id: "storyboards", label: "Storyboards" },
  { id: "table", label: "Table view" },
  { id: "onset", label: "On set" },
];

export function Stage() {
  const tab = useSessionStore((s) => s.tab);
  const setupsOn = useProjectStore((s) => fieldOn(s.project, "setup"));
  const shown = useProjectStore((s) => shownTab(s.project, tab));
  const { takesShare, swapSides } = usePrefsStore((s) => s.panels);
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
      <div className={["stage-body", shown === "onset" && "is-split", swapSides && "is-swapped"].filter(Boolean).join(" ")} style={{ "--takes": `${takesShare * 100}%` } as CSSProperties}>
        <div className={showsScript(shown) ? "stage-page" : "stage-page is-behind"} aria-hidden={!showsScript(shown) || undefined}>
          <SheetContext.Provider value={null}>
            <ScriptPane />
          </SheetContext.Provider>
        </div>
        {shown === "onset" && <TakesSide />}
        {shown !== "script" && shown !== "onset" && <div className="stage-page">{shown === "table" ? <TableView /> : <SheetViewer key={shown} tab={shown} />}</div>}
      </div>
      <ProjectCheck />
    </div>
  );
}
