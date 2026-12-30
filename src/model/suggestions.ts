/*
 * Suggestion lists for shot fields (shot type, angle, cast, movement…). Each
 * project keeps its own lists; a project without one uses my defaults (saved
 * in this browser), else the built-in starting list. Cast, props and wardrobe
 * belong to one project only and never become defaults. Cast is whoever is in
 * the project now, so a name that is gone is no longer offered.
 */
import type { Project, ProjectSettings } from "./types";

export const SUGGESTION_FIELDS = [
  { id: "type", label: "Shot type", single: true },
  { id: "angle", label: "Angle", single: true },
  { id: "cast", label: "Cast", single: false },
  { id: "movement", label: "Movement", single: false },
  { id: "system", label: "System", single: false },
  { id: "lenses", label: "Lenses", single: false },
  { id: "audio", label: "Audio", single: false },
  { id: "fps", label: "FPS", single: true },
  { id: "tStop", label: "T-stop", single: true },
  { id: "filter", label: "Filter / ND", single: true },
  { id: "iso", label: "ISO", single: true },
  { id: "shutter", label: "Shutter", single: true },
  { id: "whiteBalance", label: "White balance", single: true },
  { id: "lut", label: "LUT / look", single: true },
  { id: "lighting", label: "Lighting", single: false },
  { id: "lights", label: "Lights needed", single: false },
  { id: "grip", label: "Grip gear", single: false },
  { id: "vfx", label: "VFX", single: false },
  { id: "props", label: "Props", single: false },
  { id: "wardrobe", label: "Wardrobe", single: false },
  { id: "hairMakeup", label: "Hair & makeup", single: false },
  { id: "stunts", label: "Stunts", single: false },
  { id: "specialEffects", label: "Special effects", single: false },
  { id: "dialogue", label: "Dialogue", single: false },
  { id: "wildSound", label: "Wild sound", single: false },
  { id: "music", label: "Music", single: false },
  { id: "soundEffects", label: "Sound effects", single: false },
  { id: "issues", label: "Take issues", single: false },
] as const;

export type SuggestionField = (typeof SUGGESTION_FIELDS)[number]["id"];
export type SuggestionLists = Partial<Record<SuggestionField, string[]>>;

/** Lists that stay with their project: never saved as my defaults. */
export const PROJECT_ONLY: SuggestionField[] = ["cast", "props", "wardrobe"];

export const BUILT_IN_SUGGESTIONS: Record<SuggestionField, string[]> = {
  // Wide to tight, then by how many people, then special shots.
  type: ["Establishing", "ES", "LS", "FS", "WS", "MWS", "MLS", "Cowboy", "CB", "MS", "MCU", "CU", "ECU", "Single", "1S", "Two Shot", "2 Shot", "2S", "3 Shot", "3S", "OTS", "POV", "Insert"],
  // By camera height, top to bottom, then tilted and point-of-view angles.
  angle: [
    "Aerial", "Birds Eye", "Overhead", "OH", "High", "HA", "Eye level", "EL", "Shoulder level", "SL", "Hip level", "HL",
    "Knee level", "KL", "Low", "LA", "Ground level", "GL", "Ground", "Dutch", "Canted", "Over the shoulder", "OTS", "POV",
  ],
  cast: [],
  // Still, then turning in place, then moving the camera, then rising and falling.
  movement: ["Static", "Fixed", "Pan", "Whip", "Tilt", "Zoom", "Push In", "Pull Out", "Dolly In", "Dolly Out", "Dolly Zoom", "Truck", "Crab", "Arc", "Tracking", "Car", "Crane Up", "Crane Down"],
  // On the ground and handheld, then on wheels or arms, then vehicles and air.
  system: ["Sticks", "Handheld", "EasyRig", "Steadicam", "Gimbal", "Slider", "Dolly", "Jib", "Crane", "Car Mount", "Drone"],
  lenses: ["14mm", "18mm", "25mm", "35mm", "50mm", "75mm", "85mm", "100mm", "135mm"],
  audio: ["Boom", "Lav", "Handheld", "Recorder"],
  fps: ["23.976", "24", "25", "29.97", "30", "59.94", "60", "120"],
  tStop: ["T1.4", "T2", "T2.8", "T4", "T5.6", "T8", "T11", "T16"],
  filter: ["ND 0.3", "ND 0.6", "ND 0.9", "ND 1.2", "ND 1.8", "Polarizer", "Diffusion", "Grad ND"],
  iso: ["100", "200", "400", "800", "1600", "3200"],
  shutter: ["180°", "172.8°", "90°", "45°", "1/48", "1/50", "1/60", "1/100"],
  whiteBalance: ["3200K", "4300K", "5600K", "6500K"],
  lut: [],
  // Where the light comes from, then its quality.
  lighting: ["Key", "Fill", "Backlight", "Practical", "Natural", "Window", "Moonlight", "Firelight", "Soft", "Hard", "High key", "Low key", "Silhouette", "Negative fill"],
  lights: [],
  grip: [],
  dialogue: ["On camera", "Off screen", "Voiceover", "ADR", "No dialogue"],
  wildSound: ["Room tone", "Wild lines", "Wild effects"],
  music: ["Playback on set", "Live", "Score", "Source music"],
  soundEffects: [],
  issues: [],
  vfx: ["Green screen", "Screen replacement", "Clean-up", "Wire removal", "Set extension", "Composite", "Clean plate"],
  props: [],
  wardrobe: [],
  hairMakeup: [],
  stunts: ["Fight", "Fall", "Stunt double", "Driving", "Wire work", "Weapon"],
  specialEffects: ["Haze", "Smoke", "Fog", "Rain", "Snow", "Wind", "Fire", "Sparks", "Breakaway", "Blood", "Squib"],
};

