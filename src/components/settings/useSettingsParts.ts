/** The settings in use and the ways to change them, shared by every section of the dialog. */
import { toLegacyProject } from "../../legacy/legacyView";
import { getFontOptions, } from "../../lib/fonts";
import { formatLineCaption } from "../../lib/lineCaption";
import { updateSettings } from "../../model/edits";
import { fieldOn } from "../../model/shotFields";
import { isCaptionFieldId } from "../../model/registry";
import type { LineDefaults, Outline, ProjectSettings, ShapeDefaults, TextDefaults, } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";

export function useSettingsParts() {
  const project = useProjectStore((s) => s.project);
  const apply = useProjectStore((s) => s.apply);
  const prefs = usePrefsStore();

  const s = project.settings;
  const set = (recipe: (settings: ProjectSettings) => ProjectSettings) => apply(updateSettings(recipe));
  const setGeneral = (patch: Partial<ProjectSettings["general"]>) =>
    set((p) => ({ ...p, general: { ...p.general, ...patch } }));
  const setCaptions = (patch: Partial<ProjectSettings["captions"]>) =>
    set((p) => ({ ...p, captions: { ...p.captions, ...patch } }));
  const setDrawing = (patch: Partial<ProjectSettings["drawing"]>) =>
    set((p) => ({ ...p, drawing: { ...p.drawing, ...patch } }));
  const setLine = (patch: Partial<LineDefaults>) =>
    set((p) => ({ ...p, markDefaults: { ...p.markDefaults, line: { ...p.markDefaults.line, ...patch } } }));
  const setCaptionStyle = (patch: Partial<LineDefaults["caption"]>) =>
    set((p) => ({ ...p, markDefaults: { ...p.markDefaults, line: { ...p.markDefaults.line, caption: { ...p.markDefaults.line.caption, ...patch } } } }));
  const setNote = (patch: Partial<TextDefaults>) =>
    set((p) => ({ ...p, markDefaults: { ...p.markDefaults, text: { ...p.markDefaults.text, ...patch } } }));
  const setShape = (patch: Partial<ShapeDefaults>) =>
    set((p) => ({ ...p, markDefaults: { ...p.markDefaults, shape: { ...p.markDefaults.shape, ...patch } } }));
  /** One default outline for every new mark: lines, their captions, shapes and notes. */
  const setOutline = (outline: Outline | undefined) =>
    set((p) => {
      const strip = <T extends { outline?: Outline }>(d: T): T => {
        const { outline: _removed, ...rest } = d;
        return (outline ? { ...rest, outline: { ...outline } } : rest) as T;
      };
      const line = strip(p.markDefaults.line);
      if (outline) line.captionOutline = { ...outline };
      else delete line.captionOutline;
      return { ...p, markDefaults: { ...p.markDefaults, line, shape: strip(p.markDefaults.shape), text: strip(p.markDefaults.text) } };
    });

  // Every caption field the project stores, less those turned off in Columns.
  const captionFields = s.captions.fields.filter((field) => isCaptionFieldId(field.id) && fieldOn(project, field.id));
  const moveField = (id: string, step: -1 | 1) => {
    const index = captionFields.findIndex((field) => field.id === id);
    const other = captionFields[index + step];
    if (!other) return;
    const fields = [...s.captions.fields];
    const a = fields.findIndex((field) => field.id === id);
    const b = fields.findIndex((field) => field.id === other.id);
    [fields[a], fields[b]] = [fields[b]!, fields[a]!];
    setCaptions({ fields });
  };

  const legacy = toLegacyProject(project);
  const sampleScene = legacy.scenes.find((scene) => scene.shots.length > 0);
  const captionPreview = sampleScene
    ? formatLineCaption(sampleScene, sampleScene.shots[0]!, legacy) || "—"
    : "Add a shot to see a preview";

  const line = s.markDefaults.line;
  const note = s.markDefaults.text;
  const shape = s.markDefaults.shape;
  const outline = shape.outline ?? line.outline ?? note.outline;
  const fonts = getFontOptions();

  return { project, apply, prefs, s, set, setGeneral, setCaptions, setDrawing, setLine, setCaptionStyle, setNote, setShape, setOutline, captionFields, moveField, captionPreview, line, note, shape, outline, fonts };
}

export type SettingsParts = ReturnType<typeof useSettingsParts>;
