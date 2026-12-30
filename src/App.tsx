import { useLongPress } from "./hooks/useTouchGestures";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { Present } from "./components/Present";
import { CoverageDialog } from "./components/CoverageDialog";
import { SearchDialog } from "./components/SearchDialog";
import { BoardImportDialog } from "./components/BoardImportDialog";
import { ScaleDialog } from "./components/ScaleDialog";
import { ContextMenuHost } from "./components/ContextMenu";
import { ImportDialog } from "./components/ImportDialog";
import { PdfExportDialog } from "./components/PdfExportDialog";
import { SheetPdfDialog } from "./components/SheetPdfDialog";
import { ShotListPdfDialog } from "./components/ShotListPdfDialog";
import { RestorePointsDialog } from "./components/RestorePointsDialog";
import { NoticeArea } from "./components/NoticeArea";
import { SetList } from "./components/onset/SetList";
import { TakePanel } from "./components/onset/TakePanel";
import { ScheduleDrag } from "./components/schedule/ScheduleDrag";
import { ScenePanel } from "./components/scenes/ScenePanel";
import { OutlinerShow } from "./components/scenes/ShowMenu";
import { Stage } from "./components/pdf/Stage";
import { PropertiesPanel } from "./components/properties/PropertiesPanel";
import { SettingsDialog } from "./components/settings/SettingsDialog";
import { AppShell } from "./components/shell/AppShell";
import { TopBar } from "./components/topbar/TopBar";
import { useEffect } from "react";
import * as commands from "./commands";
import { useGlobalShortcuts } from "./hooks/useGlobalShortcuts";

function App() {
  useGlobalShortcuts();
  useLongPress();
  useEffect(() => commands.startAutosaveAndOfferRestore(), []);

  return (
    <>
      <ScheduleDrag>
        <AppShell
          topBar={<TopBar />}
          notices={<NoticeArea />}
          properties={<PropertiesPanel />}
          script={<Stage />}
          scenes={<ScenePanel />}
          scenesTools={<OutlinerShow />}
          takes={<TakePanel />}
          shots={<SetList />}
        />
      </ScheduleDrag>
      <SettingsDialog />
      <ImportDialog />
      <PdfExportDialog />
      <ShotListPdfDialog />
      <SheetPdfDialog />
      <RestorePointsDialog />
      <ConfirmDialog />
      <ScaleDialog />
      <BoardImportDialog />
      <CoverageDialog />
      <SearchDialog />
      <Present />
      <ContextMenuHost />
    </>
  );
}

export default App;
