import { fieldOn } from "../../model/shotFields";
import { revisionColor, revisionLabel } from "../../model/revisions";
import { useDroppable } from "@dnd-kit/core";
import { ArrowDown, Ban, Check, ChevronDown, ChevronRight, Circle, CircleDot, Eye, EyeOff, Flag, Hourglass, Pause, Plus, RotateCcw, Star, Trash2, X } from "lucide-react";
import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { fieldWithDivider } from "../../model/captions";
import { choiceLabel } from "../../model/registry";
import { useOptionList } from "../properties/ListFields";
import { sceneColor } from "../../model/colors";
import type { Outline } from "../../model/outline";
import type { ListedShot } from "../../model/shotList";
import type { Project, Scene, Shot } from "../../model/types";
import { UnitTag } from "../schedule/UnitTag";
import { Sorted, useRowDrag, type ListRow } from "./ListDrag";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

/* ---------- a value that turns into an input ---------- */

type InlineFieldProps = {
  value: string;
  /** Shown dim when the value is empty. */
  placeholder: string;
  label: string;
  editing: boolean;
  /** Scene headings edit with one click; shot fields with a double-click or F2. */
  startOn: "click" | "doubleClick";
  className?: string;
  /** Suggestions offered while typing. */
  suggestions?: string[];
  /** Wraps the shown value, for example "(Moving)". */
  format?: (value: string) => string;
  onStart: () => void;
  onCommit: (value: string) => void;
  /** Called when editing ends; `move` is set when Tab or Shift+Tab was pressed. */
  onEnd: (move?: 1 | -1) => void;
};

export function InlineField({
  value,
  placeholder,
  label,
  editing,
  startOn,
  className = "",
  suggestions,
  format,
  onStart,
  onCommit,
  onEnd,
}: InlineFieldProps) {
  const [draft, setDraft] = useState(value);
  const done = useRef(false);
  const [typed, setTyped] = useState("");
  const options = useOptionList({ label, options: suggestions ?? [], typed, chosen: value, onPick: (option) => finish(true, undefined, option) });

  useEffect(() => {
    if (editing) {
      setDraft(value);
      setTyped("");
      done.current = false;
    }
    // Only when editing starts; later changes to `value` must not reset the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const finish = (save: boolean, move?: 1 | -1, text = draft) => {
    if (done.current) return;
    done.current = true;
    if (save && text !== value) onCommit(text);
    options.show(false);
    onEnd(move);
  };

  if (!editing) {
    const start = (e: React.MouseEvent) => {
      e.stopPropagation();
      onStart();
    };
    return (
      <span
        className={`inline-value ${value ? "" : "inline-empty"} ${className}`}
        title={startOn === "click" ? `${label}: click to edit` : `${label}: double-click or F2 to edit`}
        onClick={startOn === "click" ? start : undefined}
        onDoubleClick={startOn === "doubleClick" ? start : undefined}
      >
        {value ? (format ? format(value) : value) : placeholder}
      </span>
    );
  }

  return (
    <span className={`inline-suggest ${className}`}>
      <input
        className={`inline-input ${className}`}
        {...options.inputProps}
        aria-label={label}
        autoFocus
        value={draft}
        size={Math.max(3, draft.length + 1)}
        onFocus={(e) => {
          e.currentTarget.select();
          options.show(true);
        }}
        onChange={(e) => {
          options.show(true);
          setDraft(e.target.value);
          setTyped(e.target.value);
        }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (options.onKeyDown(e)) return;
          if (e.key === "Enter") finish(true);
          else if (e.key === "Escape") finish(false);
          else if (e.key === "Tab") {
            e.preventDefault();
            finish(true, e.shiftKey ? -1 : 1);
          }
        }}
      />
      {options.list}
    </span>
  );
}

/** Which of a row's fields is being edited. Tab moves on, past fields that aren't `shown`. */
export function useRowEditing(fieldCount: number, shown: (index: number) => boolean = () => true) {
  const [editing, setEditing] = useState<number | null>(null);
  const end = (move?: 1 | -1) =>
    setEditing((current) => {
      if (current === null || !move) return null;
      let next = current + move;
      while (next >= 0 && next < fieldCount && !shown(next)) next += move;
      return next >= 0 && next < fieldCount ? next : null;
    });
  return { editing, setEditing, end };
}

