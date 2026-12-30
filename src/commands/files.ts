/** Projects and scripts: autosave, new, open, save, import and update. */
import { restoreView, withCurrentView } from "../lib/projectView";
import type { PageText } from "../model/findText";
import { followText } from "../model/followText";
import { addNewScenes } from "../model/scriptScenes";
import { compareScripts } from "../model/scriptCompare";
import { matchText, readDraft } from "../model/textMatch";
import { placeUnplacedV1Marks } from "../io/migrateV1";
import { buildProjectZip, readProjectFile, scriptNameInJson } from "../io/projectFiles";
import { NOT_A_PROJECT, readProjectJson } from "../io/readProject";
import { compareScript, describeScript, scriptMismatchMessage } from "../io/scriptIdentity";
import { projectFileStem } from "../io/writeProject";
import { loadPdfFromCache, savePdfToCache } from "../lib/pdfCache";
import { assetBlob, clearAssets, loadMissingAssets, putAsset } from "../lib/assetStore";
import { UNTITLED } from "../model/defaults";
import { fitPicture, isLargePicture } from "../lib/fitPicture";
import { clearAutosave, copyText, keepAsRestorePoint, readAutosave, startAutosave, type Autosave } from "../io/autosave";
import { setName, setScript } from "../model/edits";
import { findHeadings, planScenes, usableHeadings, } from "../model/sceneDetect";
import type { Project, ScriptInfo } from "../model/types";
import { freshProject,
  applyWithoutUndo,
  breakUndoGroup,
  isProjectUnsaved,
  markProjectSaved,
  replaceProject,
  useProjectStore,
  markProjectUnsaved,
} from "../stores/projectStore";
import { startChecking } from "./checking";
import { scriptFileForExport } from "./exporting";
import { scriptLayout } from "./find";
import { choose, confirm, confirmWithOption, confirmWithOptions, download, errorText, notify, pickFile, project, session } from "./shared";

/** Key of a project's script in the browser's PDF cache. */
export function cacheKey(name: string, scriptFileName: string | undefined): string {
  return `${name.replace(/[^\w.-]+/g, "_") || "project"}__${scriptFileName ?? "none"}`;
}

async function cacheScript(p: Project, file: File): Promise<void> {
  try {
    await savePdfToCache(cacheKey(p.name, p.script?.fileName), file);
  } catch {
    // The cache is a convenience; the project still works without it.
  }
}

function hasUnsavedWork(): boolean {
  const state = useProjectStore.getState();
  return state.project !== state.savedProject;
}

let autosaveStarted = false;

/**
 * Starts autosave and, once per page load, offers to bring back unsaved work
 * from last time. Keeps the script PDF cached under the project's current name
 * so a restore finds it.
 */
export function startAutosaveAndOfferRestore(): void {
  if (autosaveStarted) return;
  autosaveStarted = true;
  const saved = readAutosave();
  // Read now: work on another project would write over it.
  const text = saved ? copyText(saved) : null;
  startAutosave(() => notify("This browser has no room for a safety copy of this project. Save it to a file often."));
  useProjectStore.subscribe((state, previous) => {
    const file = session().scriptPdfFile;
    if (!file) return;
    const renamed = state.project.name !== previous.project.name || state.project.script?.fileName !== previous.project.script?.fileName;
    if (renamed) void cacheScript(state.project, file);
  });
  if (saved) void offerRestore(saved, text!);
}

/** Opens an earlier autosaved copy, asking first when there is unsaved work. */
export async function restoreFromPoint(point: Autosave): Promise<void> {
  if (isProjectUnsaved(useProjectStore.getState())) {
    const ok = await confirm(`Open the copy of "${point.name || "a project"}" from ${new Date(point.savedAt).toLocaleString()}? Unsaved work in the open project will be lost.`, "Open copy", true);
    if (!ok) return;
  }
  const json = await copyText(point);
  if (json === null) return notify("This copy is no longer in the browser.");
  session().setRestorePointsOpen(false);
  await openProject(new File([json], `${point.name || "autosave"}.json`, { type: "application/json" }));
  markProjectUnsaved();
}

