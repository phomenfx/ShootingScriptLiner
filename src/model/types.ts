import type { SceneExtras, ShotExtras } from "./shotFields";
import type { PdfExportOptions } from "./pdfOptions";
import type { SheetPdfOptions } from "./sheetPdf";
import type { ShotListPdfOptions } from "./shotListPdf";

/**
 * Project data, version 2. This is both the save format and what the stores hold.
 * A project with setups is saved as version 3, and one with shooting days as
 * version 4, so an app that doesn't know them refuses the file instead of
 * dropping them.
 *
 * Rules:
 * - Every position and size is in PDF points from the top-left corner of the
 *   page as displayed (after page rotation). Y grows downward.
 * - A value is stored only when it overrides something. A missing value means "follow".
 * - Nothing that can be worked out is stored: list position is the order, shot IDs
 *   (1A, 1B) and sluglines are built on demand.
 * - Choice fields hold short keys (see `registry.ts`). Unknown keys are kept as they are.
 */

export type Point = { x: number; y: number };

/** corner: sharp. smooth: its two handles stay in line. free: each handle on its own. auto: curves by itself. */
export type PathPointKind = "corner" | "smooth" | "free" | "auto";
/** A point of a drawn path. Handles are positions, like the point itself, and only smooth and free points store them. */
export type PathPoint = Point & { kind?: PathPointKind; in?: Point; out?: Point };

export type TextAlign = "left" | "center" | "right";

/** One page of the script as displayed. */
export type ScriptPage = { widthPt: number; heightPt: number; rotation: number };

/**
 * Which script PDF the marks were drawn on. `pageCount` 0 and an empty
 * fingerprint mean the PDF has not been seen yet (only its name is known).
 */
export type ScriptInfo = {
  fileName: string;
  pageCount: number;
  pages: ScriptPage[];
  /** SHA-256 of the PDF file, lowercase hex. */
  fingerprint: string;
};

/* ---------- Scenes and shots ---------- */

export type SceneHeading = { indicator: string; location: string; time: string };

export type CameraRow = { name: string; lenses: string[] };

/** Scene values that its shots inherit until they override them. */
export type SceneDefaults = {
  /** Camera moves: dolly in, pan, handheld push… */
  movement: string[];
  /** Camera system or support: sticks, Steadicam, gimbal… */
  system: string[];
  cameras: CameraRow[];
  audio: string[];
  fps?: string;
  sync?: string;
} & SceneExtras;

/** The values a setup gives its shots. Only those it sets: a missing one follows the scene. */
export type SetupDefaults = Partial<SceneDefaults>;

/** One camera and lighting position that shots of a scene share. */
export type Setup = {
  id: string;
  name: string;
  description?: string;
  /** Missing: its scene's color. */
  color?: string;
  /** Time for the whole setup. It counts once, in place of its shots' estimates. */
  minutes?: number;
  defaults: SetupDefaults;
  /** What is drawn for this setup only. Missing until something is. */
  plan?: Sheet;
  /** The room whose shared items show on the plan too. Missing: the plan is all its own. */
  roomId?: string;
  /** Items of the room that don't show in this setup. */
  hidden?: string[];
};

/** A place several setups can be in, of any scene. What is drawn in it shows in each of them. */
export type Room = { id: string; name: string; sheet: Sheet };

/** A blank page to draw on, apart from the script. Its marks are all on page 1 and link to no shot. */
export type Sheet = {
  widthPt: number;
  heightPt: number;
  marks: Mark[];
  guides?: GuideLine[];
  /** Floor plans drawn to scale: how many points of page one foot or meter takes. */
  scale?: PlanScale;
};

export type PlanScale = { unit: "ft" | "m"; pt: number };

/** A storyboard page. */
export type Board = { id: string; name: string; sheet: Sheet };

/** One storyboard frame. Every frame is as big as the project's frame shape says. */
export type Frame = {
  id: string;
  /** The shot it draws. Missing: not linked. */
  shotId?: string;
  /** What happens in it. Missing: what the shot says. */
  caption?: string;
  marks: Mark[];
  guides?: GuideLine[];
};

