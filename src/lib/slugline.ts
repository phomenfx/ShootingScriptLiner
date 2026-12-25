const INDICATOR = /^(INT\.\/EXT\.|INT\.|EXT\.)\s*/i;

function canonicalIndicator(raw: string): string {
  const upper = raw.toUpperCase();
  if (upper === "INT./EXT." || upper === "INT." || upper === "EXT.") return upper;
  return raw.trim();
}

/** Split a saved heading into the three scene-name parts. Unmatched text stays in location. */
export function splitSlugline(slugline: string): {
  indicator: string;
  location: string;
  timeOfDay: string;
} {
  let rest = slugline.trim();
  let indicator = "";
  const lead = INDICATOR.exec(rest);
  if (lead?.[1]) {
    indicator = canonicalIndicator(lead[1]);
    rest = rest.slice(lead[0].length).trim();
  }
  let timeOfDay = "";
  const marker = " - ";
  const splitAt = rest.lastIndexOf(marker);
  if (splitAt >= 0) {
    const time = rest.slice(splitAt + marker.length).trim();
    const head = rest.slice(0, splitAt).trim();
    if (time) {
      timeOfDay = time;
      rest = head;
    }
  }
  return { indicator, location: rest, timeOfDay };
}
