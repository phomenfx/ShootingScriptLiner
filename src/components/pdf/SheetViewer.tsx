/* The page of a drawing tab: a setup's plan, or a storyboard page. */
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Crop, FileUp, Link2, Plus, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as commands from "../../commands";
import { isTyping } from "../../hooks/useGlobalShortcuts";
import { usePdfZoomWheel } from "../../hooks/usePdfZoomWheel";
import { useTouchGestures } from "../../hooks/useTouchGestures";
import { PDF_PAGE_PAD_X, PDF_PAGE_PAD_Y, scaleToFitBox } from "../../lib/pdfViewport";
import { allFrames, findFrame, frameLabel } from "../../model/frames";
import { sceneNumber } from "../../model/numbering";
import { frameIdOf, isFrameSheet, pageShape, PAGE_SIZES } from "../../model/sheets";
import { roomOf, setupsInRoom } from "../../model/rooms";
import { findSetup } from "../../model/setups";
import type { Sheet } from "../../model/types";
import { openBoardId, openSetupId, SheetContext, useDrawing, useSheetRef, useStageZoom } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { Menu, type MenuEntry } from "../topbar/Menu";
import { AnnotationLayer } from "./AnnotationLayer";
import { NoticeArea } from "../NoticeArea";
import { NewSetupMenu } from "../scenes/NewSetupMenu";
import { BoardSwitch } from "./BoardSwitch";
import { FramesView } from "./FramesView";
import { FrameStrip } from "./FrameStrip";
import { FrameToolbar } from "./FrameToolbar";
import { PdfZoomControls } from "./PdfZoomControls";
import { PlanToolbar } from "./PlanToolbar";
import { Rulers } from "./Rulers";
import { ScriptToolbar } from "./ScriptToolbar";
import { ToolHint } from "./ToolHint";

/** How far each page was scrolled, so it comes back the same way. */
const scrolled = new Map<string, { left: number; top: number }>();

/** The storyboard shows all its frames until one is opened to draw on. */
export function SheetViewer({ tab }: { tab: "setups" | "storyboards" }) {
  const page = useDrawing().script?.pages[0];
  const frames = useSessionStore((s) => tab === "storyboards" && s.boardView === "frames");
  return frames && !page ? <FramesView /> : <SheetPage tab={tab} />;
}

