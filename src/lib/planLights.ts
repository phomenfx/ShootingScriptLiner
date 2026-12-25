/* Which drawing a light gets on a floor plan: the one picked for it, or else from what its model is called. */
import type { PlanInfo } from "../model/types";

export type LightLook = "head" | "panel" | "softbox" | "octabox" | "tube" | "flat" | "vflat" | "disc" | "sun" | "bulb" | "lantern";

/** The first that fits counts, so "daylight LED panel" is a panel and "HMI lamp" a lamp head. */
const WORDS: [LightLook, RegExp][] = [
  ["vflat", /\bv[- ]?flats?\b/],
  ["disc", /\b(reflectors?|dis[ck]s?|5[- ]?in[- ]?1)\b/],
  ["flat", /\b(flags?|floppy|cutter|neg|negative|solid|duvetyne|\w*bounce|bead ?board|foam ?core|flats?)\b/],
  ["tube", /\b(\w*tubes?|astera|titan|helios|quasar|fluorescents?)\b/],
  ["lantern", /\b(china ?balls?|lanterns?)\b/],
  ["octabox", /\bocta\w*\b/],
  ["softbox", /\b(soft ?box(es)?|chimera|book ?light)\b/],
  ["panel", /\b(\w*panels?|lite ?mat|light ?mat|kino|diva)\b/],
  ["head", /\b(fresnel|hmi|par|parcan|spot\w*|leko|source ?four|ellipsoidal)\b/],
  ["sun", /\b(sun|sunlight|sunshine|daylight)\b/],
  ["bulb", /\b(practicals?|\w*bulbs?|lamps?|candles?|chandelier|pendant|sconces?)\b/],
  ["panel", /\bleds?\b/],
];

/** The kinds of light to pick from, by the drawing each gets. */
export const LIGHT_TYPES = ["Lamp", "LED panel", "Tube", "Lantern", "Practical", "Sunlight", "Bounce", "Silver bounce", "Reflector", "Flag", "V-flat", "Black V-flat"] as const;

type LightInfo = Pick<PlanInfo, "light" | "models"> | undefined;

/** The words a light is drawn from. */
export const lightText = (plan: LightInfo): string | undefined => plan?.light ?? (plan?.models?.join(" ") || undefined);

/** The kind of light it is drawn as, picked or not. */
export function lightType(plan: LightInfo): (typeof LIGHT_TYPES)[number] {
  const text = lightText(plan);
  const faced = facedWith(text);
  switch (lightLook(text, true)) {
    case "panel":
      return "LED panel";
    case "tube":
      return "Tube";
    case "lantern":
      return "Lantern";
    case "bulb":
      return "Practical";
    case "sun":
      return "Sunlight";
    case "disc":
      return "Reflector";
    case "vflat":
      return faced === "black" ? "Black V-flat" : "V-flat";
    case "flat":
      return faced === "black" ? "Flag" : faced === "silver" ? "Silver bounce" : "Bounce";
    default:
      return "Lamp";
  }
}

/** What is written beside a light after its name: its model, or else its kind. */
export function lightCaption(plan: PlanInfo): string {
  const same = plan.light?.toLowerCase() === plan.label?.trim().toLowerCase();
  const kind = plan.models?.join(", ") || (plan.light === "Lamp" || same ? "" : plan.light);
  return [kind, plan.modifier && takesModifier(lightText(plan)) ? plan.modifier : ""].filter(Boolean).join(" + ");
}

/** Flags, bounces and reflectors are grip gear; the rest are lights. */
export const isGrip = (plan: LightInfo): boolean => ["flat", "vflat", "disc"].includes(lightLook(lightText(plan), true));

/** What can go on the front of a lamp. */
export const MODIFIERS = ["softbox", "octabox"] as const;
export type Modifier = (typeof MODIFIERS)[number];
/** Whether a softbox can go on it: on lamps, not on a flag or the sun. */
export const takesModifier = (type: string | undefined): boolean => ["head", "panel", "bulb"].includes(lightLook(type, true));

/**
 * How a light is drawn: as what is on it, or else by its type. A lamp head needs
 * its cone to be read as one, so without it, it is a bulb.
 */
export function lightLook(type: string | undefined, hasCone: boolean, modifier?: Modifier): LightLook {
  if (modifier && takesModifier(type)) return modifier;
  const text = type?.toLowerCase() ?? "";
  const look = text === "lamp" ? "head" : WORDS.find(([, words]) => words.test(text))?.[0] ?? "head";
  return look === "head" && !hasCone ? "bulb" : look;
}

/** Whether it has a front, so turning it shows even without a cone. */
export const hasFront = (look: LightLook): boolean => !["sun", "bulb", "lantern"].includes(look);

/** What a flag, bounce or reflector is faced with. */
export function facedWith(type: string | undefined): "white" | "silver" | "black" {
  const text = type?.toLowerCase() ?? "";
  return /\b(flags?|floppy|cutter|neg|negative|solid|duvetyne|black)\b/.test(text) ? "black" : /\bsilver\b/.test(text) ? "silver" : "white";
}
