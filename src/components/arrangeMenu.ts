import * as commands from "../commands";
import { keysFor } from "../hooks/useShortcutKeys";

type Item = { label: string; shortcut?: string; disabled?: boolean; onSelect: () => void };

/** The Order, Align and Space evenly lists, shared by every menu that offers them. */
export function arrangeLists(count: number): { label: string; items: Item[] }[] {
  const order = {
    label: "Order",
    items: [
      { label: "Bring to front", shortcut: keysFor("bringToFront"), onSelect: () => commands.restackSelection("front") },
      { label: "Send to back", shortcut: keysFor("sendToBack"), onSelect: () => commands.restackSelection("back") },
    ],
  };
  if (count < 2) return [order];
  return [
    order,
    {
      label: "Align",
      items: (
        [
          ["Left edges", "left"],
          ["Centers", "center"],
          ["Right edges", "right"],
          ["Tops", "top"],
          ["Middles", "middle"],
          ["Bottoms", "bottom"],
        ] as const
      ).map(([label, to]) => ({ label, onSelect: () => commands.alignSelection(to) })),
    },
    {
      label: "Space evenly",
      items: [
        { label: "Across", disabled: count < 3, onSelect: () => commands.distributeSelection("x") },
        { label: "Down", disabled: count < 3, onSelect: () => commands.distributeSelection("y") },
      ],
    },
  ];
}