function SheetPage({ tab }: { tab: "setups" | "storyboards" }) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ref = useSheetRef();
  const onFrame = isFrameSheet(ref);
  const page = useDrawing().script?.pages[0];
  const zoom = useStageZoom();
  const rulers = usePrefsStore((s) => s.rulers);
  const toolHints = usePrefsStore((s) => s.toolHints);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useTouchGestures(viewerRef);
  usePdfZoomWheel(wrapRef, !!page);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => setBox({ width: wrap.offsetWidth, height: wrap.offsetHeight });
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(wrap);
    return () => sizes.disconnect();
  }, [!!page]); // eslint-disable-line react-hooks/exhaustive-deps

  const scale =
    page && box ? Math.max(0.1, Math.min(8, scaleToFitBox(page.widthPt, page.heightPt, box.width, box.height, { pagesAcross: 1, padX: PDF_PAGE_PAD_X, padY: PDF_PAGE_PAD_Y }) * (zoom / 100))) : 0;

  // Back to where this page was scrolled, once it has its size.
  const ready = scale > 0;
  useLayoutEffect(() => {
    if (ready && ref) wrapRef.current?.scrollTo(scrolled.get(ref) ?? { left: 0, top: 0 });
  }, [ref, ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
      if (!by || isTyping(e.target) || document.querySelector('[role="dialog"], [role="menu"]')) return;
      e.preventDefault();
      if (tab === "setups") commands.stepSetup(by);
      else if (onFrame) commands.stepFrame(by);
      else commands.stepBoard(by);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, onFrame]);

  return (
    <SheetContext.Provider value={ref}>
      <div className="pdf-viewer" ref={viewerRef}>
        {page && tab === "setups" && <PlanToolbar />}
        {onFrame ? <FrameToolbar /> : tab === "setups" ? <ScriptToolbar /> : <ScriptToolbar lead={<BoardLead />} tail={page && <BoardTools />} />}
        {!page && (
          <div className="pdf-placeholder-inner">
            <p className="pdf-placeholder-title">{tab === "setups" ? "No setups yet" : "No storyboard pages yet"}</p>
            <p>{tab === "setups" ? "A setup is one camera and lighting position. Each has a page to draw its plan on." : "Import a storyboard PDF and box its drawings to make them frames, or add a blank page to sketch on."}</p>
            <div className="pdf-placeholder-actions">
              <button type="button" onClick={tab === "setups" ? commands.newSetupHere : commands.newBoard}>
                {tab === "setups" ? "Add a setup" : "Add a page"}
              </button>
              {tab === "storyboards" && (
                <button type="button" onClick={() => void commands.importBoardPages()}>
                  Storyboard PDF…
                </button>
              )}
            </div>
          </div>
        )}
        {page && (
          <div className={rulers ? "pdf-stage pdf-stage--rulers" : "pdf-stage"} ref={stageRef}>
            <div
              className="pdf-canvas-wrap pdf-single-wrap sheet-wrap"
              ref={wrapRef}
              onScroll={(e) => {
                if (ref) scrolled.set(ref, { left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop });
              }}
            >
              {ready && (
                <div className="pdf-page-stack sheet-page" data-page={1} data-sheet={ref ?? ""} role="group" aria-label="Page" style={{ width: Math.round(page.widthPt * scale), height: Math.round(page.heightPt * scale) }}>
                  <AnnotationLayer key={ref} pageNum={1} width={Math.round(page.widthPt * scale)} height={Math.round(page.heightPt * scale)} />
                </div>
              )}
            </div>
            {rulers && <Rulers stageRef={stageRef} page={1} />}
            <NoticeArea over />
          </div>
        )}
        {onFrame && <FrameStrip />}
        {page && toolHints && <ToolHint />}
        {page && (
          <div className="script-bottombar">
            {tab === "storyboards" && !onFrame && <PageSize page={page} />}
            {tab === "setups" && <SetupShows />}
            <span className="script-spacer" />
            {onFrame ? <FramePages /> : tab === "setups" ? <SetupPages /> : <BoardPages />}
            <span className="script-sep" />
            <PdfZoomControls />
          </div>
        )}
      </div>
    </SheetContext.Provider>
  );
}

/** The page's size and which way it lies. */
function PageSize({ page }: { page: Pick<Sheet, "widthPt" | "heightPt"> }) {
  const { short, long, wide, size } = pageShape(page);
  const set = (a: number, b: number, across: boolean) => commands.setSheetSize(across ? b : a, across ? a : b);
  const entries: MenuEntry[] = [
    ...PAGE_SIZES.map((s): MenuEntry => ({ kind: "radio", label: s.label, checked: s === size, onSelect: () => set(s.widthPt, s.heightPt, wide) })),
    { kind: "separator" },
    { kind: "radio", label: "Upright", checked: !wide, onSelect: () => set(short, long, false) },
    { kind: "radio", label: "On its side", checked: wide, onSelect: () => set(short, long, true) },
  ];
  return (
    <Menu
      triggerClassName="script-view-picker"
      triggerLabel="Page size"
      trigger={
        <>
          <span>{size?.label ?? "Custom"}</span>
          <ChevronDown size={12} strokeWidth={1.75} />
        </>
      }
      entries={entries}
    />
  );
}

/** Going through pages one by one. */
export function Step({ what, at, count, onStep }: { what: string; at: number; count: number; onStep: (by: 1 | -1) => void }) {
  return (
    <>
      <button type="button" className="script-iconbtn" title={`Previous ${what}`} disabled={at <= 0} onClick={() => onStep(-1)}>
        <ChevronLeft size={15} strokeWidth={1.75} />
      </button>
      <span className="sheet-count">
        {at + 1} / {count}
      </span>
      <button type="button" className="script-iconbtn" title={`Next ${what}`} disabled={at >= count - 1} onClick={() => onStep(1)}>
        <ChevronRight size={15} strokeWidth={1.75} />
      </button>
    </>
  );
}

