import { recolor } from "../../model/recolor";
import { ChevronDown, ChevronUp } from "lucide-react";
import * as commands from "../../commands";
import { shotCaption } from "../../model/captions";
import * as edits from "../../model/edits";
import { describeLength, lineLength } from "../../model/pageLength";
import type { Ending, LineMark, Mark, PatternTune, Project, TextMark } from "../../model/types";
import { patternFields, tuneLabel, type TuneField } from "../../lib/strokeGeometry";
import { segmentLook, editSegmentTune, editStrokeTune, setSegmentPattern, setSegmentWidth, tunePercent } from "../../model/segments";
import { isFrameSheet } from "../../model/sheets";
import { applyDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { EndingPicker, FillToggle } from "./EndingPicker";
import { LookRow, OutlineRow, ShotRow, Thickness } from "./drawnParts";
import { PatternPicker } from "./PatternPicker";
import { LinkedOrCustom, TextStyleFields } from "./textParts";
import { ColorField, Field, Footer, FooterButton, Group, NumberInput, Segmented, SizeRow } from "./parts";

const apply = applyDrawing;
function step(edit: edits.Edit) {
  breakUndoGroup();
  apply(edit);
  breakUndoGroup();
}

function tuneNumber(look: PatternTune, field: TuneField): number {
  if (field === "side") return 100;
  return tunePercent(look, field);
}

/* ---------- shared pieces ---------- */

/** Picks the shot a mark is linked to. Linking makes the mark follow the shot's color and caption. */
function LinkRow({ project, mark }: { project: Project; mark: LineMark | TextMark }) {
  const onScript = useSheetRef() === null;
  if (!onScript) return null;
  const link = (shotId: string) =>
    step(
      edits.updateMark(mark.id, (m) => {
        if (m.kind !== "line" && m.kind !== "text") return m;
        if (!shotId) return edits.unlinkMark(project, m);
        const next = structuredClone(m);
        next.shotId = shotId;
        // A newly linked mark follows its shot until told otherwise.
        delete next.color;
        delete next.own;
        if (next.kind === "line") delete next.caption.text;
        else delete next.text;
        return next;
      })
    );
  return <ShotRow project={project} shotId={mark.shotId ?? ""} onChange={link} />;
}

/** One ending on one row: shape (with previews), size, and fill. */
function EndingFields({ title, value, onChange }: { title: string; value: Ending; onChange: (value: Ending) => void }) {
  return (
    <div className="pf-ending">
      <span className="pf-label">{title}</span>
      <EndingPicker label={`${title} ending`} value={value} onChange={(type) => onChange({ ...value, type })} />
      <NumberInput label={`${title} ending size`} value={value.sizePct} min={50} step={10} unit="%" onChange={(sizePct) => sizePct && onChange({ ...value, sizePct })} />
      <FillToggle label={`Fill the ${title.toLowerCase()} ending`} value={value} onChange={(filled) => onChange({ ...value, filled })} />
    </div>
  );
}

function MarkFooter({ onUseAsDefault }: { onUseAsDefault?: () => void }) {
  return (
    <Footer>
      {onUseAsDefault && (
        <FooterButton title="New marks of this kind start with this style (Settings > Mark defaults)" onClick={onUseAsDefault}>
          Set as default
        </FooterButton>
      )}
      <FooterButton onClick={commands.duplicateSelection}>Duplicate</FooterButton>
      <FooterButton danger onClick={commands.deleteSelection}>
        Delete
      </FooterButton>
    </Footer>
  );
}

/* ---------- line ---------- */

export function LineInspector({ project, line }: { project: Project; line: LineMark }) {
  const linked = edits.findShot(project, line.shotId);
  const segmentIndex = useSessionStore((s) => (s.lineSegment?.lineId === line.id ? s.lineSegment.index : null));
  // A line with one segment has nothing to pick between, so it edits the whole stroke.
  const segment =
    line.points.length > 2 && segmentIndex !== null && segmentIndex >= 0 && segmentIndex < line.points.length - 1 ? segmentIndex : null;
  const look = segment === null ? line.stroke : segmentLook(line, segment);
  /** The thickness of the picked segment, when it isn't the whole line's. */
  const ownWidth = segment === null ? undefined : line.segments?.[segment]?.widthPt;
  // Arrows walk the segments in order. With none picked, down starts at the first and up at the last.
  const stepSegment = (by: 1 | -1) => {
    const count = line.points.length - 1;
    const next = segment === null ? (by === 1 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, segment + by));
    useSessionStore.getState().setLineSegment(line.id, next);
  };
  const update = (recipe: (line: LineMark) => LineMark) =>
    apply(edits.updateMark(line.id, (m) => (m.kind === "line" ? recipe(m) : m)));
  const onFrame = isFrameSheet(useSheetRef());
  const caption = (patch: Partial<LineMark["caption"]>) => update((l) => ({ ...l, caption: { ...l.caption, ...patch } }));

  const useAsDefault = commands.setSelectionAsDefault;

  return (
    <>
      <div className="pf-scroll pf-drawn">
        <Group name="line" title="Line">
          <LinkRow project={project} mark={line} />
          <label className="pf-check">
            <input type="checkbox" checked={line.caption.show} onChange={(e) => caption({ show: e.target.checked })} />
            Show the caption
          </label>
          {line.caption.show && (
            <>
              <LinkedOrCustom
                label="Caption"
                linkedCaption={linked ? shotCaption(project, linked, line.own) : undefined}
                text={line.caption.text}
                onChange={(text) =>
                  update((l) => {
                    const next = { ...l, caption: { ...l.caption } };
                    if (text === undefined) delete next.caption.text;
                    else next.caption.text = text;
                    return next;
                  })
                }
              />
              <TextStyleFields style={line.caption} onChange={caption} />
              <OutlineRow
                value={line.caption.outline}
                onChange={(outline) =>
                  update((l) => {
                    const next = { ...l, caption: { ...l.caption } };
                    if (outline) next.caption.outline = outline;
                    else delete next.caption.outline;
                    return next;
                  })
                }
              />
              {line.caption.offset && (
                <FooterButton
                  onClick={() =>
                    step(
                      edits.updateMark(line.id, (m) => {
                        if (m.kind !== "line") return m;
                        const { offset: _removed, ...rest } = m.caption;
                        return { ...m, caption: rest };
                      })
                    )
                  }
                >
                  Reset caption position
                </FooterButton>
              )}
            </>
          )}
        </Group>

        <Group name="look" title="Look" note={segment === null ? undefined : `segment ${segment + 1} of ${line.points.length - 1}`}>
          <LookRow name="Line">
            <ColorField
              label="Line color"
              color={line.color ?? linked?.shot.color ?? "#FF0000"}
              follows={linked ? line.color === undefined : undefined}
              onChange={(color) => apply((p) => recolor(p, { kind: "mark", ids: [line.id] }, color))}
              onFollowChange={(follows) =>
                update((l) => {
                  if (!follows) return { ...l, color: linked?.shot.color ?? "#FF0000" };
                  const { color: _removed, ...rest } = l;
                  return rest;
                })
              }
            />
            <Thickness
              label={ownWidth === undefined ? "Line thickness" : "Segment thickness"}
              max={24}
              value={ownWidth ?? line.stroke.widthPt}
              onChange={(widthPt) => update((l) => (segment === null || ownWidth === undefined ? { ...l, stroke: { ...l.stroke, widthPt } } : setSegmentWidth(l, segment, widthPt)))}
            />
          </LookRow>
          {segment !== null && (
            <label className="pf-check" title="Off, this segment is as thick as the whole line.">
              <input type="checkbox" checked={ownWidth !== undefined} onChange={(e) => update((l) => setSegmentWidth(l, segment, e.target.checked ? l.stroke.widthPt : undefined))} />
              This segment has its own thickness
            </label>
          )}
          <PatternPicker
            value={look.pattern}
            onChange={(pattern) => update((l) => (segment === null ? { ...l, stroke: { ...l.stroke, pattern } } : setSegmentPattern(l, segment, pattern)))}
          />
          {patternFields(look.pattern).map((field) =>
            field === "side" ? (
              <Field key={field} label={tuneLabel(look.pattern, field)}>
                <Segmented
                  label="Wavy side"
                  value={look.waveSide ?? "right"}
                  options={[
                    { value: "left", label: "Left", title: "Left of the direction the segment runs" },
                    { value: "right", label: "Right", title: "Right of the direction the segment runs" },
                  ]}
                  onChange={(waveSide) =>
                    update((l) =>
                      segment === null
                        ? { ...l, stroke: editStrokeTune(l.stroke, "side", waveSide) }
                        : editSegmentTune(l, segment, "side", waveSide)
                    )
                  }
                />
              </Field>
            ) : (
              <SizeRow
                key={field}
                name={tuneLabel(look.pattern, field)}
                label={tuneLabel(look.pattern, field)}
                value={tuneNumber(look, field)}
                min={25}
                top={300}
                step={5}
                unit="%"
                onChange={(value) =>
                  update((l) =>
                    segment === null
                      ? { ...l, stroke: editStrokeTune(l.stroke, field, value) }
                      : editSegmentTune(l, segment, field, value)
                  )
                }
              />
            )
          )}
          {line.points.length > 2 && (
            <Field label="Bends">
              <Segmented
                label="Bends"
                value={line.smooth ? "smooth" : "corners"}
                options={[
                  { value: "corners", label: "Corners" },
                  { value: "smooth", label: "Smooth" },
                ]}
                onChange={(v) =>
                  update((l) => {
                    if (v === "smooth") return { ...l, smooth: true };
                    const { smooth: _off, ...rest } = l;
                    return rest;
                  })
                }
              />
            </Field>
          )}
          <div className="pf-link">
            <FooterButton onClick={() => commands.splitSelection()}>Split</FooterButton>
            <FooterButton onClick={() => commands.rejoinSelection()} disabled={line.points.length < 3}>
              Rejoin
            </FooterButton>
            {line.points.length > 2 && (
              <>
                <button
                  type="button"
                  className="pf-icon-btn"
                  title="Previous segment"
                  aria-label="Previous segment"
                  disabled={segment === 0}
                  onClick={() => stepSegment(-1)}
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  className="pf-icon-btn"
                  title="Next segment"
                  aria-label="Next segment"
                  disabled={segment === line.points.length - 2}
                  onClick={() => stepSegment(1)}
                >
                  <ChevronDown size={16} />
                </button>
              </>
            )}
          </div>
          <OutlineRow
            value={line.outline}
            onChange={(outline) =>
              update((l) => {
                if (outline) return { ...l, outline };
                const { outline: _removed, ...rest } = l;
                return rest;
              })
            }
          />
        </Group>

        <Group name="line-endings" title="Endings">
          <EndingFields title="Start" value={line.start} onChange={(start) => update((l) => ({ ...l, start }))} />
          <EndingFields title="End" value={line.end} onChange={(end) => update((l) => ({ ...l, end }))} />
          {/* Mid: one marker at every split point. Offered once the line has a split. */}
          {line.points.length > 2 && (
            <EndingFields
              title="Mid"
              value={line.mid ?? { type: "none", sizePct: 100, filled: true }}
              onChange={(mid) =>
                update((l) => {
                  if (mid.type !== "none") return { ...l, mid };
                  const { mid: _removed, ...rest } = l;
                  return rest;
                })
              }
            />
          )}
        </Group>

        <p className="pf-summary">This line: {describeLength(lineLength(project, line)).replace(/^1 line · /, "")}</p>
      </div>
      <MarkFooter onUseAsDefault={onFrame ? undefined : useAsDefault} />
    </>
  );
}

