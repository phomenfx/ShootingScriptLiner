/* Properties of a storyboard frame: its shot, caption and picture. */
import { Plus } from "lucide-react";
import * as commands from "../../commands";
import { findShot } from "../../model/edits";
import { shotCaptionText } from "../../model/frameLinks";
import { assetRatio, frameLabel, framesOf, frameSize, NOT_LINKED, pictureLook, pictureOf, pictureRoom, setFrameCaption, setPictureLook, type FoundFrame, type PictureLook } from "../../model/frames";
import { sceneNumber } from "../../model/numbering";
import { listScenes } from "../../model/shotList";
import type { Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { Field, Footer, FooterButton, Group, Segmented, TextInput } from "./parts";

const apply = (edit: Parameters<ReturnType<typeof useProjectStore.getState>["apply"]>[0]) => useProjectStore.getState().apply(edit);

/** A slider whose double-click goes back to the usual value. */
function Slide({ label, value, min, max, usual, text, disabled, onChange }: { label: string; value: number; min: number; max: number; usual: number; text: string; disabled?: boolean; onChange: (value: number) => void }) {
  return (
    <Field label={label} wide>
      <div className="pf-slider">
        <input type="range" aria-label={label} title="Double-click to reset" min={min} max={max} value={Math.round(value)} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange(usual)} />
        <output>{text}</output>
      </div>
    </Field>
  );
}

const side = (value: number, less: string, more: string) => (Math.abs(value) < 0.5 ? "Middle" : `${Math.round(Math.abs(value))}% ${value < 0 ? less : more}`);

