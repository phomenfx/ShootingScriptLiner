/* What the action bar should not lie on: the other marks of a page, the captions, and the script's text. */
import { useEffect, useMemo, useState } from "react";
import * as commands from "../../commands";
import type { Obstacle } from "../../lib/actionBarLayout";
import { markBounds, shownMarks } from "../../lib/markBounds";
import type { PageText } from "../../model/findText";
import type { Project } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import type { Project as LegacyProject } from "../../types/project";
import { scaleBox } from "./pageParts";
import type { PlacedLabel } from "./placeMarks";

type Page = {
  project: Project;
  drawn: LegacyProject;
  pageNum: number;
  labels: PlacedLabel[];
  selectedIds: string[];
  ptPerPx: number;
  width: number;
  height: number;
  onScript: boolean;
  /** Whether the bar shows on this page. */
  wanted: boolean;
};

/** A mark matters more than a line of the script. */
const MARK = 4;
const TEXT = 1;
const NONE: Obstacle[] = [];

/** The script's text, read once the script shows, so the bar doesn't move after it opened. */
function useScriptText(on: boolean): PageText[] | undefined {
  const file = useSessionStore((s) => s.scriptPdfFile);
  const [read, setRead] = useState<{ file: File; pages: PageText[] }>();
  useEffect(() => {
    if (!on || !file) return;
    let gone = false;
    commands.scriptLayout(file).then((pages) => !gone && setRead({ file, pages }), () => undefined);
    return () => void (gone = true);
  }, [on, file]);
  return read?.file === file ? read?.pages : undefined;
}

export function useObstacles({ project, drawn, pageNum, labels, selectedIds, ptPerPx, width, height, onScript, wanted }: Page): Obstacle[] {
  const text = useScriptText(onScript)?.[pageNum - 1];
  const marks = useMemo(
    () =>
      wanted
        ? shownMarks(project, pageNum, drawn)
            .filter((mark) => !selectedIds.includes(mark.id))
            .map((mark) => ({ ...scaleBox(markBounds(project, mark, drawn), 1 / ptPerPx), weight: MARK }))
        : NONE,
    [wanted, project, drawn, pageNum, selectedIds, ptPerPx]
  );
  if (!wanted) return NONE;
  return [
    ...marks,
    ...labels.map(({ frame }) => ({ left: frame.left, top: frame.top, right: frame.left + frame.width, bottom: frame.top + frame.height, weight: MARK })),
    ...(text?.lines ?? []).map(({ spans, top, bottom }) => ({ left: spans[0]!.x0 * width, right: spans.at(-1)!.x1 * width, top: top * height, bottom: bottom * height, weight: TEXT })),
  ];
}