export function IconButton({
  label,
  className = "",
  onClick,
  children,
}: {
  label: string;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`row-btn ${className}`}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {children}
    </button>
  );
}

/* ---------- shot row ---------- */

const STATUS_ICONS: Record<string, ReactNode> = {
  shot: <Check {...ICON} />,
  pickup: <RotateCcw {...ICON} />,
  cut: <Ban {...ICON} />,
};

const PRIORITY_ICONS: Record<string, ReactNode> = {
  must: <Star {...ICON} fill="currentColor" />,
  low: <ArrowDown {...ICON} />,
};

/** Statuses and priorities a project adds have no icon of their own, so what they are called picks one. */
function iconFor(name: string, other: ReactNode): ReactNode {
  if (/hold|wait|pause/i.test(name)) return <Pause {...ICON} />;
  if (/time|later/i.test(name)) return <Hourglass {...ICON} />;
  if (/drop|omit|skip/i.test(name)) return <X {...ICON} />;
  return other;
}

const INLINE_FIELDS = ["type", "subject", "additionalInfo"] as const;

export type ShotRowProps = {
  item: ListedShot;
  sceneId: string;
  /** The setup it is listed in. */
  setupId?: string;
  project: Project;
  selected: boolean;
  dragDisabled: boolean;
  /** The days it is on, beside the schedule. There it is dragged to a day. */
  days?: string;
  /** Has the eye that hides it on the script. */
  eye: boolean;
  onSelect: (keys?: { shift: boolean; toggle: boolean }) => void;
  onPatch: (patch: Partial<Shot>) => void;
  onCycleStatus: () => void;
  onCyclePriority: () => void;
};

