import { row, agents, plugin } from "./dom.ts";

export function fakeHost(overrides: any = {}) {
  const observers: any[] = []; const calls: any[] = []; const listeners = new Set<() => void>(); let replacement: any = null; let refreshed = 0;
  const selections: any[] = [];
  const host: any = {
    connection: { connected: true, canRead: true, canAdmin: true, canWrite: true, ...overrides.connection }, agents: { rows: [{ id: "worker", name: "Worker" }], refresh: async () => {} },
    components: {}, basePath: "/", subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    sessions: { selectedKey: "", open(value: any) { calls.push(["open", value]); }, refresh: async () => { throw new Error("wrong refresh"); },
      observe(query: any, callback: any) { const observer: any = { query, disposed: false }; observer.callback = (next: any) => { if (!observer.disposed) observer.snapshot = next.result; callback(next); }; observers.push(observer); return {
        dispose() { observer.disposed = true; }, refresh: async () => { refreshed++; overrides.onRefresh?.(); },
      }; },
    },
    request: async (method: string, params: any) => {
      calls.push([method, params]);
      if (overrides.request) return overrides.request(method, params);
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      if (method === "projects.list") return { projects: [{ id: "p", displayName: "Project" }] };
      if (method === "sessions.create") return { ok: true, key: "created" };
      if (method === "sessions.list") { await Promise.resolve(); return { sessions: observers.at(-1)?.snapshot?.sessions || [], hasMore: observers.at(-1)?.snapshot?.hasMore, totalCount: observers.at(-1)?.snapshot?.totalCount }; }
      return {};
    },
    ui: {
      registerAction() { return () => {}; },
      registerPage() { return () => {}; },
      registerNavigation() { return () => {}; },
      pinNavigation() {},
      unpinNavigation() {},
      selectReplacement(surface: string, id: string | null) { selections.push([surface, id]); },
      registerReplacement(value: any) { replacement = value; return () => {}; },
    },
  };
  const stop = plugin.activate(host);
  const controller = new AbortController();
  const mount = (context: any = {}) => {
    const container = document.createElement("div"); document.body.append(container);
    const handle = replacement.mount(container, { host, signal: controller.signal, props: {}, presented: overrides.presented ?? true, mountDefault() { throw new Error("mountDefault must never be used"); }, ...context });
    return { container, handle };
  };
  return { host, observers, calls, selections, listeners, stop, mount, controller, notify: () => { for (const listener of listeners) listener(); }, refreshed: () => refreshed };
}

export const standalone = (key: string, extra = {}) => row(key, { projectId: "", ...extra });
