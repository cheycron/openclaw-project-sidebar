import test from "node:test";
import { parseHTML } from "linkedom";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { bundle } from "./bundle.ts";

export const { default: plugin } = await bundle<{ default: any }>("src/control-ui.ts");

export const tick = () => new Promise(resolve => setImmediate(resolve));

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const row = (key: string, extra: Record<string, unknown> = {}) => ({ key, agentId: "worker", label: key, projectId: "p", ...extra }) as unknown as ControlUiSession;

export const ACTIVE = "oc_project_sidebar_projects_active";

// The single delegated capture click listener of the rail bridge: the only listener allowed with the plugin idle.
export const BRIDGE_LISTENER = ["document:click"];

// Counts everything that would keep a view alive after it leaves the screen.
export function env(initial: Record<string, string> = {}) {
  const { window, document } = parseHTML("<html><body></body></html>");
  const storage = new Map<string, string>(Object.entries(initial));
  const live = { intervals: new Set<unknown>(), timeouts: new Set<unknown>(), listeners: new Map<string, number>() };
  const realSetInterval = globalThis.setInterval, realClearInterval = globalThis.clearInterval;
  const realSetTimeout = globalThis.setTimeout, realClearTimeout = globalThis.clearTimeout;
  globalThis.setInterval = ((fn: any, ms: number) => { const id = realSetInterval(fn, ms); live.intervals.add(id); return id; }) as any;
  globalThis.clearInterval = ((id: any) => { live.intervals.delete(id); realClearInterval(id); }) as any;
  const track = (target: any, label: string) => {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target);
    target.addEventListener = (type: string, ...rest: any[]) => { live.listeners.set(`${label}:${type}`, (live.listeners.get(`${label}:${type}`) || 0) + 1); return add(type, ...rest); };
    target.removeEventListener = (type: string, ...rest: any[]) => { live.listeners.set(`${label}:${type}`, (live.listeners.get(`${label}:${type}`) || 0) - 1); return remove(type, ...rest); };
  };
  track(window, "window"); track(document, "document");
  Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, Event: window.Event,
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } });
  window.HTMLInputElement.prototype.select = () => {};
  const listenersLeft = () => [...live.listeners].filter(([, count]) => count > 0).map(([name]) => name);
  const restore = () => { globalThis.setInterval = realSetInterval; globalThis.clearInterval = realClearInterval; globalThis.setTimeout = realSetTimeout; globalThis.clearTimeout = realClearTimeout; };
  return { window, document, storage, live, listenersLeft, restore };
}

export function fakeHost(overrides: any = {}) {
  const observers: any[] = []; const calls: any[] = []; const selections: any[] = []; const subscribers = new Set<() => void>();
  let replacement: any = null;
  // Re-entry contributions: live registrations, saved pins and the call log.
  const pages = new Map<string, any>(); const navigation = new Map<string, any>(); const pins = new Set<string>(); const nav: string[] = [];
  const host: any = {
    connection: { connected: true, canRead: true, canAdmin: true, canWrite: true }, locale: overrides.locale,
    agents: { rows: [{ id: "worker", name: "Worker" }], refresh: async () => {}, selectedId: null,
      select() { calls.push(["agents.select"]); }, setScope() { calls.push(["agents.setScope"]); } },
    components: {}, basePath: "/", subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener); }; },
    sessions: { selectedKey: "", open(value: any) { calls.push(["open", value]); },
      observe(query: any, callback: any) {
        const observer: any = { query, disposed: false, callback: (next: any) => { if (!observer.disposed) callback(next); } };
        observers.push(observer);
        return { dispose() { observer.disposed = true; }, refresh: async () => {} };
      } },
    request: async (method: string, params: any) => {
      calls.push([method, params]);
      if (overrides.request) return overrides.request(method, params);
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      if (method === "projects.list") return { projects: [{ id: "p", displayName: "Project" }] };
      if (method === "sessions.create") return { ok: true, key: "created" };
      if (method === "sessions.list") return { sessions: overrides.rows || [] };
      return {};
    },
    navigation: { openPage() { throw new Error("never"); } },
    ui: { registerReplacement(value: any) { replacement = value; return () => { replacement = null; }; },
      registerPage(page: any) { nav.push(`page+${page.id}`); pages.set(page.id, page); return () => { nav.push(`page-${page.id}`); pages.delete(page.id); }; },
      // Like the host: a duplicate ID throws, so refreshing an item means disposing it first.
      registerNavigation(item: any) {
        if (navigation.has(item.id)) throw new Error(`Invalid or duplicate plugin UI contribution: ${item.id}`);
        nav.push(`nav+${item.id}`); navigation.set(item.id, item);
        return () => { nav.push(`nav-${item.id}`); if (navigation.get(item.id) === item) navigation.delete(item.id); };
      },
      pinNavigation(id: string) { nav.push(`pin+${id}`); if (navigation.has(id)) pins.add(id); },
      unpinNavigation(id: string) { nav.push(`pin-${id}`); pins.delete(id); },
      selectReplacement(surface: string, id: string | null) { selections.push([surface, id]); } },
  };
  const stop = plugin.activate(host);
  const controllers: AbortController[] = [];
  const mount = (presented = true) => {
    const container = document.createElement("div"); document.body.append(container);
    const controller = new AbortController(); controllers.push(controller);
    const handle = replacement.mount(container, { host, signal: controller.signal, props: {}, presented, mountDefault() { throw new Error("never"); } });
    return { container, handle, controller };
  };
  const count = (method: string) => calls.filter(([name]) => name === method).length;
  const mountPage = (id = "project-view-reentry") => {
    const container = document.createElement("div"); document.body.append(container);
    const controller = new AbortController(); controllers.push(controller);
    const handle = pages.get(id).mount(container, { host, signal: controller.signal, props: {}, presented: true, mountDefault() { throw new Error("never"); } });
    return { container, handle };
  };
  return { host, observers, calls, selections, subscribers, stop, mount, mountPage, pages, navigation, pins, nav, count, liveObservers: () => observers.filter(o => !o.disposed).length };
}

// ---- Permanent "Projects" button ---------------------------------------------------------------
export const TOGGLE = "project-view-reentry";

export const PINNED = "oc_project_sidebar_reentry_pinned";

export const PROJECT_VIEW = ["session-list", "project-sidebar-view"];

export const NATIVE_VIEW = ["session-list", null];

// Browser history model with state per entry. history.back() only records the call (the real traversal is
// asynchronous); the test performs the traversal with go() and, like the host, re-mounts the page with mountPage().
export function fakeHistory() {
  const entries: { state: any }[] = [{ state: null }]; let index = 0;
  const log = { back: 0, replace: [] as string[] };
  (window as any).history = {
    get length() { return entries.length; }, get state() { return entries[index]!.state; },
    pushState(state: any) { entries.splice(index + 1); entries.push({ state }); index++; },
    replaceState(state: any) { entries[index]!.state = state; },
    back() { log.back++; },
  };
  (window as any).location = { replace(url: string) { log.replace.push(url); } };
  return { log, go(delta: number) { index = Math.max(0, Math.min(entries.length - 1, index + delta)); },
    // What the host does when the user clicks the item: push a fresh entry (state {}) for the page.
    click() { (window as any).history.pushState({}); }, get index() { return index; }, get size() { return entries.length; } };
}
