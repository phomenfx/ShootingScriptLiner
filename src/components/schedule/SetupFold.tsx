/* Opens and folds a setup on the schedule, which holds its shots like a folder. */
import { ChevronDown, ChevronRight } from "lucide-react";

export function SetupFold({ name, folded, className, onFold }: { name: string; folded: boolean; className: string; onFold: (folded: boolean) => void }) {
  const Icon = folded ? ChevronRight : ChevronDown;
  const label = `${folded ? "Show" : "Hide"} the shots of setup ${name}`;
  return (
    <button type="button" className={className} title={label} aria-label={label} aria-expanded={!folded} onClick={(e) => (e.stopPropagation(), onFold(!folded))}>
      <Icon size={13} strokeWidth={1.75} />
    </button>
  );
}
