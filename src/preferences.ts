// Browser-profile preferences. The host does not persist replacement selection (it
// belongs to the current browser runtime), so the plugin remembers the choices that must
// survive a reload: "the project view is active" and "show archived sessions".
//
// Native first: OpenClaw's own session list is the default. The plugin view is opt-in.
export const STORAGE_KEY_PROJECTS_ACTIVE = "oc_project_sidebar_projects_active";
export const STORAGE_KEY_SHOW_ARCHIVED = "oc_project_sidebar_show_archived";
// Written by q1/q2 builds with the opposite meaning ("1" = native, default project view).
export const LEGACY_STORAGE_KEY_NATIVE_PREFERENCE = "oc_project_sidebar_native_preference";
// Written by 0.1.x builds, where "native" meant "mount the host list inside our container".
const LEGACY_STORAGE_KEY_VIEW_MODE = "oc_project_sidebar_view_mode";

function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

function writeFlag(key: string, value: boolean): void {
  try {
    if (value) localStorage.setItem(key, "1");
    else localStorage.setItem(key, "0");
  } catch {
    // Private mode or quota: the preference simply stays in memory for this runtime.
  }
}

// Whether the user chose the project view. Default (no saved value): false → the host's native list.
// Migration, once: a q1/q2 profile that stored "0" had explicitly been using the project view, so it keeps
// it (active=true); any other legacy value ("1", garbage) and every profile without a legacy key stay native.
// The legacy key is always removed, and a value already saved under the new key is never overwritten.
export function loadProjectsActive(): boolean {
  try {
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_NATIVE_PREFERENCE);
    if (legacy !== null) {
      if (legacy === "0" && localStorage.getItem(STORAGE_KEY_PROJECTS_ACTIVE) === null) writeFlag(STORAGE_KEY_PROJECTS_ACTIVE, true);
      localStorage.removeItem(LEGACY_STORAGE_KEY_NATIVE_PREFERENCE);
    }
    // The 0.1.x in-container toggle is intentionally not migrated: it never meant "use the project view".
    localStorage.removeItem?.(LEGACY_STORAGE_KEY_VIEW_MODE);
  } catch { /* storage unavailable: defaults apply */ }
  return readFlag(STORAGE_KEY_PROJECTS_ACTIVE);
}
export const saveProjectsActive = (value: boolean) => writeFlag(STORAGE_KEY_PROJECTS_ACTIVE, value);
// Whether the permanent "Projects" sidebar button was already pinned in this browser profile. The pin is
// offered once, so a later manual removal by the user stays removed after a reload. The key predates the
// button (it was the q2 native-mode shortcut) and keeps its name on purpose: "1" there means the pin was
// already offered, "0"/absent means it was not, which is exactly the right meaning for the button.
export const STORAGE_KEY_TOGGLE_PINNED = "oc_project_sidebar_reentry_pinned";
export const loadTogglePinned = () => readFlag(STORAGE_KEY_TOGGLE_PINNED);
export const saveTogglePinned = (value: boolean) => writeFlag(STORAGE_KEY_TOGGLE_PINNED, value);
export const loadShowArchived = () => readFlag(STORAGE_KEY_SHOW_ARCHIVED);
export const saveShowArchived = (value: boolean) => writeFlag(STORAGE_KEY_SHOW_ARCHIVED, value);