export function ShotRow({
  item,
  sceneId,
  setupId,
  project,
  selected,
  dragDisabled,
  days,
  eye,
  onSelect,
  onPatch,
  onCycleStatus,
  onCyclePriority,
}: ShotRowProps) {
  const { shot, id } = item;
  const lists = project.settings.lists;
  const on = (id: string) => fieldOn(project, id);
  const { editing, setEditing, end } = useRowEditing(3, (i) => on(INLINE_FIELDS[i]!));
  const drag = useRowDrag({ type: "shot", id: shot.id, sceneId, setupId, label: `Shot ${id}`, toDay: days === undefined ? undefined : [shot.id], disabled: dragDisabled });
  const selectTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (selectTimer.current !== null) window.clearTimeout(selectTimer.current);
    },
    []
  );
  const onRowClick = (e: React.MouseEvent) => {
    const onField = (e.target as HTMLElement).closest(".inline-value");
    // Ctrl/Cmd-click adds or removes the shot; Shift-click selects a run.
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      onSelect({ shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey });
      return;
    }
    if (!onField) {
      onSelect();
      return;
    }
    if (e.detail > 1) {
      if (selectTimer.current !== null) window.clearTimeout(selectTimer.current);
      selectTimer.current = null;
      return;
    }
    if (selectTimer.current !== null) window.clearTimeout(selectTimer.current);
    selectTimer.current = window.setTimeout(() => {
      selectTimer.current = null;
      onSelect();
    }, 250);
  };
  const statusLabel = choiceLabel("status", shot.status, lists);
  const priorityLabel = choiceLabel("priority", shot.priority, lists);

  const field = (index: number, key: "type" | "subject" | "additionalInfo", label: string, placeholder: string) => (
    <InlineField
      value={shot[key] ?? ""}
      placeholder={placeholder}
      label={`${label} of shot ${id}`}
      editing={editing === index}
      startOn="doubleClick"
      className={`shot-${key}`}
      format={key === "additionalInfo" ? (v) => fieldWithDivider(project, "additionalInfo", v) : undefined}
      onStart={() => setEditing(index)}
      onCommit={(value) => onPatch({ [key]: value || undefined })}
      onEnd={end}
    />
  );

  return (
    <div
      ref={drag.ref}
      style={drag.style}
      role="row"
      tabIndex={0}
      aria-selected={selected}
      data-shot-id={shot.id}
      className={[
        "shot-row",
        selected ? "selected" : "",
        shot.status === "cut" ? "is-cut" : "",
        shot.visible ? "" : "is-hidden",
        drag.dragging ? "is-dragging" : "",
        drag.over ? "drop-above" : "",
      ].join(" ")}
      onPointerDown={drag.onPointerDown}
      onClick={onRowClick}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "F2") {
          e.preventDefault();
          const first = INLINE_FIELDS.findIndex(on);
          if (first >= 0) setEditing(first);
        } else if (e.key === "Enter") onSelect();
      }}
    >
      {drag.grip}
      <span className="shot-dot" style={{ background: shot.color }} />
      <span className="shot-id">{id}</span>
      {shot.revision && project.settings.revisions?.enabled && (
        <span className="revision-chip" style={{ background: revisionColor(shot.revision) }} title={`Changed in the ${revisionLabel(shot.revision)} revision`} />
      )}
      <span className="shot-fields">
        {on("type") && field(0, "type", "Shot type", "Type")}
        {on("subject") && field(1, "subject", "Subject", "Subject")}
        {on("additionalInfo") && field(2, "additionalInfo", "Additional info", "Info")}
      </span>
      {on("status") && (
        <IconButton
          label={`Status: ${statusLabel}. Click to change.`}
          className={`slot status-${shot.status} ${shot.status === "planned" ? "slot-empty" : ""}`}
          onClick={onCycleStatus}
        >
          {STATUS_ICONS[shot.status] ??
            (shot.status === "planned" ? <Circle {...ICON} /> : iconFor(statusLabel, <CircleDot {...ICON} />))}
        </IconButton>
      )}
      {on("priority") && (
        <IconButton
          label={`Priority: ${priorityLabel}. Click to change.`}
          className={`slot priority-${shot.priority} ${shot.priority === "nice" ? "slot-empty" : ""}`}
          onClick={onCyclePriority}
        >
          {PRIORITY_ICONS[shot.priority] ??
            (shot.priority === "nice" ? <Star {...ICON} /> : iconFor(priorityLabel, <Flag {...ICON} />))}
        </IconButton>
      )}
      {days && <span className="row-days">{days}</span>}
      {eye && (
        <IconButton
          label={shot.visible ? `Hide shot ${id} on the script` : `Show shot ${id} on the script`}
          className={shot.visible ? "eye" : "eye eye-off"}
          onClick={() => onPatch({ visible: !shot.visible })}
        >
          {shot.visible ? <Eye {...ICON} /> : <EyeOff {...ICON} />}
        </IconButton>
      )}
    </div>
  );
}

/**
 * What is in a scene, on its own: the lists it sorts in draw every row again
 * whenever they are drawn, which dragging a scene, for one, must not cause.
 */
export const SceneShots = memo(function SceneShots({ sceneId, empty, children }: { sceneId: string; empty?: boolean; children: ReactNode }) {
  const id = `scene-drop-${sceneId}`;
  const drop = useDroppable({ id, data: { type: "scene-drop", id, sceneId, label: "" } satisfies ListRow });
  return (
    <div ref={drop.setNodeRef} className={`scene-shots ${drop.isOver ? "is-over" : ""}`}>
      {children}
      {empty && <p className="scene-empty">No shots yet</p>}
    </div>
  );
});

/** Shots that are in the same setup, or in none. */
export const ShotGroup = memo(function ShotGroup({ shots, children }: { shots: ListedShot[]; children: ReactNode }) {
  return <Sorted ids={shots.map((item) => item.shot.id)}>{children}</Sorted>;
});

/* ---------- scene row with its shots ---------- */

const INDICATORS = ["INT.", "EXT.", "INT./EXT."];
const TIMES = ["DAY", "NIGHT", "DAWN", "DUSK", "MORNING", "EVENING", "LATER", "CONTINUOUS"];

