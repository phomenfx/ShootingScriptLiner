import type { LineEnding, LineStroke } from "./annotations";

export type LineDefaults = {
  stroke: LineStroke;
  widthPt: number;
  fontFamily: string;
  fontSizePt: number;
  /** Bold script labels and text notes (line captions + text tool). */
  labelBold: boolean;
  start: LineEnding;
  end: LineEnding;
};
