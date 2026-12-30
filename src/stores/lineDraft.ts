/* The line being drawn, which can run over several pages, so each page shows its piece. */
import { create } from "zustand";
import type { Spot } from "../gestures/lineAcross";
import type { FoundHeading } from "../model/sceneDetect";

export type LineDraft = {
  start: Spot;
  end: Spot;
  /** Drawn on the script, and not on a storyboard frame. */
  onScript: boolean;
  /** It gets a new shot. */
  newShot: boolean;
};

export const useLineDraft = create<{
  line: LineDraft | null;
  /** The script's headings, which say what scene a line starts in. Read when the first line is begun. */
  headings: FoundHeading[] | null;
  /** The page that comes when the pointer is held where it is. */
  turningTo: number | null;
}>(() => ({ line: null, headings: null, turningTo: null }));
