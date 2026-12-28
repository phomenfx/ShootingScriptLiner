/* Opens and folds a scene or setup on the schedule, which hold what is in them like folders. */
import { ChevronDown, ChevronRight } from "lucide-react";

export function UnitFold({ name, folded, className, onFold }: { name: string; folded: boolean; className: string; onFold: (folded: boolean) => void }) {
  const Icon = folded ? ChevronRight : ChevronDown;
  const label = `${folded ? "Open" : "Fold"} ${name}`;
  return (
    <button type="button" className={className} title={label} aria-label={label} aria-expanded={!folded} onClick={(e) => (e.stopPropagation(), onFold(!folded))}>
      <Icon size={13} strokeWidth={1.75} />
    </button>
  );
}