/** Where names added in Settings are kept. Older projects have every name ever typed under "cast", which is no longer read. */
export const CAST_ADDED = "castAdded";

const withoutRepeats = (names: string[]) => names.filter((name, i) => names.findIndex((other) => other.trim().toLowerCase() === name.trim().toLowerCase()) === i);

/** Everyone in the project: in its shots, on its lines and notes, and needed on a day. */
export const castInUse = (project: Project): string[] =>
  withoutRepeats([
    ...usedTags(project, "cast"),
    ...project.scenes.flatMap((scene) => scene.shots.flatMap((shot) => shot.onSet?.cast ?? [])),
    ...project.marks.flatMap((mark) => (mark.kind === "line" || mark.kind === "text" ? (mark.own?.cast ?? []) : [])),
    ...(project.days ?? []).flatMap((day) => (day.cast ?? []).map(({ name }) => name)),
  ]);

/** The list a field offers in this project. */
export function suggestionsFor(project: Project, field: SuggestionField, myDefaults: SuggestionLists): string[] {
  const own = project.settings.suggestions?.[field];
  if (field === "cast") return withoutRepeats([...castInUse(project), ...(project.settings.suggestions?.[CAST_ADDED] ?? [])]);
  if (own) return own;
  if (PROJECT_ONLY.includes(field)) return BUILT_IN_SUGGESTIONS[field];
  return myDefaults[field] ?? BUILT_IN_SUGGESTIONS[field];
}

/** Settings with values typed in that the list doesn't have yet added to it. */
export function rememberSuggestions(
  settings: ProjectSettings,
  field: SuggestionField,
  current: string[],
  values: string[]
): ProjectSettings {
  const known = new Set(current.map((v) => v.toLowerCase()));
  const added: string[] = [];
  for (const raw of values) {
    const v = raw.trim();
    if (!v || known.has(v.toLowerCase())) continue;
    known.add(v.toLowerCase());
    added.push(v);
  }
  if (added.length === 0) return settings;
  return { ...settings, suggestions: { ...settings.suggestions, [field]: [...current, ...added] } };
}

/** Whether values typed in a field join its list: every tag field but cast, and LUT, whose list starts empty. */
export const remembersTyped = (field: SuggestionField) => field !== "cast" && (field === "lut" || !SUGGESTION_FIELDS.find((f) => f.id === field)!.single);

/** The remembering fields kept directly on a shot or its scene (lenses belong to cameras). */
const TAG_FIELDS = SUGGESTION_FIELDS.map((f) => f.id).filter((id) => id !== "lenses" && remembersTyped(id));

/** The tags in one field across every scene and shot, or every take. */
function usedTags(project: Project, field: SuggestionField): string[] {
  if (field === "issues") return (project.takes ?? []).flatMap((take) => take.issues ?? []);
  return project.scenes.flatMap((scene) => {
    const defaults: Partial<Record<string, unknown>> = scene.defaults;
    const setups = (scene.setups ?? []).map((setup) => (setup.defaults as Partial<Record<string, unknown>>)[field]);
    const values = [defaults[field], ...setups, ...scene.shots.flatMap((shot) => [(shot as Partial<Record<string, unknown>>)[field], (shot.own as Partial<Record<string, unknown>> | undefined)?.[field]])];
    return values.flatMap((v) => (Array.isArray(v) ? (v as string[]) : typeof v === "string" ? [v] : []));
  });
}

/**
 * An edit that also adds the tags it brings in to the project's lists. For the
 * table, pasting and importing; the tag fields in Properties add their own.
 */
export const rememberingTags =
  (edit: (project: Project) => Project, myDefaults: SuggestionLists) =>
  (before: Project): Project => {
    const after = edit(before);
    if (after === before) return after;
    let settings = after.settings;
    for (const field of TAG_FIELDS) {
      const had = new Set(usedTags(before, field));
      const added = usedTags(after, field).filter((v) => !had.has(v));
      if (added.length > 0) settings = rememberSuggestions(settings, field, suggestionsFor(after, field, myDefaults), added);
    }
    return settings === after.settings ? after : { ...after, settings };
  };

/** My defaults from a project's lists, leaving out project-only ones. */
export function defaultsFromProject(project: Project, myDefaults: SuggestionLists): SuggestionLists {
  const out: SuggestionLists = {};
  for (const { id } of SUGGESTION_FIELDS) {
    if (PROJECT_ONLY.includes(id)) continue;
    out[id] = suggestionsFor(project, id, myDefaults);
  }
  return out;
}

/** A project's lists after going back to my defaults: only the project-only ones stay. */
export function projectOnlyLists(settings: ProjectSettings): ProjectSettings["suggestions"] {
  const kept = Object.entries(settings.suggestions ?? {}).filter(([id]) => id === CAST_ADDED || PROJECT_ONLY.includes(id as SuggestionField));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}