async function offerRestore(saved: Autosave, text: Promise<string | null>): Promise<void> {
  const when = new Date(saved.savedAt).toLocaleString();
  const what = saved.name ? `"${saved.name}"` : "a project";
  const answer = await choose(`You have unsaved work on ${what} from ${when}. Restore it?`, "Restore", "Discard");
  if (answer === "other") {
    clearAutosave();
    return;
  }
  const json = await text;
  if (answer === null) {
    // New work would write over it, so it also becomes a restore point.
    if (json !== null && keepAsRestorePoint({ savedAt: saved.savedAt, name: saved.name, json })) {
      notify("Your unsaved work is kept. Open it from Settings > Autosave > Restore points.");
    }
    return;
  }
  if (json === null) return notify("The unsaved work is no longer in the browser.");
  await openProject(new File([json], `${saved.name || "autosave"}.json`, { type: "application/json" }));
  // Restored work is still not saved to a file.
  markProjectUnsaved();
}

/** The Snap button starts on when the project's angle snap is on. */
export function syncSnapFromProject(): void {
  session().setSnapEnabled(project().settings.drawing.angleSnapDegrees > 0);
}

export function newProject(): void {
  session().reset();
  clearAssets();
  replaceProject(freshProject());
  syncSnapFromProject();
}

/** New project from the menu: asks first when there is unsaved work. */
export async function requestNewProject(): Promise<void> {
  if (hasUnsavedWork() && !(await confirm("Start a new project? Unsaved changes will be lost.", "New project", true))) {
    return;
  }
  newProject();
}

/** Open from the menu: picks a file, and asks first when there is unsaved work. */
export async function requestOpenProject(): Promise<void> {
  const file = await pickFile(".zip,.json,application/zip,application/json");
  if (file) await openProjectAsking(file);
}

/** Opens a picked or dropped project, asking first when there is unsaved work. */
export async function openProjectAsking(file: File): Promise<void> {
  if (
    hasUnsavedWork() &&
    !(await confirm(`Open "${file.name}"? Unsaved changes to this project will be lost.`, "Replace project", true))
  ) {
    return;
  }
  await openProject(file);
}

export async function requestImportPdf(): Promise<void> {
  const file = await pickFile(".pdf,application/pdf");
  if (file) await importPdf(file);
}

/**
 * Reads scene headings from the script's text (INT., EXT., INT./EXT., I/E,
 * EST.) and puts them into the scene list, after a summary and a confirm.
 * Numbered headings keep their number, with blank scenes for any gap.
 */
export async function detectScenes(): Promise<void> {
  const file = await scriptFileForExport();
  if (!file) {
    notify("Import the script PDF first, then detect scenes.");
    return;
  }
  try {
    const { readScriptLines } = await import("../io/scriptText");
    const pages = await readScriptLines(file);
    if (pages.every((lines) => lines.length === 0)) {
      notify("This PDF has no text to read (it may be a scanned script), so no scene headings could be found.");
      return;
    }
    const found = findHeadings(pages);
    if (found.length === 0) {
      notify("No scene headings found. A heading starts with INT., EXT., INT./EXT., I/E or EST.");
      return;
    }
    // The script's own numbers (12, 12A) when its headings are numbered.
    const numbered = usableHeadings(found).some((h) => h.label !== undefined);
    const plan = planScenes(project(), found, numbered);
    const used = plan.used;
    if (plan.filled === 0 && plan.blanks === 0 && plan.project.scenes.length === project().scenes.length) {
      notify(`Found ${used.length} scene headings, but those scenes already have headings. Nothing changed.`);
      return;
    }
    const sample = used
      .slice(0, 3)
      .map((h) => `${h.label !== undefined ? `${h.label}. ` : ""}${h.heading.indicator} ${h.heading.location}${h.heading.time ? ` - ${h.heading.time}` : ""}`)
      .join("; ");
    const parts = [`Found ${used.length} scene ${used.length === 1 ? "heading" : "headings"} (${sample}${used.length > 3 ? "; …" : ""}).`];
    const filled = plan.filled - plan.added;
    const does = [
      plan.added && `adds ${some(plan.added, "scene")}`,
      filled && `fills in ${some(filled, "scene")}`,
      plan.blanks && `makes ${some(plan.blanks, "blank scene")} so the numbers line up`,
    ].filter(Boolean);
    parts.push(`This ${does.join(does.length > 2 ? ", " : " and ")}.`);
    if (plan.kept) parts.push(`${plan.kept} ${plan.kept === 1 ? "scene keeps its" : "scenes keep their"} own heading.`);
    let useNumbers = false;
    if (numbered) {
      const answer = await confirmWithOption(parts.join(" "), "Add scenes", {
        label: "Use the script's scene numbers (12, 12A…). Off: count 1, 2, 3 and add blank scenes for gaps.",
        checked: true,
      });
      if (answer === null) return;
      useNumbers = answer;
    } else if (!(await confirm(parts.join(" "), "Add scenes"))) return;
    breakUndoGroup();
    useProjectStore.getState().apply((current) => planScenes(current, found, useNumbers).project);
    breakUndoGroup();
  } catch (error) {
    notify(errorText(error, "Could not read the script's text."));
  }
}