/**
 * Setup or scene values a shot overrides. A field that is present is unlocked, even when
 * empty (an empty list means "deliberately none"). A missing field inherits.
 */
export type ShotOwn = {
  indicator?: string;
  location?: string;
  time?: string;
  movement?: string[];
  system?: string[];
  cameras?: CameraRow[];
  audio?: string[];
  fps?: string;
  sync?: string;
} & SceneExtras;

/**
 * Shot values a line or note replaces. A field that is present is unlocked,
 * even when empty. A missing field follows the shot.
 */
export type MarkOwn = {
  type?: string;
  angle?: string;
  subject?: string;
  cast?: string[];
  tags?: string[];
  additionalInfo?: string;
  notes?: string;
  /** Printed in place of the setup's name. */
  setup?: string;
  indicator?: string;
  location?: string;
  time?: string;
  movement?: string[];
  system?: string[];
  cameras?: CameraRow[];
  audio?: string[];
  fps?: string;
  sync?: string;
  /** Printed in place of its day's date. YYYY-MM-DD */
  date?: string;
  /**
   * This line's or note's own caption checkboxes, where they differ from its
   * shot's (same keys as Shot.print). The shot's form sets the default.
   */
  print?: Record<string, boolean>;
} & SceneExtras & ShotExtras;

export type Shot = {
  id: string;
  /** Typed number within its scene (C, or 3). Without one it counts on from the shot before. */
  number?: string;
  /** Script revision this shot (or its lines) last changed in, when revisions are tracked. */
  revision?: string;
  color: string;
  /** Its color is its setup's, or its scene's when it has none. `color` is kept the same as that. */
  followsColor?: true;
  visible: boolean;
  type?: string;
  angle?: string;
  subject?: string;
  cast?: string[];
  tags?: string[];
  additionalInfo?: string;
  /** Registry key: planned, shot, pickup, cut, or custom. */
  status: string;
  /** Registry key: must, nice, low, or custom. */
  priority: string;
  /** Its setup, one of its scene's. */
  setupId?: string;
  /** Which of the setup's cameras it films with, counting from 0. Missing means all of them. */
  setupCamera?: number;
  estimatedMinutes?: number;
  notes?: string;
  /** Per-shot print checkboxes that differ from the project caption settings. */
  print?: Record<string, boolean>;
  own?: ShotOwn;
  /** What it was filmed with, where that isn't as planned. */
  onSet?: OnSetValues;
  /** Added on set. Nobody planned it, so what is typed there is its plan. */
  unplanned?: true;
  /** Values of the project's own columns, by column id. */
  custom?: Record<string, string>;
} & ShotExtras;

export type Scene = {
  id: string;
  /** Typed scene number (12, 5A). Without one it counts on from the scene before. */
  number?: string;
  visible: boolean;
  heading: SceneHeading;
  /** Its setups and shots have it until they get their own. Missing until the first edit: the default color. */
  color?: string;
  defaults: SceneDefaults;
  /** Its setups, in script order. */
  setups?: Setup[];
  /** Its storyboard frames, in their own order. */
  frames?: Frame[];
  shots: Shot[];
};

/* ---------- Schedule ---------- */

/** Time on a day that isn't a shot: lunch, a company move, a rehearsal. */
export type TimeBlock = { id: string; reason: string; minutes: number };

/** What is on a day: a shot, a setup or scene that has no shots yet, or a time block. `withScene` when its scene was put there as one, which shows it in the scene's row. What is on the schedule again, such as a pickup, has an `id` of its own there; one of them never does. It takes as long as the first time unless it has its own `minutes`. */
export type DayItem = (({ shotId: string } | { setupId: string } | { sceneId: string }) & { withScene?: true; id?: string; minutes?: number }) | TimeBlock;

/** What a day says of someone in the cast. Who is in its shots is needed without being listed. */
export type DayCast = {
  name: string;
  /** As "07:30". Missing: when the day starts. */
  call?: string;
  /** Added or left out by hand. Missing: needed when a shot of the day has them. */
  on?: boolean;
};

