/* Right-click rows for shots that every list shares. */
import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import { findShot, updateShot } from "../../model/edits";
import { choiceEntries } from "../../model/registry";
import { fieldOn } from "../../model/shotFields";
import type { Project } from "../../model/types";
import type { ContextMenuItem } from "../ContextMenu";
import { setupMenu } from "./setupMenu";

/** Rows that give shots a status and a priority. */
export function choiceMenus(project: Project, shotIds: string[]): ContextMenuItem[] {
  return (["status", "priority"] as const).flatMap((field) => {
    if (!fieldOn(project, field)) return [];
    const now = new Set(shotIds.map((id) => findShot(project, id)?.shot[field]));
    const set = (value: string) => commands.applyLinking((p) => shotIds.reduce((next, id) => updateShot(id, (shot) => ({ ...shot, [field]: value }))(next), p));
    return [
      {
        label: field === "status" ? "Status" : "Priority",
        sub: choiceEntries(field, project.settings.lists).map(({ key, label }) => ({ label, checked: now.size === 1 && now.has(key), onSelect: () => set(key) })),
      },
    ];
  });
}

/** What several picked shots have over their rows. */
export const pickedHeading = (shotIds: string[]): ContextMenuItem => ({ heading: `${shotIds.length} shots` });

/** For several picked shots: only what works on all of them. In a table, Ctrl+C and Delete are its cells'. */
export function pickedMenu(project: Project, shotIds: string[], cells?: ContextMenuItem[]): ContextMenuItem[] {
  const setups = fieldOn(project, "setup") ? setupMenu(project, shotIds) : [];
  return [
    pickedHeading(shotIds),
    ...(cells ?? [
      { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
      { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
    ]),
    { label: "Duplicate", shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
    "separator",
    ...choiceMenus(project, shotIds),
    ...(setups.length > 0 ? [{ label: "Setup", sub: setups }] : []),
    { label: "Hide on the script", shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
    "separator",
    { label: "Delete shots", shortcut: cells ? undefined : "Del", danger: true, onSelect: commands.deleteSelection },
  ];
}
