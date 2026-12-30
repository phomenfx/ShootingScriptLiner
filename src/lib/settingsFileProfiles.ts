/** Settings profiles in the settings file: each of their settings on its own line, like the rest. */
import { cleanFieldsOff, FIELD_GROUPS } from "../model/shotFields";
import { CAPTION_DIVIDERS, isCaptionDivider } from "../model/captions";
import { DEFAULT_COLOR } from "../model/colors";
import { BUILT_IN_PROFILES, isBuiltIn, olderDefaults, profileNamed, withUnused, type Profile, type ProfileSettings } from "../model/profiles";
import { BUILT_IN_SUGGESTIONS, PROJECT_ONLY, SUGGESTION_FIELDS, type SuggestionLists } from "../model/suggestions";
import type { CaptionField } from "../model/types";
import { readProfileSettings } from "../io/readProfiles";
import { stringList } from "../io/readValues";
import type { FileSettings } from "./settingsFile";

export const STATUSES = ["planned", "shot", "pickup", "cut"];
export const PRIORITIES = ["normal", "must", "nice", "low"];

export const quote = (v: string) => JSON.stringify(v);

/** One value on one line: lists stay on a single line too. */
export const inline = (v: unknown) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : JSON.stringify(v));

/** One setting of a profile per line: "profile.1.captions.dateFormat". */
type Flat = Record<string, unknown>;

/** What a profile's setting can be, by its path. A path ending in "." covers everything under it. */
const PROFILE_NOTES: [path: string, note: string][] = [
  ["general.shotIdStyle", 'Shot numbers: "letter" (1A, 1B) or "decimal" (1.1, 1.2)'],
  ["general.newShotColor", `Color for new scenes. "${DEFAULT_COLOR}" gives each scene the next color in the color bar`],
  ["general.newShotPriority", `Priority of new shots: ${PRIORITIES.map(quote).join(", ")}`],
  ["general.newShotStatus", `Status of new shots: ${STATUSES.map(quote).join(", ")}`],
  ["general.clock", '"24" shows times as 14:30. Leave this line out for 2:30 PM'],
  ["days.call", "When new days start, as 07:30"],
  ["days.lunchAt", "When lunch goes on a day, as 12:30"],
  ["days.lunchMinutes", "How long lunch is, in minutes"],
  ["days.ratings.", "Your word for this take rating"],
  ["fieldsOff", `Columns turned off: any of ${FIELD_GROUPS.flatMap((g) => g.ids).map(quote).join(", ")}`],
  ["captions.fields", `What captions print, in order, each with its divider, as "type: hyphen". Dividers: ${CAPTION_DIVIDERS.map((d) => d.id).join(", ")}. After custom comes its text, where … stands for the field: "movement: custom: (…)"`],
  ["captions.defaultDivider", `Divider for the other fields: ${CAPTION_DIVIDERS.filter((d) => d.id !== "custom").map((d) => quote(d.id)).join(", ")}`],
  ["captions.dateFormat", 'How dates are written, in codes like "dddd, mmmm d"'],
  ["captions.offsetAcrossPt", "How far a caption starts to the right of its line, in points"],
  ["captions.offsetAbovePt", "How far a caption sits above its line, in points"],
  ["captions.contGapPt", "Space before (cont.), in points"],
  ["drawing.angleSnapDegrees", "Snap angle step, in degrees, 0 to 90 (0 turns Snap off)"],
  ["drawing.firstPageAlone", "Page 1 by itself in a book spread: true or false"],
  ["drawing.newLineCopiesPrevious", "New lines copy the line drawn before: true or false"],
  ["lists.tags", "Shot tags: a key the app uses, and the word shown for it"],
  ["suggestions.", "The choices offered in this field"],
  ["markDefaults.line.", "How new lines and their captions look"],
  ["markDefaults.shape.", "How new shapes look"],
  ["markDefaults.text.", "How new notes look"],
  ["markDefaults.plan.", "How new floor plan items look"],
];

const noteFor = (path: string) => PROFILE_NOTES.find(([start]) => (start.endsWith(".") ? path.startsWith(start) : path === start))?.[1];

/** A caption field as one line of text, and back. */
const fieldText = ({ id, divider, dividerText }: CaptionField) => [id, divider, ...(divider === "custom" ? [dividerText ?? ""] : [])].join(": ");
function fieldFromText(line: unknown): CaptionField | null {
  const [, id, divider, dividerText] = /^\s*(\w+)(?::\s*(\w+)(?:: ?([^]*))?)?$/.exec(String(line)) ?? [];
  if (!id) return null;
  return { id, print: true, ...(isCaptionDivider(divider) ? { divider } : {}), ...(divider === "custom" ? { dividerText: dividerText ?? "" } : {}) };
}

function flatten(value: unknown, path = "", out: Flat = {}): Flat {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, inner] of Object.entries(value)) flatten(inner, path ? `${path}.${key}` : key, out);
  } else if (value !== undefined) out[path] = value;
  return out;
}