/** One shooting day. */
export type ShootDay = {
  id: string;
  /** YYYY-MM-DD, or other text an older project had. Missing: not decided yet. */
  date?: string;
  /** When it starts, as "07:30". Missing: DAY_START. */
  call?: string;
  cast?: DayCast[];
  notes?: string;
  /** In the order they are shot. */
  items: DayItem[];
};

/* ---------- On set ---------- */

/** What a shot is filmed with. A field that is present replaces the planned one, even when empty. */
export type OnSetValues = Omit<MarkOwn, "print" | "date" | "setup" | "tags" | "indicator" | "location" | "time"> & {
  /** What has to match in the scene's other shots. */
  continuity?: string;
};

export type TakeCamera = CameraRow & { roll?: string; clip?: string };

/** One recording: a take of a shot, or sound with no picture. What isn't known is left out. */
export type Take = {
  id: string;
  /** Missing: sound with no picture. */
  shotId?: string;
  /** The number of its scene when it was recorded. */
  scene?: string;
  /** What was on the slate: the shot's number then, or what the sound is of. */
  name: string;
  number?: number;
  /** The shooting day it was recorded on, and its date, which stays when the day changes. */
  dayId?: string;
  date?: string;
  /** best, good, okay or bad. */
  rating?: string;
  issues?: string[];
  note?: string;
  seconds?: number;
  cameras: TakeCamera[];
  soundRoll?: string;
  soundFile?: string;
  /** The shot's values when it was made. */
  values: OnSetValues;
};

/* ---------- Marks ---------- */

export type Outline = { color: string; widthPt: number };

export type Ending = {
  /** Registry key: none, square, circle, diamond, arrow, … */
  type: string;
  /** 100 = normal. */
  sizePct: number;
  filled: boolean;
};

/** Which side the wavy strand sits on, looking along the segment. Right is the usual side. */
export type WaveSide = "left" | "right";

/**
 * Optional pattern adjustments. 100, or a missing value, is the normal size.
 * A segment stores one only when that segment differs from the line.
 */
export type PatternTune = {
  /**
   * Older overall scale. A dash, gap, wavelength, or amplitude uses this
   * only when that pattern has no value of its own.
   */
  patternSizePct?: number;
  /** Dash or dot length, or the wavelength of a wave or zigzag. */
  lengthPct?: number;
  /** Space between dashes, dots, parallel strands, or hash ticks. */
  gapPct?: number;
  /** Height of a wave or zigzag. */
  amplitudePct?: number;
  waveSide?: WaveSide;
};

export type Stroke = PatternTune & {
  /** Registry key: straight, dotted, wavy, … */
  pattern: string;
  widthPt: number;
};

/** What one segment overrides. Anything missing follows the line's stroke. */
export type SegmentStyle = PatternTune & {
  pattern?: string;
  widthPt?: number;
};

export type TextStyle = {
  font: string;
  sizePt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
};

export type Caption = TextStyle & {
  show: boolean;
  /** Present only when the caption is Custom. Otherwise it is built from the shot. */
  text?: string;
  /** Present only when the caption was moved. Offset of its origin from the first point. */
  offset?: Point;
  /** Wrap width. Missing hugs the text on one line. */
  widthPt?: number;
  minHeightPt?: number;
  outline?: Outline;
};

/** Placement of the "(cont.)" caption. Every field falls back to the project setting. */
export type ContCaption = {
  offsetXPt?: number;
  gapPt?: number;
  widthPt?: number;
  minHeightPt?: number;
  align?: TextAlign;
};

type MarginContinuation = "top" | "bottom";

type MarkBase = {
  id: string;
  /** 1-based page number. */
  page: number;
  /** Present only when the mark is linked to a shot. */
  shotId?: string;
  /** Locked in place: can be selected and edited, but not dragged on the page. */
  locked?: boolean;
  /** Front and back order: above 0 is in front of the usual order, below 0 behind it. */
  level?: number;
  /** Floor plans: the room's item this is one setup's own version of. */
  from?: string;
};

