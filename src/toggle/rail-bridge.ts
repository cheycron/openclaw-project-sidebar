// Narrow, defensive DOM bridge that lets the pinned "Projects" item behave like one more view of the host's
// sidebar rail (open/closed aware). The public SDK exposes neither the collapsed state nor a control for it, and a
// navigation item can only navigate to a page, so this module reads the host's own rail DOM and drives the host's
// own buttons. It never touches private state.
//
// Host evidence (control-ui bundle of 2026.11.3, control-ui-boot-shared-*.js):
//   rail button  : <button class="sidebar-rail__button" data-navigation-view="pages|sessions|online"
//                  aria-pressed="navigationVisible && !navigationCollapsed && navigationView === view">
//   its click    : let same = navigationView === view; navigationView = view;
//                  if (!mobile && (same && view !== "online" || navigationCollapsed)) onToggleSidebar()
//                  => same view while open closes, closed opens, another view only switches.
//   the host itself finds the active rail button with `[data-navigation-view][aria-pressed="true"]`
//   (toggleNavigationSurface); aria-pressed is thus the host's own, stable open/active signal. It is read on the
//   Sessions button: pressed = sidebar open on the Sessions view (where the plugin replacement lives).
//   pinned plugin item: <div class="sidebar-rail__pin" data-sidebar-entry="plugin:<pluginId>/<id>"><a class="nav-item" href>
//   mobile       : `.shell--mobile-nav`; the sidebar is a drawer, the rail click does not toggle it and the host's
//                  nav toggle (`.shell-chrome-controls__nav-toggle`, `.topbar-nav-toggle`, `.chat-pane__nav-toggle`) does.
// Everything is optional: when a selector is missing the bridge declines (the click then follows the ordinary
// path to the bridge page) and warns once.
// Hosts whose repeated Sessions click keeps an open section open (2026.12.1-beta.1: `if (sessionsPressed()) return`,
// collapse only through Mod+B / the shell toggle) cannot be closed this way: the bridge notices that aria-pressed
// stayed "true", stops asking the host to close and keeps the project view open (the host's own model), once.
// It never synthesizes shortcuts or calls private toggles.
export interface RailBridgeOptions {
  /** Value of data-sidebar-entry of the plugin's pinned item. */
  entryKey: string;
  isProjectsActive: () => boolean;
  /** Persist + select the plugin view / the native view. */
  showProjects: () => void;
  showNative: () => void;
  warn?: (message: string) => void;
}
export interface RailBridge { update(): void; sync(): void; dispose(): void }

const SESSIONS = '[data-navigation-view="sessions"]';
// 2026.11.10 phones (merged chat chrome) use `.mobile-header__navigation` and keep a hidden `.topbar-nav-toggle`;
// 2026.12.1-beta.1 also renders a `.topbar-nav-toggle.topbar-back` *back* button, which must never be clicked.
const NAV_TOGGLES = ".shell-chrome-controls__nav-toggle, .topbar-nav-toggle, .chat-pane__nav-toggle, .mobile-header__navigation";
const NOT_A_TOGGLE = ".topbar-back";
const plain = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
const isElement = (value: unknown): value is Element => !!value && typeof (value as Element).closest === "function";

