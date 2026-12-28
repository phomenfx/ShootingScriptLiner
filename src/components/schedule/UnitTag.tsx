/* Says whether a row of the schedule is a scene, a setup or a shot, in its color. */
import type { CSSProperties } from "react";

const WORDS = { scene: "Scene", setup: "Setup", shot: "Shot" } as const;

export function UnitTag({ kind, color }: { kind: keyof typeof WORDS; color: string }) {
  return (
    <span className={`unit-tag of-${kind}`} style={{ "--tag": color } as CSSProperties}>
      {WORDS[kind]}
    </span>
  );
}