/** A guide line dragged out of a ruler. Never printed. Axis x is a vertical line. */
export type GuideLine = {
  id: string;
  axis: "x" | "y";
  /** Points from the page's left or top edge. */
  at: number;
  /** Missing means every page. */
  page?: number;
};

export type LineMark = MarkBase & {
  kind: "line";
  /** Two or more points. */
  points: Point[];
  /** Present only when the line has its own color. Otherwise the shot's color. */
  color?: string;
  stroke: Stroke;
  /** One entry per segment between points. Missing or null follows `stroke`. */
  segments?: (SegmentStyle | null)[];
  start: Ending;
  end: Ending;
  /** Drawn at every split point, pointing the way the line runs. Missing means none. */
  mid?: Ending;
  /** Bends are smooth curves through the points instead of corners. */
  smooth?: boolean;
  outline?: Outline;
  caption: Caption;
  contCaption?: ContCaption;
  marginContinuation?: MarginContinuation;
  /** Present only for shot fields this line replaces. */
  own?: MarkOwn;
};

export type TextMark = MarkBase & {
  kind: "text";
  /** Left edge and first baseline. */
  x: number;
  y: number;
  show: boolean;
  /** Present only when the note is Custom. Otherwise it shows the linked shot's text. */
  text?: string;
  /** Present only when the note has its own color. Otherwise the shot's color. */
  color?: string;
  style: TextStyle;
  widthPt?: number;
  minHeightPt?: number;
  outline?: Outline;
  /** Present only for shot fields this note replaces. */
  own?: MarkOwn;
};

/** A place an item goes to: its middle there, and which way it faces when that isn't as before. */
export type Stop = Point & { rotation?: number };

export type PlanTextStyle = Partial<Omit<TextStyle, "align">> & { outline?: Outline };

/** What a floor plan item can look like. */
export type PlanStyle = Partial<Pick<ShapeMark, "stroke" | "fill" | "outline"> & Pick<PlanInfo, "textColor" | "textStyle" | "coneOpacityPct">>;
/** What new items of a kind start with. */
export type PlanDefaults = PlanStyle & Pick<ShapeMark, "color"> & Pick<PlanInfo, "noFill" | "sides">;

/**
 * What a floor plan item has besides its box. Cameras and lights face the top
 * of their box. Walls, doors, windows, moves and 180° lines run along the
 * middle of theirs, from the left end to the right.
 */
export type PlanInfo = {
  /** A camera's letter, an actor's name, or what a light or piece of furniture is. */
  label?: string;
  notes?: string;
  /** What a camera sees, or where a light falls: degrees across, how far it reaches, and how wide it starts. */
  cone?: { angle: number; length: number; base: number };
  /** How a light falls. Missing: a cone. */
  beam?: "circle" | "none";
  /** Lights falling in a circle: how far they reach. */
  radius?: number;
  /** The cone or circle is left unfilled. */
  noFill?: boolean;
  /** Lines along the cone's two sides, open at both ends, or around the circle. */
  sides?: boolean;
  /** How solid the cone or circle is. Missing: the usual. */
  coneOpacityPct?: number;
  /** What is written beside or on it, when that isn't as usual. */
  caption?: { hide?: true; text?: string; offset?: Point };
  /** How that is written, and its color. Missing ones are the usual for its kind. */
  textStyle?: PlanTextStyle;
  textColor?: string;
  /** The kind of light it is drawn as: one of LIGHT_TYPES (lib/planLights.ts). Missing: goes by its model. */
  light?: string;
  /** What a light is, for the gear list: "1.2K HMI". */
  models?: string[];
  /** What is on the front of a light. */
  modifier?: "softbox" | "octabox";
  /** Cameras, actors, lights and furniture: where they go next, in order. Their first position is the box. */
  stops?: Stop[];
  /** Movement arrows: ids of the items their ends stay at. An end without one is where it was drawn. */
  ties?: { from?: string; to?: string };
  /** 180° lines: the names of the actors it runs between. Without both on the plan it stays where it was drawn. */
  between?: [string, string];
  /** Furniture: an oval in its box, for a round table. */
  round?: boolean;
  /** Doors open to the other side; 180° lines keep cameras on the other side. */
  flip?: boolean;
};

