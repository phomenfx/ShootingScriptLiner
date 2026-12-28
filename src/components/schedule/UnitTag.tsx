/* Says whether a row of the schedule is a setup or a shot, in its color. */
import type { CSSProperties } from "react";

export function UnitTag({ kind, color = "var(--color-text-dim)" }: { kind: "setup" | "shot"; color?: string }) {
  return (
    <span className={`unit-tag of-${kind}`} style={{ "--tag": color } as CSSProperties}>
      {kind === "setup" ? "Setup" : "Shot"}
    </span>
  );
}
