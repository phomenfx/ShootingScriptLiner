/* Which of scenes, setups and shots a list shows. */
export type Level = "scenes" | "setups" | "shots";

export const LEVELS: { id: Level; label: string }[] = [
  { id: "scenes", label: "Scenes" },
  { id: "setups", label: "Setups" },
  { id: "shots", label: "Shots" },
];

export const ALL_LEVELS: Level[] = LEVELS.map(({ id }) => id);

/** Saved levels, in order. All of them when there are none to read. */
export function cleanLevels(raw: unknown): Level[] {
  const levels = ALL_LEVELS.filter((level) => Array.isArray(raw) && raw.includes(level));
  return levels.length > 0 ? levels : ALL_LEVELS;
}

/** "All", or what is shown: "Scenes, shots". */
export function levelsText(levels: Level[], hasSetups: boolean): string {
  if (levels.length === (hasSetups ? 3 : 2)) return "All";
  const text = LEVELS.filter(({ id }) => levels.includes(id)).map(({ label }) => label).join(", ");
  return text.charAt(0) + text.slice(1).toLowerCase();
}

/** What there is to show in a project that may not use setups: never nothing. */
export function usedLevels(levels: Level[], hasSetups: boolean): Level[] {
  const used = hasSetups ? levels : levels.filter((level) => level !== "setups");
  return used.length > 0 ? used : ["shots"];
}