export type ShapeMark = MarkBase & {
  kind: "shape";
  /** Registry key: rectangle, ellipse, highlight, polygon, star, bracket, stamp, or a floor plan item (lib/planItems.ts). */
  shape: string;
  /** Box before rotation. */
  x: number;
  y: number;
  widthPt: number;
  heightPt: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** Polygons. */
  sides?: number;
  /** Stars. */
  points?: number;
  innerDepthPct?: number;
  /** Ending stamps: which ending to draw. */
  stamp?: string;
  /**
   * Pen paths: points (and their handles) as fractions of the box (0–1, before
   * rotation), so moving, resizing and rotating the box carries them along.
   * `smooth` makes points with no kind of their own auto instead of corners.
   */
  path?: { points: PathPoint[]; closed: boolean; smooth?: boolean };
  color?: string;
  stroke?: Stroke;
  fill?: { color?: string; opacityPct: number };
  outline?: Outline;
  plan?: PlanInfo;
};

export type ImageMark = {
  id: string;
  kind: "image";
  page: number;
  /** Front and back order, as for the other marks. */
  level?: number;
  /** Top-left corner. */
  x: number;
  y: number;
  /** Height follows the image's proportions. */
  widthPt: number;
  assetId: string;
  /** The page's own picture, under everything drawn: covers the page, or shows whole in it. It is not picked by clicking. */
  picture?: "fill" | "fit";
  /** Locked in place: can be selected and edited, but not dragged on the page. */
  locked?: boolean;
  /** Floor plans: the room's item this is one setup's own version of. */
  from?: string;
};

export type Mark = LineMark | TextMark | ShapeMark | ImageMark;

/** An image file stored under `assets/` in the project ZIP. */
export type Asset = {
  id: string;
  name: string;
  type: "image/jpeg" | "image/png";
  widthPx: number;
  heightPx: number;
};

/* ---------- Settings ---------- */

/** One entry of a choice list (status, tags, …). Custom keys start with `custom:`. */
export type ListEntry = { key: string; label: string; icon?: string; color?: string };

/**
 * How a caption field joins the piece before it.
 * Wrapping kinds (parentheses, brackets, braces, quotes) also surround the field.
 * Custom uses `dividerText`, where … stands for the field's value.
 */
export type CaptionDivider =
  | "space"
  | "none"
  | "hyphen"
  | "spacedHyphen"
  | "comma"
  | "slash"
  | "dot"
  | "parens"
  | "brackets"
  | "braces"
  | "quotes"
  | "custom";

export type CaptionField = {
  id: string;
  print: boolean;
  /** Missing means the usual one for this field: a hyphen for shot type, parentheses for additional info, a space otherwise. */
  divider?: CaptionDivider;
  /** Used when `divider` is custom. `…` is replaced by the field's text, so ` (…)` surrounds it. */
  dividerText?: string;
};

export type LineDefaults = {
  stroke: Stroke;
  start: Ending;
  end: Ending;
  caption: TextStyle;
  outline?: Outline;
  captionOutline?: Outline;
};

export type ShapeDefaults = {
  shape: string;
  /** Color new highlights start with. */
  highlightColor?: string;
  stroke?: Stroke;
  fill?: { opacityPct: number };
  outline?: Outline;
};

export type TextDefaults = {
  color: string;
  style: TextStyle;
  outline?: Outline;
};

/** What a project's own column holds. */
export type CustomFieldKind = "text" | "number" | "checkbox" | "choice";

/** A column the project adds itself. Its id starts with "custom:". */
export type CustomField = {
  id: string;
  label: string;
  kind: CustomFieldKind;
  /** The list to pick from, for a column of choices. */
  choices?: string[];
};

