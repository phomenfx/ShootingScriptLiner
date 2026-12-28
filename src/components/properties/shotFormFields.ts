/* The fields the forms of shots, setups, scenes and the On set tab draw the same way: what they hold and how they look. */
import { EXTRA_FIELDS, FIELD_GROUPS } from "../../model/shotFields";
import { SUGGESTION_FIELDS, type SuggestionField } from "../../model/suggestions";

export const INDICATORS = ["INT.", "EXT.", "INT./EXT."];
export const TIMES = ["DAY", "NIGHT", "DAWN", "DUSK", "MORNING", "EVENING", "LATER", "CONTINUOUS"];

const FORM_FIELDS = [
  { id: "type", label: "Shot type", inherits: false, list: false, placeholder: "WS, MS, CU…" },
  { id: "angle", label: "Angle", inherits: false, list: false },
  { id: "subject", label: "Subject", inherits: false, list: false, wide: true },
  { id: "cast", label: "Cast", inherits: false, list: true, wide: true },
  { id: "additionalInfo", label: "Additional info", inherits: false, list: false, wide: true },
  { id: "notes", label: "Notes", inherits: false, list: false, wide: true, multiline: true },
  { id: "indicator", label: "INT/EXT", inherits: true, list: false },
  { id: "location", label: "Location", inherits: true, list: false },
  { id: "time", label: "Time of day", inherits: true, list: false },
  { id: "movement", label: "Movement", inherits: true, list: true, wide: true },
  { id: "system", label: "System", inherits: true, list: true, wide: true },
  { id: "fps", label: "FPS", inherits: true, list: false },
  { id: "audio", label: "Audio", inherits: true, list: true, wide: true },
  { id: "sync", label: "Sync", inherits: true, list: false },
  { id: "date", label: "Day", inherits: false, list: false, type: "date" },
  ...EXTRA_FIELDS,
] as const;

type AnyField = (typeof FORM_FIELDS)[number];
/** Fields only the shot has. On a mark's Shot tab each can be that mark's own. */
export type MarkField = Extract<AnyField, { inherits: false }>["id"] | "tags" | "setup";
export type FormField = { id: AnyField["id"]; label: string; inherits: boolean; list: boolean; wide?: boolean; placeholder?: string; multiline?: boolean; type?: "date" };
export type FieldValue = string | string[];

export const formField = (id: string): FormField | undefined => FORM_FIELDS.find((f) => f.id === id);
export const groupIds = (label: string) => FIELD_GROUPS.find((g) => g.label === label)!.ids;
export const hasSuggestions = (id: string): id is SuggestionField => SUGGESTION_FIELDS.some((f) => f.id === id);
