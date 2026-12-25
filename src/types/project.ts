/**
 * What drawing lines and notes needs to know about a project. Built from the
 * saved project by `legacy/legacyView`; nothing here is saved.
 */
import type { Annotation } from "./annotations";
import type { LabelLayout } from "./labelLayout";
import type { LineDefaults } from "./lineDefaults";

export type Shot = {
  id: string;
  color: string;
  visible: boolean;
  /** The finished text drawn beside its lines. */
  caption: string;
};

export type Scene = {
  id: string;
  visible: boolean;
  shots: Shot[];
};

export type Project = LabelLayout & {
  defaultShotColor: string;
  inheritLineFromPrevious: boolean;
  defaultLine: LineDefaults;
  scenes: Scene[];
  annotations: Annotation[];
};