export async function openProject(file: File): Promise<void> {
  try {
    const contents = await readProjectFile(file);
    let pdfFile = contents.pdfFile;
    if (!pdfFile) {
      // A bare JSON file: the script may still be in this browser from last time.
      const name = nameInJson(contents.json);
      pdfFile = await loadPdfFromCache(cacheKey(name, scriptNameInJson(contents.json))).catch(() => null);
    }
    const script = pdfFile ? await describeScript(await pdfFile.arrayBuffer(), pdfFile.name) : undefined;
    const { project: loaded, notices } = readProjectJson(contents.json, script);

    let opened = loaded;
    if (script) {
      const warning = scriptMismatchMessage(compareScript(loaded.script, script), loaded.script, script);
      if (warning && !(await confirm(warning, "Open anyway"))) return;
      opened = setScript({ ...script, fileName: loaded.script?.fileName ?? script.fileName })(loaded);
      const placed = placeUnplacedV1Marks(opened);
      opened = placed.project;
      notices.push(...placed.notices);
    } else if (loaded.script) {
      notices.push(
        `The script "${loaded.script.fileName}" is not in this file or this browser. Import it to see the pages.`
      );
    }

    session().reset();
    clearAssets();
    for (const [id, blob] of Object.entries(contents.assets)) putAsset(id, blob);
    replaceProject(opened);
    session().setExportChoices(opened.settings.exportChoices ?? {});
    syncSnapFromProject();
    session().setScriptPdfFile(pdfFile);
    // A JSON file or a restored autosave: images come from the browser's cache.
    const missing = await loadMissingAssets(opened.assets.map((asset) => asset.id));
    if (missing.length) notices.push(`${missing.length} image ${missing.length === 1 ? "file is" : "files are"} not in this file or this browser.`);
    notify(...notices);
    if (pdfFile) await cacheScript(opened, pdfFile);
    // Back where it was left: page, zoom, layout, List or Table.
    restoreView(opened.view);
  } catch (error) {
    notify(`Could not open ${file.name}. ${errorText(error, NOT_A_PROJECT)}`);
  }
}

function nameInJson(json: string): string {
  try {
    return (JSON.parse(json) as { name?: string } | null)?.name ?? "";
  } catch {
    throw new Error(NOT_A_PROJECT);
  }
}

/** Saves larger than this get a note about what makes them large. */
const LARGE_SAVE_BYTES = 60_000_000;
const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/** The project's pictures that are larger than a page or frame can show. */
const largePictures = (p: Project) =>
  p.assets.filter((asset) => {
    const blob = assetBlob(asset.id);
    return !!blob && isLargePicture(asset.widthPx, asset.heightPx, blob.size);
  });

/**
 * Makes the large pictures of a project smaller. New pictures are fitted when
 * they come in; this is for those from before.
 */
