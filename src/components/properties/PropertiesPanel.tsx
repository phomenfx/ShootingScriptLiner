import { MultiShotInspector } from "./MultiShotForm";
import { captionFieldText } from "../../model/captions";
import { findFrame } from "../../model/frames";
import { isBlock, placeOf } from "../../model/schedule";
import { findSetup } from "../../model/setups";
import { frameIdOf } from "../../model/sheets";
import { FrameInspector, MultiFrameInspector } from "./FrameForm";
import * as edits from "../../model/edits";
import type { Project } from "../../model/types";
import { useDrawing, useSheetRef } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { onSchedule, useSessionStore } from "../../stores/sessionStore";
import { LineInspector, OtherMarkInspector, TextInspector } from "./MarkForms";
import { ColorBar } from "./ColorBar";
import { BlockInspector, DayInspector } from "./DayForms";
import { PlanInspector } from "./PlanForm";
import { SharingBar } from "./SharingBar";
import { ImageInspector } from "./ImageForm";
import { MultiMarkInspector } from "./MultiMarkForm";
import { ShapeInspector } from "./ShapeForm";
import { SceneInspector, SetupInspector, ShotInspector } from "./ShotSceneForms";

const MARK_NAMES: Record<string, string> = { line: "Line", text: "Note", shape: "Shape", image: "Image" };

/** The color bar, then the form for whatever is selected. */
export function PropertiesPanel() {
  return (
    <div className="properties-panel">
      <ColorBar />
      <PropertiesBody />
    </div>
  );
}

/** The two tabs of something linked to a shot: its own form, and the shot's. */
function OwnAndShot({ project, name, linked, showShot }: { project: Project; name: string; linked: edits.FoundShot; showShot: boolean }) {
  const { setMarkTab } = useSessionStore.getState();
  return (
    <div className="pf-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={!showShot} className={showShot ? undefined : "on"} onClick={() => setMarkTab("own")}>
        {name}
      </button>
      <button type="button" role="tab" aria-selected={showShot} className={showShot ? "on" : undefined} onClick={() => setMarkTab("shot")}>
        <span className="pf-tab-dot" style={{ background: linked.shot.color }} />
        Shot {captionFieldText(project, linked, "shotNumber")}
      </button>
    </div>
  );
}

