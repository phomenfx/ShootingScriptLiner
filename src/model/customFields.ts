/*
 * Columns a project adds itself. Values are kept as text on the shot, whatever
 * the kind, so nothing typed or imported is lost when it doesn't fit the kind.
 */
import * as edits from "./edits";
import { EXTRA_FIELDS } from "./shotFields";
import type { CustomField, CustomFieldKind, Project, Shot } from "./types";

export const CUSTOM_KINDS: { id: CustomFieldKind; label: string }[] = [
  { id: "text", label: "Text" },
  { id: "number", label: "Number" },
  { id: "checkbox", label: "Checkbox" },
  { id: "choice", label: "List of choices" },
];

const PREFIX = "custom:";
export const isCustomId = (id: string): id is `custom:${string}` => id.startsWith(PREFIX);

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Names the app's own columns have, in the table or the CSV. */
const RESERVED = new Set(
  [
    "Scene", "Shot", "Revision", "Status", "Priority", "Type", "Size", "Shot type", "Angle", "Subject", "Cast", "Additional info", "Tags",
    "Setup", "Est. time", "Est. minutes", "Movement", "System", "Camera", "Lens", "Audio", "FPS", "Sync", "Day", "Date", "Scheduled date", "Notes",
    "Indicator", "INT/EXT", "Location", "Time", "Time of day", "Pages", "Eighths", "Lines", "Color", ...EXTRA_FIELDS.map((f) => f.label),
  ].map(norm)
);

export const customFields = (project: Project): CustomField[] => project.settings.customFields ?? [];

/** Whether another column already has this name. */
export const nameTaken = (fields: CustomField[], label: string, except?: string): boolean =>
  RESERVED.has(norm(label)) || fields.some((f) => f.id !== except && norm(f.label) === norm(label));

/** The project's own column with this name. */
export const fieldNamed = (fields: CustomField[], label: string) => fields.find((f) => norm(f.label) === norm(label));

/** A new column. A name another column has gets a number after it. */
export function makeCustomField(fields: CustomField[], label: string, kind: CustomFieldKind = "text", choices: string[] = []): CustomField {
  const base = label.trim().replace(/\s+/g, " ") || "Column";
  let name = base;
  for (let n = 2; nameTaken(fields, name); n += 1) name = `${base} ${n}`;
  const slug = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "column";
  let id = PREFIX + slug;
  for (let n = 2; fields.some((f) => f.id === id); n += 1) id = `${PREFIX}${slug}-${n}`;
  return { id, label: name, kind, ...(kind === "choice" ? { choices } : {}) };
}

const YES = new Set(["yes", "y", "true", "x", "✓", "✔"]);
const NO = new Set(["no", "n", "false"]);
export const isChecked = (value: string | undefined) => YES.has(norm(value ?? ""));

/** A number typed with or without thousands commas, or undefined. */
export function customNumber(value: string | undefined): number | undefined {
  const text = (value ?? "").trim().replace(/,(?=\d{3}(?:\D|$))/g, "");
  return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : undefined;
}

/** What a column shows for its stored text. */
export const customText = (field: CustomField, shot: Shot): string => {
  const value = shot.custom?.[field.id]?.trim() ?? "";
  if (field.kind !== "checkbox") return value;
  return isChecked(value) ? "Yes" : NO.has(norm(value)) ? "" : value;
};

/** Stores text exactly as given; empty text clears it. */
export const setCustomText = (shotId: string, id: string, text: string): edits.Edit =>
  edits.updateShot(shotId, (shot) => {
    if ((shot.custom?.[id] ?? "") === text) return shot;
    const custom = { ...shot.custom };
    if (text) custom[id] = text;
    else delete custom[id];
    const { custom: _before, ...rest } = shot;
    return Object.keys(custom).length > 0 ? { ...rest, custom } : rest;
  });

const updateField = (id: string, recipe: (field: CustomField) => CustomField): edits.Edit =>
  edits.updateSettings((s) => ({ ...s, customFields: (s.customFields ?? []).map((f) => (f.id === id ? recipe(f) : f)) }));

