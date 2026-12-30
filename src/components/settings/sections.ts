/** Every section of Settings, in order. */
import type { Section } from "./fields";
import { columnsSection, coverageSection, daysSection, generalSection, shotsSection, suggestionsSection } from "./projectSections";
import { captionsSection, newMarksSection } from "./markSections";
import { aboutSection, appearanceSection, autosaveSection, mouseSection, pageSection, settingsFileSection, shortcutsSection } from "./preferenceSections";
import type { SettingsParts } from "./useSettingsParts";

export const settingsSections = (parts: SettingsParts): Section[] => [
  generalSection(parts),
  shotsSection(parts),
  daysSection(parts),
  columnsSection(parts),
  suggestionsSection(parts),
  coverageSection(parts),
  captionsSection(parts),
  newMarksSection(parts),
  appearanceSection(parts),
  pageSection(parts),
  mouseSection(parts),
  autosaveSection(parts),
  shortcutsSection(parts),
  settingsFileSection(),
  aboutSection(),
];
