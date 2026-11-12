/** At most one context menu (or diagnostic popover) is open; this holds its teardown. */
let activeContextMenuCleanup: (() => void) | null = null;
const contextMenuCloseListeners = new Set<() => void>();

/** Registers the teardown of the menu that just opened. */
export function setActiveContextMenu(cleanup: () => void): void {
  activeContextMenuCleanup = cleanup;
}

export function closeActiveContextMenu(): void {
  if (activeContextMenuCleanup) {
    const cleanup = activeContextMenuCleanup;
    activeContextMenuCleanup = null;
    cleanup();
    for (const listener of Array.from(contextMenuCloseListeners)) {
      try {
        listener();
      } catch {
        // ignore
      }
    }
  }
}

export function isContextMenuOpen(): boolean {
  return activeContextMenuCleanup !== null || (typeof document !== "undefined" && Boolean(document.querySelector(".oc-context-menu")));
}

export function onContextMenuClose(listener: () => void): () => void {
  contextMenuCloseListeners.add(listener);
  return () => { contextMenuCloseListeners.delete(listener); };
}