/* ---------- text note ---------- */

export function TextInspector({ project, note }: { project: Project; note: TextMark }) {
  const linked = edits.findShot(project, note.shotId);
  const update = (recipe: (note: TextMark) => TextMark) =>
    apply(edits.updateMark(note.id, (m) => (m.kind === "text" ? recipe(m) : m)));

  const useAsDefault = commands.setSelectionAsDefault;

  return (
    <>
      <div className="pf-scroll pf-drawn">
        <Group name="note-text" title="Text">
          <LinkRow project={project} mark={note} />
          <label className="pf-check">
            <input type="checkbox" checked={note.show} onChange={(e) => update((n) => ({ ...n, show: e.target.checked }))} />
            Show the text
          </label>
          {note.show && (
            <>
              <LinkedOrCustom
                label="Text"
                linkedCaption={linked ? shotCaption(project, linked, note.own) : undefined}
                text={note.text}
                onChange={(text) =>
                  update((n) => {
                    const next = { ...n };
                    if (text === undefined) delete next.text;
                    else next.text = text;
                    return next;
                  })
                }
              />
              <TextStyleFields style={note.style} onChange={(patch) => update((n) => ({ ...n, style: { ...n.style, ...patch } }))} />
            </>
          )}
        </Group>
        <Group name="look" title="Look">
          <LookRow name="Text">
            <ColorField
              label="Text color"
              color={note.color ?? linked?.shot.color ?? "#111111"}
              follows={linked ? note.color === undefined : undefined}
              onChange={(color) => apply((p) => recolor(p, { kind: "mark", ids: [note.id] }, color))}
              onFollowChange={(follows) =>
                update((n) => {
                  if (!follows) return { ...n, color: linked?.shot.color ?? "#111111" };
                  const { color: _removed, ...rest } = n;
                  return rest;
                })
              }
            />
          </LookRow>
          <OutlineRow
            value={note.outline}
            onChange={(outline) =>
              update((n) => {
                if (outline) return { ...n, outline };
                const { outline: _removed, ...rest } = n;
                return rest;
              })
            }
          />
        </Group>
      </div>
      <MarkFooter onUseAsDefault={useAsDefault} />
    </>
  );
}

/** Marks with no form of their own yet. */
export function OtherMarkInspector({ mark }: { mark: Mark }) {
  return (
    <>
      <div className="pf-scroll">
        <p className="pf-empty">This {mark.kind} has no settings yet.</p>
      </div>
      <MarkFooter />
    </>
  );
}
