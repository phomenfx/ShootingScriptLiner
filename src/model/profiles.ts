/**
 * Settings profiles: a named set of project settings to use again. A profile
 * has the look of captions, lines and notes, the columns, the tags and the
 * suggestion lists. It never holds anything of the film itself: its name,
 * cast, props, wardrobe and own columns stay with the project.
 */
import { completeCaptionFields, defaultSettings } from "./defaults";
import { isCustomId } from "./customFields";
import type { Edit } from "./edits";
import { setShotIdStyle } from "./numbering";
import { CAPTION_FIELDS } from "./registry";
import { FIELD_GROUPS } from "./shotFields";
import { defaultsFromProject, projectOnlyLists, type SuggestionLists } from "./suggestions";
import type { CaptionField, Project, ProjectSettings } from "./types";

export type ProfileSettings = Pick<ProjectSettings, "general" | "captions" | "markDefaults" | "drawing" | "lists" | "suggestions" | "fieldsOff" | "days">;
export type Profile = { name: string; settings: ProfileSettings };

const BASICS = ["status", "priority", "type", "angle", "subject", "additionalInfo", "cast", "movement", "lens", "notes", "setup", "estimatedMinutes", "date", "pages"];

/** The profiles the app comes with, and the columns they turn on. They change nothing else. */
export const BUILT_IN_PROFILES: { name: string; columns: string[] }[] = [
  { name: "Basics", columns: BASICS },
  { name: "Director", columns: [...BASICS, "dialogue", "music", "props", "wardrobe"] },
  { name: "Camera", columns: [...BASICS, "camera", "system", "fps", "tStop", "filter", "iso", "shutter", "whiteBalance", "focus", "lut", "lighting", "lights", "grip"] },
  { name: "Sound", columns: [...BASICS, "audio", "sync", "dialogue", "wildSound", "music", "soundEffects", "soundNotes"] },
  { name: "Script supervisor", columns: [...BASICS, "camera", "fps", "tStop", "filter", "sync", "dialogue", "props", "wardrobe", "hairMakeup", "eighths", "lines"] },
];
/** What new projects start with until another is chosen. */
export const FIRST_PROFILE = BUILT_IN_PROFILES[0]!.name;

const ALL_COLUMNS = FIELD_GROUPS.flatMap((group) => group.ids);

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const isBuiltIn = (name: string): boolean => BUILT_IN_PROFILES.some((one) => sameName(one.name, name));
export const profileNamed = (own: Profile[], name: string | undefined): Profile | undefined => (name ? own.find((one) => sameName(one.name, name)) : undefined);

/** Why a profile can't have a name, or null. */
export function nameProblem(own: Profile[], name: string): string | null {
  if (isBuiltIn(name)) return "That is the name of a built-in profile.";
  return profileNamed(own, name) ? "You have a profile with this name." : null;
}

/** The caption fields in use, then every other one, not printing. */
export const withUnused = (used: CaptionField[]): CaptionField[] =>
  completeCaptionFields([...used, ...CAPTION_FIELDS.filter(({ id }) => !used.some((field) => field.id === id)).map(({ id }) => ({ id, print: false }))]);

/** The part of a project's settings a profile keeps. Caption fields that don't print go back to their usual order and dividers. */
export function profileSettings(settings: ProjectSettings, suggestions: SuggestionLists | undefined): ProfileSettings {
  const { general, captions, markDefaults, drawing, lists, fieldsOff, days } = settings;
  return structuredClone({
    general,
    captions: { ...captions, fields: withUnused(captions.fields.filter((field) => field.print)) },
    markDefaults,
    drawing,
    lists,
    fieldsOff: ALL_COLUMNS.filter((id) => fieldsOff?.includes(id)),
    ...(suggestions && Object.keys(suggestions).length > 0 ? { suggestions } : {}),
    ...(days ? { days } : {}),
  });
}

