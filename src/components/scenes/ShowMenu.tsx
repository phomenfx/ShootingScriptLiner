/* The button that picks whether a list shows scenes, setups or shots, in any mix. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { levelsText, LEVELS, usedLevels, type Level } from "../../model/levels";
import { fieldOn } from "../../model/shotFields";
import { usePrefsStore, type LevelList } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { onSchedule, useSessionStore } from "../../stores/sessionStore";

/** The levels a list shows. */
export function useLevels(list: LevelList, hasSetups = true): Level[] {
  const levels = usePrefsStore((s) => s.levels[list]);
  return useMemo(() => usedLevels(levels, hasSetups), [levels, hasSetups]);
}

/** Setups turned off in Settings aren't in the Outliner, except beside the schedule, which goes by them. */
export function useOutlinerSetups(): boolean {
  const on = useProjectStore((s) => fieldOn(s.project, "setup"));
  return useSessionStore(onSchedule) || on;
}

/** The choice for the Outliner, in its title bar. */
export function OutlinerShow() {
  return <ShowMenu list="outliner" hasSetups={useOutlinerSetups()} />;
}

export function ShowMenu({ list, hasSetups = true }: { list: LevelList; hasSetups?: boolean }) {
  const shown = useLevels(list, hasSetups);
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger className="tool-btn show-menu" title="Show scenes, setups or shots" aria-label={`Show scenes, setups or shots: ${levelsText(shown, hasSetups)}`}>
        <span className="show-word">Show:</span>
        <span className="show-now">{levelsText(shown, hasSetups)}</span>
        <ChevronDown size={12} strokeWidth={1.75} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" align="end" sideOffset={4}>
          {LEVELS.filter(({ id }) => hasSetups || id !== "setups").map(({ id, label }) => {
            const on = shown.includes(id);
            return (
              <Dropdown.CheckboxItem
                key={id}
                className="menu-item"
                checked={on}
                // Something is always shown.
                disabled={on && shown.length === 1}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(next) => usePrefsStore.getState().setLevels(list, next ? [...shown, id] : shown.filter((level) => level !== id))}
              >
                <span className="menu-mark">{on ? "✓" : ""}</span>
                <span className="menu-text">{label}</span>
              </Dropdown.CheckboxItem>
            );
          })}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
