/** One setting: its label, a gray line on what it does, and its control. */
import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import type { Row } from "./fields";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

export function SetRow({ row, find, opened }: { row: Row; find: string[]; /** A folded list a search found something in. */ opened: boolean }) {
  const id = useId();
  const [open, setOpen] = useState<boolean | null>(null);
  const [helped, setHelped] = useState(false);
  const { label, hint, help, count } = row;
  const folds = count !== undefined;
  const shown = !folds || (open ?? opened);
  const control = shown && (
    <div className="set-control" role="group" aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined}>
      {row.control(id, find)}
    </div>
  );
  const says = hint && (
    <p className="set-hint" id={`${id}-hint`}>
      {hint}
    </p>
  );

  if (folds)
    return (
      <div className="set-fold">
        <button type="button" className="set-fold-head" aria-expanded={shown} onClick={() => setOpen(!shown)}>
          {shown ? <ChevronDown {...ICON} /> : <ChevronRight {...ICON} />}
          <span id={`${id}-label`}>
            {label}, <span className="set-count">{count}</span>
          </span>
        </button>
        {shown && says}
        {control}
      </div>
    );
  return (
    <div className={`set-row${row.stacked ? " set-row-stacked" : ""}`}>
      <div className="set-about-row">
        <span className="set-name">
          <label className="set-label" id={`${id}-label`} htmlFor={id}>
            {label}
          </label>
          {help && (
            <button type="button" className="set-help" aria-expanded={helped} aria-label={`More about ${label}`} title={helped ? "Less" : "More about this"} onClick={() => setHelped(!helped)}>
              ?
            </button>
          )}
        </span>
        {says}
        {help && helped && <p className="set-hint set-more">{help}</p>}
      </div>
      {control}
    </div>
  );
}
