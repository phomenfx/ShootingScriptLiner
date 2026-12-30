/*
 * One right-click menu for the whole app. A component calls openContextMenu
 * with the pointer event and its items; the host draws the menu at the pointer.
 */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronRight } from "lucide-react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { create } from "zustand";
import { menuAim } from "../lib/menuAim";

export type ContextMenuItem =
  | { label: string; shortcut?: string; disabled?: boolean; danger?: boolean; /** One of a set: marked when it is the current one. */ checked?: boolean; onSelect: () => void }
  /** A row that opens its own list to the side. */
  | { label: string; sub: ContextMenuItem[] }
  /** A small title over the rows below it. */
  | { heading: string }
  | "separator";

type MenuState = { at: { x: number; y: number } | null; items: ContextMenuItem[]; /** What had the keyboard before. */ from: Element | null };

const useMenu = create<MenuState>(() => ({ at: null, items: [], from: null }));

/** Opens the menu at the pointer instead of the browser's own. */
export function openContextMenu(e: ReactMouseEvent | MouseEvent, items: ContextMenuItem[]): void {
  e.preventDefault();
  e.stopPropagation();
  openMenuAt(e.clientX, e.clientY, items);
}

/** Opens the menu at a place on the page, such as under a cell. */
export function openMenuAt(x: number, y: number, items: ContextMenuItem[]): void {
  useMenu.setState({ at: { x, y }, items, from: document.activeElement });
}

/** The rows of a menu, for use in any dropdown. */
export function MenuRows({ items }: { items: ContextMenuItem[] }) {
  return items.map((item, index) =>
    item === "separator" ? (
      <Dropdown.Separator key={index} className="menu-separator" />
    ) : "heading" in item ? (
      <Dropdown.Label key={index} className="menu-label">
        {item.heading}
      </Dropdown.Label>
    ) : "sub" in item ? (
      <Dropdown.Sub key={index}>
        <Dropdown.SubTrigger {...menuAim} className="menu-item">
          <span className="menu-text">{item.label}</span>
          <ChevronRight className="menu-shortcut" size={13} strokeWidth={1.75} aria-hidden="true" />
        </Dropdown.SubTrigger>
        <Dropdown.Portal>
          <Dropdown.SubContent className="menu menu-sub" sideOffset={2} alignOffset={-4}>
            <MenuRows items={item.sub} />
          </Dropdown.SubContent>
        </Dropdown.Portal>
      </Dropdown.Sub>
    ) : (
      <Dropdown.Item {...menuAim} key={index} className={item.danger ? "menu-item menu-item-danger" : "menu-item"} disabled={item.disabled} onSelect={item.onSelect}>
        {item.checked !== undefined && <span className="menu-mark">{item.checked ? "✓" : ""}</span>}
        <span className="menu-text">{item.label}</span>
        {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
      </Dropdown.Item>
    )
  );
}

export function ContextMenuHost() {
  const at = useMenu((s) => s.at);
  const items = useMenu((s) => s.items);
  return (
    <Dropdown.Root open={!!at} onOpenChange={(open) => !open && useMenu.setState({ at: null })} modal={false}>
      {/* An empty anchor at the pointer; the menu opens from it. */}
      <Dropdown.Trigger asChild>
        <span aria-hidden="true" style={{ position: "fixed", left: at?.x ?? 0, top: at?.y ?? 0, width: 0, height: 0 }} />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="menu context-menu"
          align="start"
          side="bottom"
          sideOffset={2}
          collisionPadding={8}
          // The keyboard goes back to where it was, such as a table's cell, unless what was picked took it.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const { from } = useMenu.getState();
            if (document.activeElement === document.body && from instanceof HTMLElement) from.focus({ preventScroll: true });
          }}
        >
          <MenuRows items={items} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
