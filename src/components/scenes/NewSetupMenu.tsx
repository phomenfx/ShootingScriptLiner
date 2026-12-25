/* The + Setup button: a blank setup, or one that starts from the open one. */
import type { ReactNode } from "react";
import * as commands from "../../commands";
import { roomOf } from "../../model/rooms";
import { findSetup } from "../../model/setups";
import { openSetupId } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { Menu } from "../topbar/Menu";

export function NewSetupMenu({ className, children }: { className: string; children: ReactNode }) {
  const project = useProjectStore((s) => s.project);
  const planId = useSessionStore((s) => s.planId);
  const open = findSetup(project, openSetupId(project, planId))?.setup;
  // With nothing to start from there is only one kind.
  if (!open)
    return (
      <button type="button" className={className} title="Add a setup" onClick={commands.newSetupHere}>
        {children}
      </button>
    );
  const room = roomOf(project, open)?.name ?? "its set";
  return (
    <Menu
      align="end"
      triggerClassName={className}
      triggerLabel="Add a setup"
      trigger={children}
      entries={[
        { label: `Same room as ${open.name}`, hint: `Shares ${room}. Actors and lights are copied, cameras are not.`, onSelect: () => commands.newSetupFrom("same") },
        { label: `Duplicate ${open.name}`, hint: "Everything but its shots, cameras included.", onSelect: () => commands.copySetup(open.id) },
        { label: `Copy the room of ${open.name}`, hint: "Starts with a copy of the set. Changes stay in the new setup.", onSelect: () => commands.newSetupFrom("copy") },
        { kind: "separator" },
        { label: "New blank setup", onSelect: commands.newSetupHere },
      ]}
    />
  );
}