/** The room the plan shares, and the others in it. */
function SetupShows() {
  const project = useProjectStore((s) => s.project);
  const setup = findSetup(project, openSetupId(project, useSessionStore((s) => s.planId)))?.setup;
  const room = setup && roomOf(project, setup);
  const inRoom = room ? setupsInRoom(project, room.id).length : 0;
  const showOthers = useSessionStore((s) => s.showOthers);
  if (!setup || !room || inRoom < 2) return null;
  const { select, setSetupTab, setShowOthers } = useSessionStore.getState();
  return (
    <>
      <button
        type="button"
        className="plan-shared"
        title={`Changing the walls, doors, windows, furniture or pictures of ${room.name} changes them in all ${inRoom} setups. Click for its settings.`}
        onClick={() => {
          setSetupTab("plan");
          select("setup", setup.id);
        }}
      >
        <Link2 size={14} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {room.name}, shared by {inRoom} setups
        </span>
      </button>
      <label className="plan-check" title="Shows the cameras, lights and people of the other setups faintly">
        <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} />
        <span>Show the others</span>
      </label>
    </>
  );
}

function SetupPages() {
  const project = useProjectStore((s) => s.project);
  const planId = useSessionStore((s) => s.planId);
  const all = project.scenes.flatMap((scene) => scene.setups ?? []);
  const found = findSetup(project, openSetupId(project, planId));
  if (!found) return null;
  return (
    <>
      <span className="sheet-name" title={found.setup.description}>
        {found.setup.name}
      </span>
      <Step what="setup" at={all.indexOf(found.setup)} count={all.length} onStep={commands.stepSetup} />
      <NewSetupMenu className="script-iconbtn">
        <Plus size={15} strokeWidth={1.75} />
      </NewSetupMenu>
    </>
  );
}

const BoardLead = () => (
  <>
    <BoardSwitch />
    <span className="script-sep" />
  </>
);

/** Turning a storyboard made elsewhere into frames. */
function BoardTools() {
  const on = useSessionStore((s) => s.activeTool === "crop");
  return (
    <>
      <span className="script-sep" />
      <button type="button" className={on ? "plan-tool on" : "plan-tool"} aria-pressed={on} title="Box a drawing on this page to make it a frame" onClick={() => useSessionStore.getState().setActiveTool(on ? "select" : "crop")}>
        <Crop size={15} strokeWidth={1.75} />
        <span>Box a frame</span>
      </button>
      <button type="button" className="plan-tool" title="Adds the pages of a PDF, or a picture, as storyboard pages" onClick={() => void commands.importBoardPages()}>
        <FileUp size={15} strokeWidth={1.75} />
        <span>Import pages…</span>
      </button>
    </>
  );
}

function FramePages() {
  const project = useProjectStore((s) => s.project);
  const found = findFrame(project, frameIdOf(useSheetRef()));
  if (!found) return null;
  const all = allFrames(project);
  return (
    <>
      <span className="sheet-name">
        {found.scene ? `Scene ${sceneNumber(project, found.sceneIndex)}` : "Unorganized"} · {frameLabel(project, found.frame.id)}
      </span>
      <Step what="frame" at={all.indexOf(found.frame)} count={all.length} onStep={commands.stepFrame} />
      <button type="button" className="script-iconbtn" title="Add a frame after this one" onClick={commands.newFrameHere}>
        <Plus size={15} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Duplicate this frame" onClick={() => commands.copyFrames([found.frame.id])}>
        <Copy size={14} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Delete this frame" onClick={() => void commands.removeFrames([found.frame.id])}>
        <Trash2 size={14} strokeWidth={1.75} />
      </button>
    </>
  );
}

function BoardPages() {
  const project = useProjectStore((s) => s.project);
  const boardId = useSessionStore((s) => s.boardId);
  const boards = project.boards ?? [];
  const at = boards.findIndex((board) => board.id === openBoardId(project, boardId));
  const board = boards[at];
  if (!board) return null;
  return (
    <>
      <label className="script-field sheet-name-field" title="Page name">
        <input
          key={`${board.id}/${board.name}`}
          type="text"
          aria-label="Page name"
          defaultValue={board.name}
          onBlur={(e) => {
            commands.nameBoard(board.id, e.target.value);
            if (!e.target.value.trim()) e.target.value = board.name;
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = board.name;
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
        />
      </label>
      <Step what="page" at={at} count={boards.length} onStep={commands.stepBoard} />
      <button type="button" className="script-iconbtn" title="Add a page" onClick={commands.newBoard}>
        <Plus size={15} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Duplicate this page" onClick={() => commands.copyBoard(board.id)}>
        <Copy size={14} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Delete this page" onClick={() => void commands.removeBoard(board.id)}>
        <Trash2 size={14} strokeWidth={1.75} />
      </button>
    </>
  );
}
