/* Which drawing a light gets on a floor plan, from what is typed as its type. */

export type LightLook = "head" | "panel" | "tube" | "bounce" | "flag" | "sun" | "bulb";

/** The first that fits counts, so "daylight LED panel" is a panel and "HMI lamp" a lamp head. */
const WORDS: [LightLook, RegExp][] = [
  ["flag", /\b(flags?|floppy|cutter|neg|negative|solid|duvetyne)\b/],
  ["bounce", /\b(\w*bounce|reflector|bead ?board|v-?flat)\b/],
  ["tube", /\b(\w*tubes?|astera|titan|helios|quasar|fluorescents?)\b/],
  ["panel", /\b(\w*panels?|soft ?box(es)?|lite ?mat|light ?mat|kino|diva|chimera|octa\w*|book ?light)\b/],
  ["head", /\b(fresnel|hmi|par|parcan|spot\w*|leko|source ?four|ellipsoidal)\b/],
  ["sun", /\b(sun|sunlight|sunshine|daylight)\b/],
  ["bulb", /\b(practicals?|\w*bulbs?|lamps?|china ?balls?|(paper )?lanterns?|candles?|chandelier|pendant|sconces?)\b/],
];

/** How a light is drawn. A lamp head needs its cone to be read as one, so without it, it is a bulb. */
export function lightLook(type: string | undefined, hasCone: boolean): LightLook {
  const text = type?.toLowerCase() ?? "";
  const look = WORDS.find(([, words]) => words.test(text))?.[0] ?? "head";
  return look === "head" && !hasCone ? "bulb" : look;
}

/** Whether it has a front, so turning it shows even without a cone. */
export const hasFront = (look: LightLook): boolean => look !== "sun" && look !== "bulb";