export function createRailBridge(options: RailBridgeOptions, doc: Document = document): RailBridge {
  let internal = false;
  let warned = false;
  // Set once a close request left the Sessions button pressed: from then on open+plugin is a no-op.
  let collapseUnsupported = false;
  let verifyTimer: ReturnType<typeof setTimeout> | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | null = null;
  let disposed = false;
  let watched: Element | null = null;
  let markedAnchor: Element | null = null;
  let markedSessions: HTMLElement | null = null;
  const warnOnce = (message: string) => {
    if (warned) return;
    warned = true;
    (options.warn ?? ((text: string) => console.warn(`[project-sidebar] ${text}`)))(message);
  };

  const sessionsButton = () => doc.querySelector<HTMLElement>(SESSIONS);
  const pressed = (element: Element | null) => element?.getAttribute("aria-pressed") === "true";
  const mobile = () => !!doc.querySelector(".shell.shell--mobile-nav");
  const click = (element: HTMLElement) => {
    internal = true;
    try { element.click(); } finally { internal = false; }
  };
  // Driving the host's Sessions button lets the host move focus to it (now or on its next tick). On desktop the
  // Projects item stays in the rail, so focus goes back to the item the user activated, if it had it.
  const keepFocus = (origin: HTMLElement | null) => {
    if (!origin || doc.activeElement !== origin) return () => {};
    const restore = () => {
      if (disposed || !origin.isConnected || doc.activeElement === origin) return;
      const active = doc.activeElement;
      if (!active || active === doc.body || active === sessionsButton()) origin.focus({ preventScroll: true });
    };
    return () => {
      restore();
      if (focusTimer !== undefined) clearTimeout(focusTimer);
      focusTimer = setTimeout(() => { focusTimer = undefined; restore(); }, 0);
    };
  };

  // Reflect "plugin view on screen" on the rail: our item looks active, the native Sessions button does not.
  // Only host classes and an inline style are used (no stylesheet), and everything is undone in clear().
  const clear = () => {
    if (markedAnchor) { markedAnchor.classList.remove("nav-item--active"); markedAnchor.removeAttribute("aria-current"); markedAnchor = null; }
    if (markedSessions) { markedSessions.style.removeProperty("background"); markedSessions.style.removeProperty("color"); markedSessions = null; }
  };
  const sync = () => {
    if (disposed) return;
    const sessions = sessionsButton();
    const entry = doc.querySelector(`[data-sidebar-entry="${options.entryKey}"]`);
    const anchor = entry?.querySelector("a") ?? null;
    // Re-registering the item (label refresh) makes the host re-create its element: follow its container.
    const container = entry?.parentElement ?? null;
    if (observer && container && container !== watched) { watched = container; observer.observe(container, { childList: true, subtree: true }); }
    const on = options.isProjectsActive() && pressed(sessions);
    if (!on) { clear(); return; }
    if (markedAnchor !== anchor) { if (markedAnchor) { markedAnchor.classList.remove("nav-item--active"); markedAnchor.removeAttribute("aria-current"); } markedAnchor = anchor; }
    if (anchor) { anchor.classList.add("nav-item--active"); anchor.setAttribute("aria-current", "page"); }
    if (markedSessions !== sessions) { markedSessions?.style.removeProperty("background"); markedSessions?.style.removeProperty("color"); markedSessions = sessions; }
    if (sessions) { sessions.style.setProperty("background", "transparent"); sessions.style.setProperty("color", "var(--muted)"); }
  };
  // Observe only while the project view is the chosen one; in native mode nothing is observed or marked.
  const update = () => {
    if (disposed) return;
    if (!options.isProjectsActive()) { observer?.disconnect(); observer = null; watched = null; clear(); return; }
    if (!observer && typeof MutationObserver === "function" && doc.body) {
      observer = new MutationObserver(records => {
        if (records.some(record => record.type === "childList" || (isElement(record.target) && record.target.hasAttribute("data-navigation-view")))) sync();
      });
      observer.observe(doc.body, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    }
    sync();
  };

  // The host may update aria-pressed synchronously or on its next tick; only a press that survives both counts.
  const requestCollapse = (sessions: HTMLElement) => {
    click(sessions);
    if (!pressed(sessions) || verifyTimer !== undefined) return;
    verifyTimer = setTimeout(() => {
      verifyTimer = undefined;
      if (disposed || !sessions.isConnected || !pressed(sessions)) return;
      collapseUnsupported = true;
      (options.warn ?? ((text: string) => console.warn(`[project-sidebar] ${text}`)))(
        "This OpenClaw build keeps an open sidebar open on a repeated Sessions click; the Projects button stays on the project view.",
      );
      sync();
    }, 0);
  };

  const onOurItem = (event: MouseEvent): boolean => {
    const sessions = sessionsButton();
    const projects = options.isProjectsActive();
    const open = pressed(sessions);
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    if (!sessions) { warnOnce("Sidebar rail not found; the Projects button falls back to its bridge page."); return false; }
    if (mobile()) {
      if (projects && open) {
        const toggles = Array.from(doc.querySelectorAll<HTMLElement>(NAV_TOGGLES)).filter(element => !element.matches(NOT_A_TOGGLE));
        const toggle = toggles.find(element => typeof element.getClientRects !== "function" || element.getClientRects().length > 0) ?? toggles[0];
        if (!toggle) { warnOnce("Sidebar toggle not found; the Projects button falls back to its bridge page."); return false; }
        stop(); click(toggle); return true;
      }
      stop(); if (!projects) options.showProjects();
      if (!open) click(sessions);
      sync(); return true;
    }
    stop();
    const anchor = isElement(event.target) ? event.target.closest<HTMLElement>("a, button") : null;
    const refocus = keepFocus(anchor);
    if (projects && open) {                          // open + plugin: the host's own "same view" click closes it
      if (!collapseUnsupported) requestCollapse(sessions);
    } else {
      if (!projects) options.showProjects();           // open + native: switch, stays open
      if (!open) click(sessions);                      // closed (or another rail view): open on the Sessions view
    }
    refocus();
    sync();
    return true;
  };

  const onClick = (event: MouseEvent) => {
    if (internal || disposed || !isElement(event.target) || !plain(event)) return;
    const entry = event.target.closest("[data-sidebar-entry]");
    if (entry && entry.getAttribute("data-sidebar-entry") === options.entryKey) { onOurItem(event); return; }
    // Native Sessions button, only while the plugin view is the chosen one.
    if (!options.isProjectsActive()) return;
    const sessions = event.target.closest(SESSIONS);
    if (!sessions) return;
    const open = pressed(sessions);
    options.showNative();
    // Open + plugin: the host would close the sidebar (same view); it must stay open on the native list.
    // Closed or on another rail view: the host's own click opens/switches.
    if (open) { event.preventDefault(); event.stopPropagation(); }
    sync();
  };
  doc.addEventListener("click", onClick as EventListener, true);

  return {
    update, sync,
    dispose() {
      if (disposed) return;
      clear();
      disposed = true;
      if (verifyTimer !== undefined) { clearTimeout(verifyTimer); verifyTimer = undefined; }
      if (focusTimer !== undefined) { clearTimeout(focusTimer); focusTimer = undefined; }
      observer?.disconnect(); observer = null; watched = null;
      doc.removeEventListener("click", onClick as EventListener, true);
    },
  };
}
