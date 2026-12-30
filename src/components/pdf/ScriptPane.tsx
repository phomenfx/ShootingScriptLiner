import { useEffect } from "react";
import { ensureViewerFontLoaded, loadBundledFonts } from "../../lib/fonts";
import { cacheKeyFor } from "../../lib/annotationUtils";
import { loadPdfFromCache } from "../../lib/pdfCache";
import { collectMarkFontFamilies } from "../../lib/projectFonts";
import * as commands from "../../commands";
import { readScriptPlan } from "../../model/scenePages";
import { useProjectStore } from "../../stores/projectStore";
import { useScriptPlan } from "../../stores/scriptPlan";
import { useSessionStore } from "../../stores/sessionStore";
import { useCoverageText } from "./OpenPassages";
import { PdfViewer } from "./PdfViewer";

export function ScriptPane() {
  const projectName = useProjectStore((s) => s.project.name);
  const fileName = useProjectStore((s) => s.project.script?.fileName ?? "");
  const fontKey = useProjectStore((s) => collectMarkFontFamilies(s.project).join("\0"));
  const scriptPdfFile = useSessionStore((s) => s.scriptPdfFile);
  const setScriptPdfFile = useSessionStore((s) => s.setScriptPdfFile);

  const cacheHint =
    fileName && !scriptPdfFile ? `PDF not in browser cache. Import "${fileName}" to view the script.` : null;

  useEffect(() => {
    const families = fontKey ? fontKey.split("\0") : [];
    void loadBundledFonts().then(() => Promise.all(families.map((family) => ensureViewerFontLoaded(family))));
  }, [fontKey]);

  useEffect(() => {
    let cancelled = false;
    if (!fileName) {
      setScriptPdfFile(null);
      return;
    }
    if (scriptPdfFile?.name === fileName) return;

    void loadPdfFromCache(cacheKeyFor(projectName, fileName)).then((file) => {
      if (cancelled) return;
      setScriptPdfFile(file);
      if (file && !useProjectStore.getState().project.script?.pages.length) void commands.adoptScript(file);
    });

    return () => {
      cancelled = true;
    };
  }, [projectName, fileName, scriptPdfFile?.name, setScriptPdfFile]);

  useCoverageText(scriptPdfFile);
  useEffect(() => {
    let gone = false;
    useScriptPlan.setState({ plan: null });
    if (scriptPdfFile) commands.scriptLayout(scriptPdfFile).then((pages) => !gone && useScriptPlan.setState({ plan: readScriptPlan(pages) }), () => undefined);
    return () => void (gone = true);
  }, [scriptPdfFile]);

  return (
    <div className="script-pane">
      {cacheHint && <p className="pdf-cache-hint">{cacheHint}</p>}
      <PdfViewer file={scriptPdfFile} />
    </div>
  );
}