/** Stores finished text (a table cell, a paste, an import), tidied for the column's kind. A new choice joins the list. */
export function writeCustom(shotId: string, id: string, text: string): edits.Edit {
  return (project) => {
    const field = customFields(project).find((f) => f.id === id);
    if (!field) return project;
    let value = text.trim();
    let next = project;
    if (field.kind === "checkbox") value = isChecked(value) ? "Yes" : NO.has(norm(value)) ? "" : value;
    if (field.kind === "choice" && value) {
      const known = field.choices?.find((c) => norm(c) === norm(value));
      if (known) value = known;
      else next = updateField(id, (f) => ({ ...f, choices: [...(f.choices ?? []), value] }))(next);
    }
    return setCustomText(shotId, id, value)(next);
  };
}

/** The different values shots have in a column. */
function usedValues(project: Project, id: string): string[] {
  const seen = new Map<string, string>();
  for (const shot of project.scenes.flatMap((s) => s.shots)) {
    const value = shot.custom?.[id]?.trim();
    if (value && !seen.has(norm(value))) seen.set(norm(value), value);
  }
  return [...seen.values()];
}

export const addCustomField = (field: CustomField): edits.Edit => edits.updateSettings((s) => ({ ...s, customFields: [...(s.customFields ?? []), field] }));

export const renameCustomField = (id: string, label: string): edits.Edit => updateField(id, (f) => ({ ...f, label }));

export const setCustomChoices = (id: string, choices: string[]): edits.Edit => updateField(id, (f) => ({ ...f, choices }));

/** Changes what a column holds. Values stay as they are; a list starts with the ones in use. */
export const setCustomKind =
  (id: string, kind: CustomFieldKind): edits.Edit =>
  (project) =>
    updateField(id, (f) => ({ ...f, kind, ...(kind === "choice" && !f.choices?.length ? { choices: usedValues(project, id) } : {}) }))(project);

/** Removes a column with everything in it. */
export const removeCustomField =
  (id: string): edits.Edit =>
  (project) => {
    let next = project;
    for (const shot of project.scenes.flatMap((s) => s.shots)) if (shot.custom?.[id] !== undefined) next = setCustomText(shot.id, id, "")(next);
    return edits.updateSettings((s) => ({
      ...s,
      customFields: (s.customFields ?? []).filter((f) => f.id !== id),
      ...(s.fieldsOff ? { fieldsOff: s.fieldsOff.filter((f) => f !== id) } : {}),
    }))(next);
  };

/** A column for a spreadsheet's values: a checkbox, a number, a list when values repeat, else text. */
export function customFieldFor(fields: CustomField[], label: string, values: string[]): CustomField {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  const different = filled.filter((v, i) => filled.findIndex((other) => norm(other) === norm(v)) === i);
  const kind: CustomFieldKind =
    filled.length === 0
      ? "text"
      : filled.every((v) => YES.has(norm(v)) || NO.has(norm(v)))
        ? "checkbox"
        : filled.every((v) => customNumber(v) !== undefined)
          ? "number"
          : different.length < filled.length && filled.every((v) => v.length <= 40)
            ? "choice"
            : "text";
  return makeCustomField(fields, label, kind, different);
}

/** The project's own columns from a file, leaving out damaged and repeated ones. */
export function cleanCustomFields(raw: unknown): CustomField[] {
  const out: CustomField[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (typeof item !== "object" || item === null) continue;
    const { id, label, kind, choices } = item as Record<string, unknown>;
    if (typeof id !== "string" || !isCustomId(id) || typeof label !== "string" || !label.trim() || out.some((f) => f.id === id)) continue;
    const known = CUSTOM_KINDS.find((k) => k.id === kind)?.id ?? "text";
    const list = Array.isArray(choices) ? choices.filter((c): c is string => typeof c === "string" && c.trim() !== "") : [];
    out.push({ id, label, kind: known, ...(list.length > 0 || known === "choice" ? { choices: list } : {}) });
  }
  return out;
}
