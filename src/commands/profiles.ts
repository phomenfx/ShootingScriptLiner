/** Settings profiles: using one in this project, and keeping this project's settings as one. */
import { readProjectFile } from "../io/projectFiles";
import { readProjectJson } from "../io/readProject";
import type { Edit } from "../model/edits";
import { applyProfile, listsForNew, namedProfileEdit, profileFrom } from "../model/profiles";
import { usePrefsStore } from "../stores/prefsStore";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { confirm, project } from "./shared";

/** One undo step. */
function applyStep(edit: Edit): void {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

export function switchProfile(name: string): void {
  const edit = namedProfileEdit(usePrefsStore.getState().profiles, name);
  if (edit) applyStep(edit);
}

/** Keeps this project's settings as a profile, new or in place of the one with that name. */
export function keepProfile(name: string): void {
  const prefs = usePrefsStore.getState();
  const profile = profileFrom(project(), name, listsForNew(prefs));
  prefs.saveProfile(profile);
  applyStep((p) => ({ ...p, settings: { ...p.settings, profile: profile.name } }));
}

export async function removeProfile(name: string): Promise<void> {
  if (await confirm(`Delete the profile "${name}"? Projects that use it keep their settings.`, "Delete", true)) usePrefsStore.getState().deleteProfile(name);
}

/** Uses the settings of another project's file here. Throws when it can't be read. */
export async function copySettingsFrom(file: File): Promise<void> {
  const { project: other } = readProjectJson((await readProjectFile(file)).json);
  applyStep(applyProfile(profileFrom({ ...other }, "", listsForNew(usePrefsStore.getState()))));
}