function flatProfile(settings: ProfileSettings): Flat {
  const flat = flatten(settings);
  // Kept for old projects: the dividers say it all.
  delete flat["general.additionalInfoStyle"];
  flat["captions.fields"] = settings.captions.fields.filter((field) => field.print).map(fieldText);
  return flat;
}

/** The lines of the file for profiles. */
export function writeProfiles({ profiles, newProfile }: FileSettings): string[] {
  const names = [...BUILT_IN_PROFILES, ...profiles].map(({ name }) => quote(name)).join(", ");
  const lines = ["", "// ---------- Profiles ----------", "", `// The profile new projects start with: ${names}`, `"profiles.newProjects": ${quote(newProfile)},`];
  profiles.forEach(({ name, settings }, i) => {
    const at = `profile.${i + 1}`;
    lines.push("", `// ---------- Profile: ${name.replace(/\s+/g, " ")} ----------`, "", `"${at}.name": ${quote(name)},`);
    let last: string | undefined;
    for (const [path, value] of Object.entries(flatProfile(settings))) {
      const note = noteFor(path);
      if (note && note !== last) lines.push(`// ${note}`);
      last = note;
      lines.push(`${quote(`${at}.${path}`)}: ${inline(value)},`);
    }
  });
  return lines;
}

/** Files from before there were profiles have the columns and lists new projects started with. */
const isOldDefault = (key: string) => key === "columns.turnedOff" || key.startsWith("suggestions.");
export const isProfileKey = (key: string) => /^profile\.\d+\./.test(key) || key === "profiles.newProjects" || isOldDefault(key);

/** Adds a file's profiles to the settings, in place of those with the same names. Returns how many settings were read. */
export function readProfiles(values: Record<string, unknown>, s: FileSettings, skipped: string[]): number {
  let applied = 0;
  const add = (profile: Profile) => {
    const at = s.profiles.indexOf(profileNamed(s.profiles, profile.name)!);
    s.profiles = at < 0 ? [...s.profiles, profile] : s.profiles.map((one, i) => (i === at ? profile : one));
  };
  const found = new Map<string, Record<string, unknown>>();
  for (const [key, value] of Object.entries(values)) {
    const [, at, path] = /^profile\.(\d+)\.(.+)$/.exec(key) ?? [];
    if (at) found.set(at, { ...found.get(at), [path!]: value });
  }
  for (const [at, { name, ...flat }] of found) {
    if (typeof name !== "string" || !name.trim() || isBuiltIn(name)) {
      skipped.push(`profile.${at}.name: ${JSON.stringify(name)} isn't a name for one of your own profiles, so it was left out`);
      continue;
    }
    const raw: Record<string, unknown> = {};
    for (const [path, value] of Object.entries(flat)) {
      const parts = path.split(".");
      if (parts.some((part) => part === "__proto__" || part === "constructor" || part === "prototype")) continue;
      let o = raw;
      for (const part of parts.slice(0, -1)) o = (isPlain(o[part]) ? o[part] : (o[part] = {})) as Record<string, unknown>;
      o[parts.at(-1)!] = path === "captions.fields" ? withUnused((Array.isArray(value) ? value : []).flatMap((line) => fieldFromText(line) ?? [])) : value;
    }
    const settings = readProfileSettings(raw);
    const kept = flatProfile(settings);
    for (const [path, value] of Object.entries(flat)) {
      if (JSON.stringify(kept[path]) === JSON.stringify(value)) applied++;
      else skipped.push(`profile.${at}.${path}: ${JSON.stringify(value)} isn't an allowed value${noteFor(path) ? ` (${noteFor(path)})` : ""}`);
    }
    add({ name: name.trim(), settings });
  }

  const old = Object.entries(values).filter(([key]) => isOldDefault(key));
  if (old.length > 0) {
    applied += old.length;
    const off = cleanFieldsOff(values["columns.turnedOff"]);
    const lists: SuggestionLists = {};
    for (const { id } of SUGGESTION_FIELDS) {
      const list = stringList(values[`suggestions.${id}`]);
      if (list && !PROJECT_ONLY.includes(id) && list.join("\u0000") !== BUILT_IN_SUGGESTIONS[id].join("\u0000")) lists[id] = list;
    }
    if (off.length > 0 || Object.keys(lists).length > 0) {
      const mine = olderDefaults(off, lists);
      add(mine);
      s.newProfile = mine.name;
    }
  }
  const wanted = values["profiles.newProjects"];
  if (typeof wanted === "string" && (isBuiltIn(wanted) || profileNamed(s.profiles, wanted))) {
    s.newProfile = wanted;
    applied++;
  } else if (wanted !== undefined) skipped.push(`profiles.newProjects: ${JSON.stringify(wanted)} isn't a profile that is there`);
  return applied;
}

const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