export async function shrinkPictures(): Promise<void> {
  const large = largePictures(project());
  if (large.length === 0) return notify("No picture in this project is larger than it needs to be.");
  const sizeOf = () => large.reduce((sum, asset) => sum + (assetBlob(asset.id)?.size ?? 0), 0);
  const before = sizeOf();
  const many = large.length === 1 ? "1 large picture" : `${large.length} large pictures`;
  if (!(await confirm(`Make ${many} (${megabytes(before)}) smaller? They stay sharp on a printed page. This can't be undone, but files you saved before keep the full-size ones.`, "Make smaller"))) return;
  const busy = { text: "Making pictures smaller…" };
  session().flashNotice(busy);
  try {
    const sizes = new Map<string, { widthPx: number; heightPx: number }>();
    for (const asset of large) {
      const blob = assetBlob(asset.id);
      const fitted = blob && (await fitPicture(blob, true).catch(() => null));
      if (!fitted || fitted.blob === blob) continue;
      putAsset(asset.id, fitted.blob);
      sizes.set(asset.id, { widthPx: fitted.widthPx, heightPx: fitted.heightPx });
    }
    // Not an undo step: the full-size pictures are gone.
    applyWithoutUndo((p) => ({ ...p, assets: p.assets.map((asset) => ({ ...asset, ...sizes.get(asset.id) })) }));
  } finally {
    session().clearNotice(busy);
  }
  session().flashNotice(`The pictures went from ${megabytes(before)} to ${megabytes(sizeOf())}. Save the project to keep it this way.`);
}

export async function saveZip(): Promise<void> {
  try {
    const p = project();
    const pdfFile = await scriptFileForExport();
    if (!pdfFile && p.script) {
      notify(`The script "${p.script.fileName}" is not loaded, so this save has no PDF in it. Import the script and save again.`);
    }
    const zip = await buildProjectZip(withCurrentView(p), pdfFile, assetBlob);
    download(zip, `${projectFileStem(p)}.zip`);
    if (zip.size > LARGE_SAVE_BYTES) {
      const large = largePictures(p).length;
      notify(`This project is ${megabytes(zip.size)}, which makes saving and opening slow. ${large > 0 ? "Most of it is pictures larger than they need to be: File > Shrink large pictures makes it smaller." : "Most of it is pictures. Deleting ones you don't need makes it smaller."}`);
    }
    if (useProjectStore.getState().project === p) markProjectSaved();
    if (pdfFile) await cacheScript(p, pdfFile);
  } catch (error) {
    notify(errorText(error, "Could not save the project."));
  }
}

/** Sets the script PDF the project is lined on. */
/** A project nobody has named takes the name of its script's file. */
export function nameAfterScript(fileName: string): void {
  const name = fileName.replace(/\.pdf$/i, "").trim();
  if (!name || project().name !== UNTITLED) return;
  breakUndoGroup();
  useProjectStore.getState().apply(setName(name));
  breakUndoGroup();
}

export async function importPdf(file: File): Promise<void> {
  try {
    const script = await describeScript(await file.arrayBuffer(), file.name);
    const current = project();
    // A script is already in use: compare the text, so marks can follow it.
    const oldFile = current.script ? await scriptFileForExport() : null;
    if (oldFile && (current.marks.length > 0 || current.scenes.length > 0)) {
      await updateScript(oldFile, file, script);
      return;
    }
    if (current.marks.length > 0) {
      const warning = scriptMismatchMessage(compareScript(current.script, script), current.script, script);
      if (warning && !(await confirm(warning, "Use this script"))) return;
    }
    await adoptScript(file, script);
    nameAfterScript(file.name);
  } catch (error) {
    notify(errorText(error, "Could not read this PDF."));
  }
}

/** Picks an updated script PDF and compares it with the one in use. */
export async function requestUpdateScript(): Promise<void> {
  if (!project().script) return requestImportPdf();
  const file = await pickFile(".pdf,application/pdf");
  if (file) await importPdf(file);
}

const some = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * Swaps in an updated script: says which pages changed, were added or were
 * removed, and (when chosen) moves each mark to where its text is now and adds
 * the scenes that are new. Marks that need a look go on the check list.
 */
