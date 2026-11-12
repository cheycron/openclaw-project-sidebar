import type { ControlUiDisposer, ControlUiHost } from "openclaw/plugin-sdk/control-ui";
import { ENTRY_MARK, PLUGIN_ID, REPLACEMENT_ID, SURFACE, TOGGLE_ID } from "../constants.ts";
import type { Translator } from "../i18n.ts";
import type { Lifecycle } from "../lifecycle.ts";
import { loadTogglePinned, saveProjectsActive, saveTogglePinned } from "../preferences.ts";
import { renderBridgeMessage } from "./bridge-page.ts";
import { createRailBridge, type RailBridge } from "./rail-bridge.ts";

// ---- Permanent "Projects" button ---------------------------------------------------------------
// The host lists plugin navigation items in its sidebar "Pages" view and shows them in the main sidebar
// only when pinned (it ignores `defaultVisible` when rendering), so the item is pinned once per browser
// profile; a pin the user removes is never restored. The item exists in both modes and is disposed only when
// the plugin deactivates. The SDK has no click hook and a navigation item always opens its page, so the
// plain click on the pinned rail item is handled by rail-bridge.ts (one delegated capture listener, host
// rail DOM only): it applies the open/closed x native/plugin matrix by driving the host's own rail button and
// never navigates. The bridge page below is only the fallback (Pages view, modified clicks, rail DOM not found):
// it toggles the view and leaves immediately. The context-menu action toggles without any page.
// Host evidence (control-ui bundle of 2026.11.3): registrations are keyed by ID and a duplicate ID throws,
// a registration's label/actions are static values re-read on publish, and the pin is a separate saved
// entry ("plugin:<pluginId>/<id>" in sidebarEntries) that unregistering does not touch. So the action label
// is refreshed by disposing and registering the item again, which keeps the pin.
// Nothing here runs timers, observers, listeners or RPCs.

export interface ViewToggle {
  showProjects(): void;
  showNative(): void;
  /** Re-labels the button and rail marker after the active view changed. */
  refresh(): void;
  /** Re-applies the rail marker after the host re-rendered. */
  syncRail(): void;
  dispose(): void;
}

export interface ViewToggleDeps {
  host: ControlUiHost;
  t: Translator;
  lifecycle: Lifecycle;
  /** Whether the user chose the project view; owned by the caller and persisted here on change. */
  prefs: { projectsActive: boolean };
  /** Stops the plugin's background work when the view goes native. */
  stopWork: () => void;
}

export function createViewToggle({ host, t, lifecycle, prefs, stopWork }: ViewToggleDeps): ViewToggle {
  let toggleItem: ControlUiDisposer | null = null;
  let togglePage: ControlUiDisposer | null = null;
  let bridgeMounted = false;
  let itemStale = false;
  let rail: RailBridge | null = null;
  const quietly = (action: () => void) => { try { action(); } catch { /* activation already ended */ } };

  const leaveBridge = () => {
    if (typeof window === "undefined") return;
    // openPage pushes a history entry, so going back lands on the view the user came from. A page opened
    // as the first history entry (reload, bookmark) has nowhere to go back to: use the app root instead.
    if ((window.history?.length ?? 0) > 1) window.history.back();
    else window.location?.replace(`${(host.basePath || "").replace(/\/$/, "")}/`);
  };

  // One toggle per history entry. Each click on the item pushes a fresh entry (state {}), while going
  // back/forward to an entry that already switched finds the mark and must not switch again. Without a
  // usable History API it falls back to one toggle per mounted lifetime of the page.
  const claimBridgeEntry = (): boolean => {
    try {
      const state = window.history.state;
      const current: Record<string, unknown> = state && typeof state === "object" ? state : {};
      if (current[ENTRY_MARK] === true) return false;
      window.history.replaceState({ ...current, [ENTRY_MARK]: true }, "");
      return true;
    } catch { return !bridgeMounted; }
  };

  const showProjects = () => {
    if (lifecycle.disposed) return;
    prefs.projectsActive = true;
    saveProjectsActive(true);
    host.ui.selectReplacement(SURFACE, REPLACEMENT_ID);
    refresh();
  };

  const showNative = () => {
    if (lifecycle.disposed) return;
    prefs.projectsActive = false;
    saveProjectsActive(false);
    stopWork();
    // The host unmounts our view; the plugin leaves nothing of its own in the list.
    host.ui.selectReplacement(SURFACE, null);
    refresh();
  };

  const toggleView = () => { if (prefs.projectsActive) showNative(); else showProjects(); };

  const registerToggle = () => {
    toggleItem?.();
    toggleItem = host.ui.registerNavigation({
      id: TOGGLE_ID, label: t("toggle.label"), page: { id: TOGGLE_ID }, icon: "folder", order: 0, defaultVisible: true,
      // Labelled with the destination state; refreshed by registering again (see above).
      actions: [{ id: "toggle", label: prefs.projectsActive ? t("toggle.actionNative") : t("toggle.actionShow"), icon: "folder", run: toggleView }],
    });
  };

  function refresh() {
    if (lifecycle.disposed || !toggleItem) return;
    rail?.update();
    // Never swap the item while its own page is on screen; the page does it when the host leaves it.
    if (bridgeMounted) { itemStale = true; return; }
    itemStale = false;
    registerToggle();
  }

  togglePage = host.ui.registerPage({
    id: TOGGLE_ID, label: t("toggle.label"),
    mount(container) {
      const fresh = claimBridgeEntry();
      bridgeMounted = true;
      const removeMessage = fresh
        ? renderBridgeMessage(container, t("toggle.opening"))
        // Reached by back/forward, not by a click: no switch and no automatic step back (an extra back()
        // could overshoot after quick repeated clicks); the user gets an explicit way out.
        : renderBridgeMessage(container, t("toggle.stale"), { label: t("toggle.back"), onLeave: leaveBridge });
      if (fresh) { toggleView(); leaveBridge(); }
      return { dispose() {
        removeMessage();
        bridgeMounted = false;
        if (itemStale) refresh();
      } };
    },
  });
  registerToggle();
  rail = createRailBridge({ entryKey: `plugin:${PLUGIN_ID}/${TOGGLE_ID}`, isProjectsActive: () => prefs.projectsActive && !lifecycle.disposed,
    showProjects, showNative });
  rail.update();
  // Pin once per browser profile; never re-pin after the user removed it.
  if (!loadTogglePinned()) {
    quietly(() => host.ui.pinNavigation(TOGGLE_ID));
    saveTogglePinned(true);
  }

  return {
    showProjects,
    showNative,
    refresh,
    syncRail: () => rail?.sync(),
    dispose() {
      rail?.dispose(); rail = null;
      toggleItem?.(); toggleItem = null;
      togglePage?.(); togglePage = null;
    },
  };
}
