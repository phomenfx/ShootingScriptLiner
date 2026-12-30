/** Reads settings profiles saved in this browser or a settings file, with the checks a project file gets. */
import { isBuiltIn, profileNamed, profileSettings, type Profile, type ProfileSettings } from "../model/profiles";
import { isRecord, nonEmpty } from "./readValues";
import { readSettings } from "./readSettings";

export function readProfileSettings(raw: unknown): ProfileSettings {
  const settings = readSettings(isRecord(raw) ? { lists: {}, ...raw } : { lists: {} });
  return profileSettings(settings, settings.suggestions);
}

/** Known profiles from a list, without repeated or built-in names. */
export function cleanProfiles(raw: unknown): Profile[] {
  const profiles: Profile[] = [];
  for (const one of Array.isArray(raw) ? raw : []) {
    const name = isRecord(one) ? nonEmpty(one.name)?.trim() : undefined;
    if (name && !isBuiltIn(name) && !profileNamed(profiles, name)) profiles.push({ name, settings: readProfileSettings((one as { settings?: unknown }).settings) });
  }
  return profiles;
}
