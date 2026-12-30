/*
 * The storyboard as it prints: the same pages the export makes, laid out by the
 * same code. Frames open, move and are picked as they are among the others.
 */
import { ChevronDown } from "lucide-react";
import { useMemo, useRef } from "react";
import * as commands from "../../commands";
import { useNearScreen } from "../../hooks/useNearScreen";
import { measureViewerText, viewerFontShorthand } from "../../lib/textBox";
import { frameLabel } from "../../model/frames";
import { PAPERS, type Measure } from "../../model/printLayout";
import { framePages, MOST_FRAMES, turnStoryboard, type FramePage, type FramePlace } from "../../model/sheetPdf";
import type { Project } from "../../model/types";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { TURNS } from "../export/exportParts";
import { NumberInput } from "../properties/parts";
import { Menu } from "../topbar/Menu";
import { FramePaper, FrameTile } from "./FrameTile";

/** The storyboard's export choices, which these pages go by. */
function useSheetOptions() {
  const own = useSessionStore((s) => s.exportChoices.sheetPdf);
  const usual = usePrefsStore((s) => s.exports.sheetPdf);
  return own ?? usual;
}

type Shown = { project: Project; picked: string[]; shotId?: string };

export function FrameSheets({ project, columns, picked, shotId }: Shown & { columns: number }) {
  const options = useSheetOptions();
  const font = useSessionStore((s) => s.exportChoices.shotListPdf?.font);
  const usualFont = usePrefsStore((s) => s.exports.shotListPdf.font);
  const family = `"${font ?? usualFont}", Arial, sans-serif`;
  const pages = useMemo(() => {
    const measure: Measure = (text, size, bold) => measureViewerText(text, viewerFontShorthand(family, size, bold, false));
    return framePages(project, options, { ...commands.shotListPdfExtra(), measure });
  }, [project, options, family]);

  if (pages.length === 0) return <p className="print-none">No frames to print yet. Those in Unorganized don't print: drag them to their scenes in Frames.</p>;
  return (
    <div className="print-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {pages.map((page, i) => (
        <SheetPage key={i} page={page} family={family} project={project} picked={picked} shotId={shotId} />
      ))}
    </div>
  );
}

function SheetPage({ page, family, ...shown }: Shown & { page: FramePage; family: string }) {
  const { widthPt, heightPt, ops, places, sceneId } = page;
  return (
    <section className="print-page" data-frames-of={sceneId} style={{ aspectRatio: `${widthPt} / ${heightPt}` }}>
      <svg viewBox={`0 0 ${widthPt} ${heightPt}`} fontFamily={family} aria-hidden="true">
        {ops.map((op, i) =>
          op.op === "frame" ? (
            <rect key={i} className="print-empty" x={op.x} y={op.y} width={op.w} height={op.h} />
          ) : (
            op.op === "text" && (
              <text key={i} x={op.x} y={op.y} fontSize={op.sizePt} fontWeight={op.bold ? 600 : 400} fill={`rgb(${[1, 1, 1].map(() => Math.round(op.gray * 255)).join(" ")})`}>
                {op.text}
              </text>
            )
          )
        )}
      </svg>
      {places.map((place) => (
        <SheetFrame key={place.frame.id} place={place} page={page} {...shown} />
      ))}
    </section>
  );
}

function SheetFrame({ place: { frame, x, y, w, h, frameX, frameW }, page, project, picked, shotId }: Shown & { place: FramePlace; page: FramePage }) {
  const paper = useRef<HTMLDivElement>(null);
  const near = useNearScreen(paper, ".frames-scroll", ".print-page");
  const cut = useSessionStore((s) => s.outlineClipboard?.kind === "frames" && !!s.outlineClipboard.cut && s.outlineClipboard.frames.some((one) => one.id === frame.id));
  const part = (at: number, of: number) => `${(at / of) * 100}%`;
  return (
    <FrameTile
      frame={frame}
      label={frameLabel(project, frame.id)}
      selected={picked.includes(frame.id)}
      ofShot={!!shotId && frame.shotId === shotId}
      cut={cut}
      style={{ left: part(x, page.widthPt), top: part(y, page.heightPt), width: part(w, page.widthPt), height: part(h, page.heightPt) }}
    >
      <div ref={paper} className="print-frame" style={{ marginLeft: part(frameX - x, w), width: part(frameW, w) }}>
        {near && <FramePaper project={project} frame={frame} />}
      </div>
    </FrameTile>
  );
}

/** How the pages are laid out: the export window's choices, at hand. */
export function SheetChoices() {
  const options = useSheetOptions();
  const project = useProjectStore((s) => s.project);
  const { scenes } = project;
  const { frameColumns, frameRows, sceneOnNewPage, paper, direction, sceneIds } = options;
  const change = (patch: Partial<typeof options>) => commands.changeExport("sheetPdf", patch);
  const picker = (triggerLabel: string, text: string, entries: React.ComponentProps<typeof Menu>["entries"]) => (
    <Menu
      triggerClassName="script-view-picker"
      triggerLabel={triggerLabel}
      trigger={
        <>
          <span>{text}</span>
          <ChevronDown size={12} strokeWidth={1.75} />
        </>
      }
      entries={entries}
    />
  );
  const some = scenes.filter((scene) => sceneIds?.includes(scene.id)).length;
  return (
    <>
      <label className="sheet-grid-field" title="Frames side by side on a page">
        Columns
        <NumberInput label="Columns" min={1} max={MOST_FRAMES} value={frameColumns} onChange={(n = 1) => change({ frameColumns: Math.round(n) })} />
      </label>
      <label className="sheet-grid-field" title="Frames one below the other on a page">
        Rows
        <NumberInput label="Rows" min={1} max={MOST_FRAMES} value={frameRows} onChange={(n = 1) => change({ frameRows: Math.round(n) })} />
      </label>
      {picker("Paper and page direction", "Paper", [
        ...PAPERS.map(({ id, label }) => ({ kind: "radio" as const, label, checked: id === paper, onSelect: () => change({ paper: id }) })),
        { kind: "separator" as const },
        ...TURNS.map(({ value, label }) => ({ kind: "radio" as const, label, checked: value === direction.storyboard, onSelect: () => change(turnStoryboard(project, options, value)) })),
        { kind: "separator" as const },
        { kind: "check" as const, label: "New page for each scene", checked: sceneOnNewPage, onChange: () => change({ sceneOnNewPage: !sceneOnNewPage }) },
      ])}
      {some > 0 && some < scenes.length && (
        <button type="button" className="tool-btn" title="Scenes to print were chosen in the export window. Shows them all." onClick={() => change({ sceneIds: null })}>
          {some} of {scenes.length} scenes
        </button>
      )}
    </>
  );
}
