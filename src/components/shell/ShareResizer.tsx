/* The edge between two parts that share their room, such as the takes and the script. Dragging it sizes both. */
import { MAX_SHARE, MIN_SHARE, type PanelSide, type Shared } from "../../lib/panelLayout";
import { usePrefsStore } from "../../stores/prefsStore";
import { PanelResizer } from "./PanelResizer";

export function ShareResizer({ part, label, side, bothPx }: { part: Shared; label: string; side: PanelSide; /** How much room there is for the two of them. */ bothPx: number }) {
  const share = usePrefsStore((s) => s.panels.share[part]);
  const setShare = usePrefsStore((s) => s.setShare);
  return (
    <PanelResizer
      label={label}
      side={side}
      widthPx={Math.round(bothPx * share)}
      min={Math.round(bothPx * MIN_SHARE)}
      max={Math.round(bothPx * MAX_SHARE)}
      onResize={(px) => bothPx > 0 && setShare(part, px / bothPx)}
      onReset={() => setShare(part)}
    />
  );
}