export function FrameInspector({ project, found, open }: { project: Project; found: FoundFrame; open: boolean }) {
  const { scene, sceneIndex, frame, frames, frameIndex } = found;
  const label = frameLabel(project, frame.id);
  // One in no scene yet goes to a shot of any.
  const scenes = listScenes(project).filter((listed) => !scene || listed.scene === scene);
  const shot = findShot(project, frame.shotId)?.shot;
  const says = shotCaptionText(shot);
  const picture = pictureOf(frame.marks);
  const asset = picture && project.assets.find((one) => one.id === picture.assetId);
  const ratio = picture ? assetRatio(project, picture.assetId) : 0;
  const size = frameSize(project);
  const look = picture && ratio ? pictureLook(picture, size, ratio) : null;
  const room = picture && ratio ? pictureRoom(picture, size, ratio) : null;
  const setLook = (patch: Partial<PictureLook>) => apply(setPictureLook(frame.id, patch));
  return (
    <>
      <div className="pf-scroll pf-fill">
        <Group name="frame" title={label === NOT_LINKED ? "Frame" : `Frame ${label}`} note={`${scene ? `scene ${sceneNumber(project, sceneIndex)}` : "Unorganized"}, ${frameIndex + 1} of ${frames.length}`}>
          <Field label="Shot" wide>
            <select className="pf-input" aria-label="Shot" value={shot?.id ?? ""} onChange={(e) => commands.setFrameShot(frame.id, e.target.value || undefined)}>
              <option value="">Not linked</option>
              {scenes.map(({ scene: { id }, number, shots }) => {
                const options = shots.map((item) => (
                  <option key={item.shot.id} value={item.shot.id}>
                    {[item.id, item.shot.type, item.shot.subject].filter(Boolean).join(" ")}
                  </option>
                ));
                if (scene) return options;
                return (
                  shots.length > 0 && (
                    <optgroup key={id} label={`Scene ${number}`}>
                      {options}
                    </optgroup>
                  )
                );
              })}
            </select>
          </Field>
          {!shot && scene && (
            <div className="pf-wide pf-buttons">
              <FooterButton title="Adds a shot to the shot list and links this frame to it" onClick={() => commands.makeShotForFrame(frame.id)}>
                <Plus size={12} strokeWidth={2} /> Make a new shot
              </FooterButton>
            </div>
          )}
          <Field label="Caption" wide hint={shot ? "Left blank, it says what the shot's notes say." : undefined}>
            <TextInput label="Caption" multiline value={frame.caption ?? ""} placeholder={says || "What happens…"} onChange={(text) => apply(setFrameCaption(frame.id, text === "" ? undefined : text))} />
          </Field>
        </Group>
        <Group name="frame-picture" title="Picture">
          {picture && (
            <Field label="File" wide>
              <p className="pf-readonly">{asset?.name || "Image"}</p>
            </Field>
          )}
          {look && room && (
            <>
              <Field label="Size" wide>
                <Segmented
                  label="How the picture sits in the frame"
                  value={look.fit}
                  options={[
                    { value: "fill", label: "Fill" },
                    { value: "fit", label: "Fit" },
                  ]}
                  onChange={(fit) => setLook({ fit, zoom: 1, across: 0, down: 0 })}
                />
              </Field>
              <Slide label="Zoom" value={look.zoom * 100} min={50} max={400} usual={100} text={`${Math.round(look.zoom * 100)}%`} onChange={(zoom) => setLook({ zoom: zoom / 100 })} />
              <Slide label="Across" value={look.across * 100} min={-100} max={100} usual={0} disabled={!room.across} text={side(look.across * 100, "left", "right")} onChange={(across) => setLook({ across: across / 100 })} />
              <Slide label="Up and down" value={look.down * 100} min={-100} max={100} usual={0} disabled={!room.down} text={side(look.down * 100, "up", "down")} onChange={(down) => setLook({ down: down / 100 })} />
            </>
          )}
          <div className="pf-wide pf-buttons">
            <FooterButton onClick={() => void commands.pickFramePicture(frame.id)}>{picture ? "Replace picture…" : "Add picture…"}</FooterButton>
            {picture && (
              <FooterButton danger onClick={() => commands.removeFramePicture(frame.id)}>
                Remove
              </FooterButton>
            )}
          </div>
        </Group>
      </div>
      {/* While drawing on it, these are around the drawing. */}
      {!open && (
        <Footer>
          <FooterButton onClick={() => commands.openFrame(frame.id)}>Draw on it</FooterButton>
          <FooterButton onClick={() => commands.copyFrames([frame.id])}>Duplicate</FooterButton>
          <FooterButton danger onClick={() => void commands.removeFrames([frame.id])}>
            Delete frame
          </FooterButton>
        </Footer>
      )}
    </>
  );
}

/** Several frames picked. */
export function MultiFrameInspector({ ids }: { ids: string[] }) {
  return (
    <>
      <div className="pf-scroll pf-fill">
        <p className="pf-empty">{ids.length} frames selected. Drag them to a scene or a shot, here or in the Outliner. Ctrl-click adds or removes a frame, Shift-click selects a run.</p>
      </div>
      <Footer>
        <FooterButton onClick={() => commands.copyFrames(ids)}>Duplicate</FooterButton>
        <FooterButton danger onClick={() => void commands.removeFrames(ids)}>
          Delete {ids.length} frames
        </FooterButton>
      </Footer>
    </>
  );
}

/** Frames of a shot, or of a setup's shots, to go to; and one more for a shot. */
export function FrameChips({ project, frames, addTo }: { project: Project; frames: ReturnType<typeof framesOf>; addTo?: string }) {
  return (
    <div className="pf-chips">
      {frames.map((frame) => (
        <span className="pf-chip" key={frame.id}>
          <button type="button" className="pf-chip-open" title="Show this frame" onClick={() => commands.showFrame(frame.id)}>
            {frameLabel(project, frame.id)}
          </button>
        </span>
      ))}
      {addTo && (
        <button type="button" className="pf-chip-add" onClick={() => commands.newFrameForShot(addTo)}>
          {frames.length > 0 ? "Add another…" : "Add a frame"}
        </button>
      )}
      {frames.length === 0 && !addTo && <span className="pf-none">None yet</span>}
    </div>
  );
}
