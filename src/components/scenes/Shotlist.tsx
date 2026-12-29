/* The Shotlist tab: a table of the shots, of the setups, or of the shooting days. */
import { useProjectStore } from "../../stores/projectStore";
import { shownTable } from "../../stores/drawing";
import { useSessionStore } from "../../stores/sessionStore";
import { ScheduleTable } from "../schedule/ScheduleTable";
import { SetupTable } from "./SetupTable";
import { ShotTable } from "./ShotTable";

const TABLES = { shots: ShotTable, setups: SetupTable, schedule: ScheduleTable };

export function Shotlist() {
  const tableOf = useSessionStore((s) => s.tableOf);
  const Table = TABLES[useProjectStore((s) => shownTable(s.project, tableOf))];
  return <Table />;
}
