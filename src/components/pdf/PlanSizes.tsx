/* Lengths written beside the walls of a floor plan drawn to scale. */
import { useEffect, useRef, useState } from "react";
import { formatSize, parseSize } from "../../lib/planSizes";
import type { Point } from "../../lib/geometry";
import type { PlanScale } from "../../model/types";

export type SizeLabel = {
  id: string;
  from: Point;
  to: Point;
  /** How far beside the line between them it is written, in points. */
  aside: number;
  /** Shown however little room there is, in the selection's color. */
  strong?: boolean;
  /** Clicking it types a new length. */
  onPick?: () => void;
};

const HEIGHT_PX = 16;
/** Room for a number, which is all these labels hold. */
const widthOf = (text: string) => text.length * 6.2 + 8;

/** Where a label's middle is, in page pixels. */
function middle({ from, to, aside }: SizeLabel, k: number): Point {
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const out = aside + (Math.sign(aside) * (HEIGHT_PX / 2 + 5)) / k;
  return { x: ((from.x + to.x) / 2 - ((to.y - from.y) / d) * out) * k, y: ((from.y + to.y) / 2 + ((to.x - from.x) / d) * out) * k };
}

export function SizeLabels({ labels, scale, k }: { labels: SizeLabel[]; scale: PlanScale; k: number }) {
  return (
    <g className="plan-sizes" pointerEvents="none">
      {labels.map((label) => {
        const { from, to, strong, onPick } = label;
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const text = formatSize(length, scale);
        const width = widthOf(text);
        const half = (length * k) / 2;
        if (length < 0.5 || (!strong && half * 2 < width + 10)) return null;
        const c = middle(label, k);
        const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
        // Never upside down.
        const turn = angle > 90.01 ? angle - 180 : angle <= -89.99 ? angle + 180 : angle;
        return (
          <g key={label.id} className={strong ? "plan-size on" : "plan-size"} transform={`translate(${c.x} ${c.y}) rotate(${turn})`}>
            <path d={`M${-half} -4V4M${half} -4V4M${-half} 0H${half}`} />
            <g
              {...(onPick && {
                className: "plan-size-pick",
                pointerEvents: "all",
                onPointerDown: (e: React.PointerEvent) => {
                  e.stopPropagation();
                  e.preventDefault();
                },
                onClick: (e: React.MouseEvent) => {
                  e.stopPropagation();
                  onPick();
                },
                onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
              })}
            >
              {onPick && <title>Click to type a length</title>}
              <rect x={-width / 2} y={-HEIGHT_PX / 2} width={width} height={HEIGHT_PX} rx={3} />
              <text textAnchor="middle" dominantBaseline="central">
                {text}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** The box an item on the plan is named in, at the item. */
export function NameInput({ at, name, choices, onSet, onClose }: { at: Point; name: string; choices: string[]; onSet: (name: string) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => input.current?.select(), []);
  const finish = (keep: boolean) => {
    if (done.current) return;
    done.current = true;
    const typed = input.current?.value.trim() ?? "";
    if (keep && typed !== name) onSet(typed);
    onClose();
  };
  return (
    <>
      <input
        ref={input}
        className="plan-size-input plan-name-input"
        type="text"
        autoFocus
        aria-label="Name"
        placeholder="Name"
        list="plan-names"
        style={{ left: at.x, top: at.y }}
        defaultValue={name}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") finish(true);
          if (e.key === "Escape") finish(false);
        }}
        onBlur={() => finish(true)}
      />
      <datalist id="plan-names">
        {choices.map((choice) => (
          <option key={choice} value={choice} />
        ))}
      </datalist>
    </>
  );
}

/** The box a length is typed in, in place of its label. */
export function SizeInput({ label, scale, k, onSet, onClose }: { label: SizeLabel; scale: PlanScale; k: number; onSet: (pt: number) => void; onClose: () => void }) {
  const length = Math.hypot(label.to.x - label.from.x, label.to.y - label.from.y);
  const [text, setText] = useState(() => formatSize(length, scale));
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => input.current?.select(), []);
  const at = middle(label, k);
  const finish = (keep: boolean) => {
    if (done.current) return;
    const typed = text.trim();
    const pt = keep && typed !== formatSize(length, scale) ? parseSize(typed, scale) : undefined;
    if (pt === null) return setWrong(true);
    done.current = true;
    if (pt !== undefined) onSet(pt);
    onClose();
  };
  return (
    <input
      ref={input}
      className="plan-size-input"
      type="text"
      autoFocus
      aria-label="Length"
      aria-invalid={wrong}
      title={wrong ? (scale.unit === "ft" ? `Type a length like 10' 6" or 10.5` : "Type a length like 3.2 or 320 cm") : undefined}
      style={{ left: at.x, top: at.y }}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        setWrong(false);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      // Leaving with something that can't be read keeps the old length.
      onBlur={() => finish(parseSize(text, scale) !== null)}
    />
  );
}