async function updateScript(oldFile: File, newFile: File, script: ScriptInfo): Promise<void> {
  const [oldLayout, newLayout] = await Promise.all([scriptLayout(oldFile), scriptLayout(newFile)]);
  const noText = (pages: PageText[]) => pages.every((page) => page.lines.length === 0);
  if (noText(oldLayout) || noText(newLayout)) {
    // Scanned pages have no text to compare; fall back to the plain warning.
    const warning = scriptMismatchMessage(compareScript(project().script, script), project().script, script);
    if (warning && !(await confirm(warning, "Use this script"))) return;
    await adoptScript(newFile, script);
    notify(`${noText(newLayout) ? "The new script" : "The script you had"} is a scan with no text to compare, so your marks stayed where they were. Check them against the new pages.`);
    return;
  }
  const textOf = (pages: PageText[]) => pages.map((page) => page.lines.map((line) => line.text.trim()));
  const c = compareScripts(textOf(oldLayout), textOf(newLayout));
  const match = matchText(readDraft(oldLayout), readDraft(newLayout));
  const oldPages = project().script!.pages;
  const follow = (p: Project) => followText(p, match, oldPages, script.pages, c.pageMap);
  const ahead = follow(project());
  const { added } = addNewScenes(project(), match);

  const list = (pages: number[]) => (pages.length > 8 ? `${pages.slice(0, 8).join(", ")}…` : pages.join(", "));
  const parts = [`Compared with the script in use (${oldLayout.length} → ${newLayout.length} pages).`];
  if (c.changed.length === 0 && c.removed.length === 0) parts.push("No page text changed.");
  else {
    const changedOnly = c.changed.filter((p) => !c.added.includes(p));
    if (changedOnly.length) parts.push(`Changed: ${changedOnly.length === 1 ? "page" : "pages"} ${list(changedOnly)}.`);
    if (c.added.length) parts.push(`New: ${c.added.length === 1 ? "page" : "pages"} ${list(c.added)}.`);
    if (c.removed.length) parts.push(`Gone: old ${c.removed.length === 1 ? "page" : "pages"} ${list(c.removed)}.`);
  }
  if (ahead.moved) parts.push(`The text beside ${some(ahead.moved, "line or other mark", "lines and other marks")} is somewhere else now.`);
  if (added.length) parts.push(`New ${added.length === 1 ? "scene" : "scenes"}: ${added.slice(0, 5).join("; ")}${added.length > 5 ? "; …" : ""}.`);
  const options = [
    ...(ahead.moved ? [{ label: "Move marks to follow their text", checked: true }] : []),
    ...(added.length ? [{ label: `Add the new ${added.length === 1 ? "scene" : "scenes"} to the scene list`, checked: true }] : []),
  ];
  const answer = await confirmWithOptions(parts.join(" "), "Use updated script", options);
  if (!answer) return;
  const move = ahead.moved > 0 && answer[0]!;
  const add = added.length > 0 && answer[answer.length - 1]!;
  await adoptScript(newFile, script);

  let check = ahead.check;
  breakUndoGroup();
  useProjectStore.getState().apply((p) => {
    let next = p;
    if (move) {
      const followed = follow(p);
      check = followed.check;
      next = { ...next, marks: followed.marks };
    }
    return add ? addNewScenes(next, match).project : next;
  }, ahead.revised);
  breakUndoGroup();

  const did = [move && `moved ${some(ahead.moved, "mark")} to where the text is now`, add && `added ${some(added.length, "scene")}`].filter(Boolean).join(" and ");
  if (did) session().flashNotice(`${did[0]!.toUpperCase()}${did.slice(1)}. Undo reverses it.`);
  if (!move && ahead.moved) {
    if (c.changed.length) notify(`Your marks stayed where they were. Check them on changed ${c.changed.length === 1 ? "page" : "pages"} ${list(c.changed)}.`);
    return;
  }
  if (check.length) startChecking(check);
}

/**
 * Records a script's details on the project and shows it. Also places any
 * version 1 marks that were waiting for page sizes.
 */
export async function adoptScript(file: File, known?: ScriptInfo): Promise<void> {
  const script = known ?? (await describeScript(await file.arrayBuffer(), file.name));
  let notices: string[] = [];
  applyWithoutUndo((p) => {
    const placed = placeUnplacedV1Marks(setScript(script)(p));
    notices = placed.notices;
    return placed.project;
  });
  session().setScriptPdfFile(file);
  notify(...notices);
  await cacheScript(project(), file);
}