export type ShootDayDefaults = {
  /** When new days start, as "07:30". */
  call?: string;
  /** When Lunch goes on a day, as "12:30", and how long it is. */
  lunchAt?: string;
  lunchMinutes?: number;
  /** The words for best, good, okay and bad. */
  ratings?: Partial<Record<string, string>>;
};

export type ProjectSettings = {
  general: {
    shotIdStyle: "letter" | "decimal";
    additionalInfoStyle: "parens" | "hyphen";
    newShotColor: string;
    newShotPriority: string;
    /** Times of day as 14:30. Unset: 2:30 PM. */
    clock?: "24";
    /** Status key new shots start with (planned unless changed). */
    newShotStatus?: string;
  };
  captions: {
    /** Print order and default inclusion. */
    fields: CaptionField[];
    offsetAcrossPt: number;
    offsetAbovePt: number;
    contGapPt: number;
    /** Excel-style date codes. */
    dateFormat: string;
    /** For fields the captions don't print by themselves, when a shot turns one on. Unset: each field's usual one. */
    defaultDivider?: CaptionDivider;
  };
  markDefaults: {
    line: LineDefaults;
    shape: ShapeDefaults;
    text: TextDefaults;
    /** Floor plan items, by kind. */
    plan?: Record<string, PlanDefaults>;
  };
  drawing: {
    /** 0 is off. */
    angleSnapDegrees: number;
    firstPageAlone: boolean;
    /** A new line copies the previous line's style instead of the defaults. */
    newLineCopiesPrevious: boolean;
  };
  /** Per-project choice lists. `tags` is the project tag list. */
  lists: Record<string, ListEntry[]>;
  /** How shooting days start (Settings > Shoot days). What is missing uses the app's own. */
  days?: ShootDayDefaults;
  /** The profile last used in this project, by name. */
  profile?: string;
  /** Remembered shot-list import column mapping: source header to field. */
  importMapping?: Record<string, string>;
  /** Script revision tracking (off unless turned on). */
  revisions?: { enabled: boolean; current: string };
  /** Suggestion lists for shot fields (shot type, cast, movement…). Missing ones use my defaults. */
  suggestions?: Partial<Record<string, string[]>>;
  /** Fields turned off for this project (Settings > Columns), by table column. */
  fieldsOff?: string[];
  /** Columns added to this project (Settings > Columns). */
  customFields?: CustomField[];
  /** Storyboards: the shape of the frames, and what is written under them. Missing ones use the defaults. */
  storyboard?: { shape?: string; fields?: string[] };
  /** Choices of the export dialogs, saved with the project. */
  exportChoices?: { linedPdf?: PdfExportOptions; shotListPdf?: ShotListPdfOptions; sheetPdf?: SheetPdfOptions };
};

export type Project = {
  version: 2;
  /**
   * Changes inside version 2. 1: System and Movement are separate fields (before,
   * "movement" held System/Movement, which is now System).
   */
  dataRevision?: number;
  /** Set when saving. */
  savedAt?: string;
  appVersion?: string;
  name: string;
  script?: ScriptInfo;
  settings: ProjectSettings;
  scenes: Scene[];
  /** Shooting days, by date. Those with no date come last. */
  days?: ShootDay[];
  /** What was recorded, in that order. */
  takes?: Take[];
  /** Rooms setups can share. */
  rooms?: Room[];
  /** Storyboard frames that are in no scene yet, such as drawings just imported. None is linked to a shot. */
  looseFrames?: Frame[];
  /** Storyboard pages, in order. */
  boards?: Board[];
  marks: Mark[];
  assets: Asset[];
  /** Guide lines dragged out of the rulers. */
  guides?: GuideLine[];
  /**
   * Version 1 marks that could not be placed yet because the script PDF (and so
   * the page sizes) was missing when the old save was opened. They are placed
   * as soon as the script is imported.
   */
  unplacedV1Marks?: unknown[];
  /** Where the project was left (page, zoom, layout, List/Table), so it reopens the same way. */
  view?: { page: number; zoomPercent: number; layout: "single" | "scroll" | "spread"; scenesView: "list" | "table" };
};