/** A profile from a project, with every suggestion list as it is offered there. */
export const profileFrom = (project: Project, name: string, myDefaults: SuggestionLists): Profile => ({
  name: name.trim(),
  settings: profileSettings(project.settings, defaultsFromProject(project, myDefaults)),
});

/** The tags a project's shots, lines and notes have. */
function tagsInUse(project: Project): Set<string> {
  const onMarks = project.marks.flatMap((mark) => (mark.kind === "line" || mark.kind === "text" ? (mark.own?.tags ?? []) : []));
  return new Set([...project.scenes.flatMap((scene) => scene.shots.flatMap((shot) => shot.tags ?? [])), ...onMarks]);
}

/** Uses a profile in a project. What belongs to the film stays: its name, cast, props, wardrobe, own columns, and tags its shots have. */
export const applyProfile =
  ({ name, settings: from }: { name?: string; settings: ProfileSettings }): Edit =>
  (project) => {
    // The numbers typed on shots change with the style.
    const styled = setShotIdStyle(project, from.general.shotIdStyle);
    const { profile: _name, days: _days, suggestions: _lists, ...mine } = styled.settings;
    const used = tagsInUse(project);
    const tags = from.lists.tags ?? [];
    const suggestions = { ...from.suggestions, ...projectOnlyLists(styled.settings) };
    const own = (mine.fieldsOff ?? []).filter(isCustomId);
    const { fieldsOff, lists, suggestions: _s, ...look } = structuredClone(from);
    const settings: ProjectSettings = {
      ...mine,
      ...look,
      lists: { ...mine.lists, ...lists, tags: [...tags, ...(mine.lists.tags ?? []).filter((tag) => used.has(tag.key) && !tags.some((one) => one.key === tag.key))] },
      fieldsOff: [...(fieldsOff ?? []), ...own],
      ...(Object.keys(suggestions).length > 0 ? { suggestions } : {}),
      ...(name ? { profile: name } : {}),
    };
    return { ...styled, settings };
  };

/** Turns on a built-in profile's columns and the rest off. */
const showOnly =
  ({ name, columns }: { name: string; columns: string[] }): Edit =>
  (project) => {
    const own = (project.settings.fieldsOff ?? []).filter(isCustomId);
    return { ...project, settings: { ...project.settings, profile: name, fieldsOff: [...ALL_COLUMNS.filter((id) => !columns.includes(id)), ...own] } };
  };

/** The edit that uses a profile by name: your own, or a built-in one. */
export function namedProfileEdit(own: Profile[], name: string): Edit | undefined {
  const mine = profileNamed(own, name);
  if (mine) return applyProfile(mine);
  const builtIn = BUILT_IN_PROFILES.find((one) => sameName(one.name, name));
  return builtIn && showOnly(builtIn);
}

/** Two settings alike, whatever order their parts are in. */
function alike(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) => alike(x[key], y[key]));
}

/** Whether a project's settings are no longer those of the profile it says it uses. */
export function profileChanged(project: Project, own: Profile[]): boolean {
  const { profile } = project.settings;
  const edit = profile && namedProfileEdit(own, profile);
  if (!edit) return false;
  const kept = (p: Project) => {
    // The lists grow by themselves as values are typed, so they don't count.
    return profileSettings(p.settings, undefined);
  };
  return !alike(kept(project), kept(edit(project)));
}

/** A profile made of the default columns and lists this browser had before there were profiles. */
export const olderDefaults = (fieldsOff: string[], suggestions: SuggestionLists): Profile => ({
  name: "My defaults",
  settings: profileSettings({ ...defaultSettings(), fieldsOff }, suggestions),
});

const NO_LISTS: SuggestionLists = {};
/** The suggestion lists of the profile new projects start with, for projects without their own. */
export const listsForNew = (prefs: { profiles: Profile[]; newProfile: string }): SuggestionLists => profileNamed(prefs.profiles, prefs.newProfile)?.settings.suggestions ?? NO_LISTS;