/** Shows the form for whatever is selected: a line, a note, a shot or a scene. */
function PropertiesBody() {
  const whole = useProjectStore((s) => s.project);
  const drawn = useDrawing();
  const sheet = useSheetRef();
  const selection = useSessionStore((s) => s.selection);
  const markTab = useSessionStore((s) => s.markTab);
  const schedule = useSessionStore(onSchedule);
  const id = selection?.ids[0];
  // Marks are looked up on the page in front; everything else in the project itself.
  const project = selection?.kind === "mark" ? drawn : whole;

  if (selection?.kind === "scene") {
    const scene = project.scenes.find((sc) => sc.id === id);
    if (scene) return <div className="pf" key={scene.id}><SceneInspector project={project} scene={scene} /></div>;
  }

  if (selection?.kind === "setup") {
    const found = findSetup(project, id);
    if (found) return <div className="pf" key={found.setup.id}><SetupInspector project={project} scene={found.scene} setup={found.setup} /></div>;
  }

  if (selection?.kind === "shot" && selection.ids.length > 1) {
    return (
      <div className="pf">
        <MultiShotInspector project={project} ids={selection.ids} />
      </div>
    );
  }

  if (selection?.kind === "shot") {
    const found = edits.findShot(project, id);
    if (found) return <div className="pf" key={found.shot.id}><ShotInspector project={project} found={found} asTab={false} /></div>;
  }

  if (selection?.kind === "day") {
    const day = project.days?.find((one) => one.id === id);
    if (day) return <div className="pf" key={day.id}><DayInspector project={project} day={day} /></div>;
  }

  if (selection?.kind === "block") {
    const place = placeOf(project, id!);
    const block = place?.day.items[place.index];
    if (block && isBlock(block)) return <div className="pf" key={block.id}><BlockInspector project={project} block={block} /></div>;
  }

  // On a plan in a room, any mark can be shared or not, whatever its form.
  const sharing = selection?.kind === "mark" ? <SharingBar marks={project.marks.filter((mark) => selection.ids.includes(mark.id))} /> : null;

  // Several marks: what they are, and what can be done to all of them at once.
  if (selection?.kind === "mark" && selection.ids.length > 1) {
    return (
      <div className="pf">
        {sharing}
        <MultiMarkInspector project={project} ids={selection.ids} />
      </div>
    );
  }

  if (selection?.kind === "mark") {
    const mark = edits.findMark(project, id);
    if (mark) {
      const linked = edits.findShot(project, edits.markShotId(mark));
      const showShot = !!linked && markTab === "shot";
      const own =
        mark.kind === "line" ? (
          <LineInspector project={project} line={mark} />
        ) : mark.kind === "text" ? (
          <TextInspector project={project} note={mark} />
        ) : mark.kind === "shape" && mark.plan ? (
          <PlanInspector project={project} shape={mark} />
        ) : mark.kind === "shape" ? (
          <ShapeInspector project={project} shape={mark} />
        ) : mark.kind === "image" ? (
          <ImageInspector project={project} image={mark} />
        ) : (
          <OtherMarkInspector mark={mark} />
        );
      return (
        <div className="pf" key={mark.id}>
          {sharing}
          {/* A linked mark has two tabs: its own form and its shot's. */}
          {linked && <OwnAndShot project={project} name={MARK_NAMES[mark.kind]!} linked={linked} showShot={showShot} />}
          {showShot && linked ? <ShotInspector project={project} found={linked} asTab markId={mark.id} mark={mark.kind === "line" || mark.kind === "text" ? mark : undefined} /> : own}
        </div>
      );
    }
  }

  // A frame picked among the others, or the one being drawn on while nothing on it is picked.
  const openFrame = frameIdOf(sheet);
  if (selection?.kind === "frame" && selection.ids.length > 1) return <div className="pf"><MultiFrameInspector ids={selection.ids} /></div>;
  const frame = findFrame(whole, selection?.kind === "frame" ? id : selection ? undefined : openFrame);
  if (frame) {
    const linked = edits.findShot(whole, frame.frame.shotId);
    const showShot = !!linked && markTab === "shot";
    return (
      <div className="pf" key={frame.frame.id}>
        {linked && <OwnAndShot project={whole} name="Frame" linked={linked} showShot={showShot} />}
        {showShot && linked ? <ShotInspector project={whole} found={linked} asTab /> : <FrameInspector project={whole} found={frame} open={frame.frame.id === openFrame} />}
      </div>
    );
  }

  // On the Setups tab the open setup's form stays while nothing else is picked.
  const open = !selection && sheet?.startsWith("setup:") ? findSetup(whole, sheet.slice("setup:".length)) : null;
  if (open) return <div className="pf" key={open.setup.id}><SetupInspector project={whole} scene={open.scene} setup={open.setup} /></div>;

  return (
    <div className="pf">
      <div className="pf-scroll">
        {/* Until something is drawn on the script. */}
        {whole.marks.length === 0 && !schedule ? (
          <>
            <p className="pf-empty pf-tips-title">Getting started</p>
            <ol className="pf-tips">
              <li>Import your script PDF.</li>
              <li>Press Detect scenes in the Outliner, or add your own.</li>
              <li>Pick the Line tool and drag down the page. Hold Ctrl to give the line a new shot.</li>
              <li>Fill in the shot here.</li>
              <li>Create overhead setups.</li>
              <li>Organize your storyboards.</li>
              <li>Plan your schedule, in the Table tab.</li>
              <li>Take on set notes.</li>
              <li>Export as PDF or CSV.</li>
            </ol>
          </>
        ) : (
          <p className="pf-empty">{schedule ? "Select a day, a scene, a setup, a shot or a time block." : "Select a scene, a shot, a frame or anything drawn on the page."}</p>
        )}
      </div>
    </div>
  );
}
