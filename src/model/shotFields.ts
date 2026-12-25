/*
 * The fields of a shot beyond the basic ones, and which fields a project has
 * turned off. Each field is listed once here: the table, forms, captions,
 * import, CSV and project file all read this list.
 */

type FieldInfo = {
  id: string;
  label: string;
  group: "camera" | "sound" | "departments";
  /** Set on a scene for all its shots, like FPS. Otherwise the shot's alone. */
  inherits: boolean;
  /** A list of tags, like Cast. Otherwise plain text. */
  list: boolean;
  /** Table width in rem. */
  width: number;
  /** Takes the full width in Properties. */
  wide?: boolean;
  /** Header names an imported column may use (lower case), besides the label. */
  names: string[];
};

export const EXTRA_FIELDS = [
  { id: "tStop", label: "T-stop", group: "camera", inherits: true, list: false, width: 4.5, names: ["tstop", "t stop", "stop", "f-stop", "f stop", "aperture", "iris"] },
  { id: "filter", label: "Filter / ND", group: "camera", inherits: true, list: false, width: 6, names: ["filter", "filters", "filter/nd", "filtration", "nd"] },
  { id: "iso", label: "ISO", group: "camera", inherits: true, list: false, width: 4, names: ["ei", "asa", "iso/ei"] },
  { id: "shutter", label: "Shutter", group: "camera", inherits: true, list: false, width: 5, names: ["shutter angle", "shutter speed"] },
  { id: "whiteBalance", label: "White balance", group: "camera", inherits: true, list: false, width: 7, names: ["wb", "color temp", "color temperature", "colour temperature", "kelvin"] },
  { id: "focus", label: "Focus notes", group: "camera", inherits: false, list: false, width: 8, wide: true, names: ["focus", "focus pull", "ac notes"] },
  { id: "lut", label: "LUT / look", group: "camera", inherits: true, list: false, width: 6, names: ["lut", "look", "lut/look"] },
  { id: "dialogue", label: "Dialogue", group: "sound", inherits: true, list: true, width: 8, wide: true, names: ["dialog", "dialogue type"] },
  { id: "wildSound", label: "Wild sound", group: "sound", inherits: true, list: true, width: 8, wide: true, names: ["wild track", "wild tracks", "wild lines", "room tone"] },
  { id: "music", label: "Music", group: "sound", inherits: true, list: true, width: 8, wide: true, names: ["playback", "music cue", "music cues", "song", "score"] },
  { id: "soundEffects", label: "Sound effects", group: "sound", inherits: true, list: true, width: 8, wide: true, names: ["sound fx", "sound effect", "foley", "post sound"] },
  { id: "soundNotes", label: "Sound notes", group: "sound", inherits: true, list: false, width: 8, wide: true, names: ["audio notes", "sound note", "sound comments"] },
  { id: "lighting", label: "Lighting", group: "departments", inherits: true, list: true, width: 9, wide: true, names: ["light", "lighting notes", "lighting style"] },
  { id: "lights", label: "Lights needed", group: "departments", inherits: true, list: true, width: 9, wide: true, names: ["lights", "light list", "fixtures", "lamps", "lighting equipment", "lighting gear", "electric"] },
  { id: "grip", label: "Grip gear", group: "departments", inherits: true, list: true, width: 9, wide: true, names: ["grip", "grips", "grip equipment", "grip needed"] },
  { id: "vfx", label: "VFX", group: "departments", inherits: false, list: true, width: 8, wide: true, names: ["vfx notes", "visual effects"] },
  { id: "props", label: "Props", group: "departments", inherits: true, list: true, width: 8, wide: true, names: ["prop", "set dressing"] },
  { id: "wardrobe", label: "Wardrobe", group: "departments", inherits: true, list: true, width: 8, wide: true, names: ["costume", "costumes"] },
  { id: "hairMakeup", label: "Hair & makeup", group: "departments", inherits: true, list: true, width: 8, wide: true, names: ["hair and makeup", "hair/makeup", "makeup", "make-up", "hmu"] },
  { id: "stunts", label: "Stunts", group: "departments", inherits: false, list: true, width: 8, wide: true, names: ["stunt", "stunt work"] },
  { id: "specialEffects", label: "Special effects", group: "departments", inherits: false, list: true, width: 8, wide: true, names: ["sfx", "spfx", "special fx", "practical effects"] },
] as const satisfies readonly FieldInfo[];

type Extra = (typeof EXTRA_FIELDS)[number];
export type ExtraField = Extra["id"];
/** Extra fields a shot takes from its scene, and those only the shot itself has; text and lists. */
export type SceneText = Extract<Extra, { inherits: true; list: false }>["id"];
export type SceneList = Extract<Extra, { inherits: true; list: true }>["id"];
export type ShotText = Extract<Extra, { inherits: false; list: false }>["id"];
export type ShotList = Extract<Extra, { inherits: false; list: true }>["id"];
export type SceneExtras = Partial<Record<SceneText, string> & Record<SceneList, string[]>>;
export type ShotExtras = Partial<Record<ShotText, string> & Record<ShotList, string[]>>;

export const SCENE_TEXTS: SceneText[] = EXTRA_FIELDS.flatMap((f) => (f.inherits && !f.list ? [f.id] : []));
export const SCENE_LISTS: SceneList[] = EXTRA_FIELDS.flatMap((f) => (f.inherits && f.list ? [f.id] : []));
export const SHOT_TEXTS: ShotText[] = EXTRA_FIELDS.flatMap((f) => (!f.inherits && !f.list ? [f.id] : []));
export const SHOT_LISTS: ShotList[] = EXTRA_FIELDS.flatMap((f) => (!f.inherits && f.list ? [f.id] : []));

/** Every field that can be turned off, by group, as Settings lists them. Shot itself always stays. */
export const FIELD_GROUPS: { label: string; hint: string; ids: string[] }[] = [
  { label: "Shot", hint: "What the shot is.", ids: ["status", "priority", "type", "angle", "subject", "additionalInfo", "cast", "tags", "notes"] },
  { label: "Place and time", hint: "A shot's own place, when it differs from the scene. The scene's heading always stays.", ids: ["indicator", "location", "time"] },
  {
    label: "Camera",
    hint: "How the shot is filmed.",
    ids: ["movement", "system", "camera", "lens", "fps", ...EXTRA_FIELDS.filter((f) => f.group === "camera").map((f) => f.id)],
  },
  { label: "Sound", hint: "Recording on the day, and sounds and music to add in post.", ids: ["audio", "sync", ...EXTRA_FIELDS.filter((f) => f.group === "sound").map((f) => f.id)] },
  { label: "Departments", hint: "Lights and grip gear, props, wardrobe, makeup, stunts and effects.", ids: EXTRA_FIELDS.filter((f) => f.group === "departments").map((f) => f.id) },
  { label: "Schedule", hint: "When the shot is filmed and how long it takes.", ids: ["setup", "estimatedMinutes", "date"] },
  { label: "On the script", hint: "Counted from the shot's lines.", ids: ["pages", "eighths", "lines"] },
];

const OPTIONAL = new Set(FIELD_GROUPS.flatMap((g) => g.ids));

/** Whether a field is in use in this project. Values of one that's off are kept. */
export const fieldOn = (project: { settings: { fieldsOff?: string[] } }, id: string): boolean => !project.settings.fieldsOff?.includes(id);

/** Known field names from a list read from a file, without repeats. */
export const cleanFieldsOff = (ids: unknown): string[] =>
  Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string" && OPTIONAL.has(id)))] : [];