export type SceneBlockProps = {
  listed: Outline;
  project: Project;
  collapsed: boolean;
  /** Scenes are listed alone, so it doesn't open. */
  fixed: boolean;
  selected: boolean;
  dragDisabled: boolean;
  onSelect: () => void;
  onToggleCollapsed: () => void;
  onHeading: (patch: Partial<Scene["heading"]>) => void;
  onToggleVisible: () => void;
  onDelete: () => void;
  /** What its + adds: a setup on the Setups tab, where it always shows, and a shot elsewhere, when pointed at. */
  adds: "setup" | "shot";
  onAdd: () => void;
  days?: string;
  eye: boolean;
  children: ReactNode;
};

export function SceneBlock({
  listed,
  project,
  collapsed: folded,
  fixed,
  selected,
  dragDisabled,
  onSelect,
  onToggleCollapsed,
  onHeading,
  onToggleVisible,
  onDelete,
  adds,
  onAdd,
  days,
  eye,
  children,
}: SceneBlockProps) {
  const { scene, shots, setups, number } = listed;
  const isEmpty = shots.length + setups.length === 0;
  const collapsed = folded || fixed;
  const { editing, setEditing, end } = useRowEditing(3);
  const drag = useRowDrag({ type: "scene", id: scene.id, sceneId: scene.id, label: `Scene ${number}`, toDay: days === undefined ? undefined : listed.items, disabled: dragDisabled });

  const field = (index: number, key: keyof Scene["heading"], label: string, placeholder: string, suggestions?: string[]) => (
    <InlineField
      value={scene.heading[key]}
      placeholder={placeholder}
      label={`${label} of scene ${number}`}
      editing={editing === index}
      startOn="click"
      className={`scene-${key}`}
      suggestions={suggestions}
      onStart={() => setEditing(index)}
      onCommit={(value) => onHeading({ [key]: value.trim() })}
      onEnd={end}
    />
  );

  return (
    <div
      ref={drag.ref}
      style={{ ...drag.style, "--unit": sceneColor(project, scene) } as CSSProperties}
      className={`scene-block ${drag.dragging ? "is-dragging" : ""} ${scene.visible ? "" : "is-hidden"}`}
    >
      <div
        role="row"
        tabIndex={0}
        aria-selected={selected}
        className={`scene-row ${selected ? "selected" : ""}`}
        data-scene-id={scene.id}
        onPointerDown={drag.onPointerDown}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "F2") {
            e.preventDefault();
            setEditing(1);
          } else if (e.key === "Enter") onSelect();
        }}
      >
        {!fixed && (
          <IconButton label={collapsed ? `Expand scene ${number}` : `Collapse scene ${number}`} onClick={onToggleCollapsed}>
            {collapsed ? <ChevronRight {...ICON} /> : <ChevronDown {...ICON} />}
          </IconButton>
        )}
        {drag.grip}
        <UnitTag kind="scene" color={sceneColor(project, scene)} />
        <span className="scene-number">{number}</span>
        <span className="scene-heading">
          {field(0, "indicator", "INT/EXT", "INT.", INDICATORS)}
          {field(1, "location", "Location", "LOCATION")}
          <span className="scene-dash">-</span>
          {field(2, "time", "Time of day", "TIME", TIMES)}
        </span>
        {collapsed && shots.length > 0 && <span className="scene-count">{shots.length}</span>}
        <IconButton label={`Delete scene ${number}`} className="on-hover danger" onClick={onDelete}>
          <Trash2 {...ICON} />
        </IconButton>
        <IconButton label={`Add a ${adds} to scene ${number}`} className={adds === "setup" ? "" : "on-hover"} onClick={onAdd}>
          <Plus {...ICON} />
        </IconButton>
        {days && (collapsed || isEmpty) && <span className="row-days">{days}</span>}
        {eye && (
          <IconButton
            label={scene.visible ? `Hide scene ${number} on the script` : `Show scene ${number} on the script`}
            className={scene.visible ? "eye" : "eye eye-off"}
            onClick={onToggleVisible}
          >
            {scene.visible ? <Eye {...ICON} /> : <EyeOff {...ICON} />}
          </IconButton>
        )}
      </div>
      {!collapsed && (
        <SceneShots sceneId={scene.id} empty={isEmpty}>
          {children}
        </SceneShots>
      )}
    </div>
  );
}
