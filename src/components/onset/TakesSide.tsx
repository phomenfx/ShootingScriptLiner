/* The takes in their place beside the script, and the edge between them, which is dragged to size both. */
import { useLayoutEffect, useRef, useState } from "react";
import { MAX_TAKES_SHARE, MIN_TAKES_SHARE, panelSides } from "../../lib/panelLayout";
import { usePrefsStore } from "../../stores/prefsStore";
import { PanelResizer } from "../shell/PanelResizer";
import { TakePanel } from "./TakePanel";

export function TakesSide() {
  const { takesShare, swapSides } = usePrefsStore((s) => s.panels);
  const setTakesShare = usePrefsStore((s) => s.setTakesShare);
  const box = useRef<HTMLDivElement>(null);
  // How wide the takes and the script are together.
  const [both, setBoth] = useState(0);
  useLayoutEffect(() => {
    const body = box.current!.parentElement!;
    const watch = new ResizeObserver(() => setBoth(body.clientWidth));
    watch.observe(body);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="stage-page">
      <TakePanel />
      <PanelResizer
        label="the takes"
        side={panelSides(swapSides).left === "properties" ? "left" : "right"}
        widthPx={Math.round(both * takesShare)}
        min={Math.round(both * MIN_TAKES_SHARE)}
        max={Math.round(both * MAX_TAKES_SHARE)}
        onResize={(px) => both > 0 && setTakesShare(px / both)}
        onReset={() => setTakesShare()}
      />
    </div>
  );
}
