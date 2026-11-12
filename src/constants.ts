/** Identifiers and tunables shared by the control-ui modules. Public IDs must never change. */
export const PLUGIN_ID = "project-sidebar";
export const SURFACE = "session-list";
export const REPLACEMENT_ID = "project-sidebar-view";
// The permanent sidebar button that switches between the native list and the project view: one navigation item
// plus the minimal bridge page it opens. The ID is kept from the q2 shortcut on purpose: the host stores the
// user's pin as "<pluginId>/<id>", so renaming it would orphan an existing pin.
export const TOGGLE_ID = "project-view-reentry";
// Marks a history entry whose click already switched the view (stored in history.state, so it survives
// back/forward and reloads of that entry).
export const ENTRY_MARK = "ocProjectSidebarBridgeHandled";
export const PAGE_SIZE = 1000;
export const AUTO_REFRESH_MS = 20000;
