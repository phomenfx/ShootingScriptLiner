/** Finding settings: every word typed has to be somewhere in a row, its section's title, or what else it is known by. */
import type { Row, Section } from "./fields";

export const wordsOf = (query: string): string[] => query.toLowerCase().split(/[\s,]+/).filter(Boolean);

/** Whether every word is in the text. */
export const has = (find: string[], ...text: (string | undefined)[]): boolean => {
  const all = text.join(" ").toLowerCase();
  return find.every((word) => all.includes(word));
};

/** Whether what a row says of itself is enough, without looking in its list. */
export const saysSo = (find: string[], section: Section, row: Row): boolean => has(find, section.title, section.intro, row.label, row.hint, row.help);

export const matches = (find: string[], section: Section, row: Row): boolean => has(find, section.title, section.intro, row.label, row.hint, row.help, ...(row.words ?? []));

/** The sections with what a search leaves of them. */
export const found = (sections: Section[], find: string[]): Section[] =>
  find.length === 0 ? sections : sections.map((section) => ({ ...section, rows: section.rows.filter((row) => matches(find, section, row)) })).filter((section) => section.rows.length > 0);
