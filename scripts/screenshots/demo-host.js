// Runs inside the demo page. Simulates the Control UI host (the same surface test/helpers/fake-host.ts fakes)
// with fictional data, activates the real plugin bundle and mounts its real replacement view.
(() => {
  const { AGENTS, PROJECTS, SESSIONS } = window.__DEMO__;
  const now = Date.now();
  const rows = SESSIONS.map(({ minutesAgo, parentOf, ...session }) => ({
    ...session,
    ...(parentOf ? { parentSessionKey: parentOf } : {}),
    sessionId: `sid-${session.key.slice(-4)}`,
    updatedAt: now - minutesAgo * 60000,
    lastActivityAt: now - minutesAgo * 60000,
  }));
  const listFor = query => rows.filter(row => query?.archived === "all" || !row.archived);
  const listeners = new Set();
  let replacement = null;
  const selectedKey = rows[0].key;

  const host = {
    connection: { connected: true, canRead: true, canAdmin: true, canWrite: true },
    locale: "en",
    agents: { rows: AGENTS, refresh: async () => {}, selectedId: null, select() {}, setScope() {} },
    components: {},
    basePath: "/",
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    sessions: {
      selectedKey,
      open() {},
      refresh: async () => {},
      observe(query, callback) {
        let disposed = false;
        setTimeout(() => { if (!disposed) callback({ loading: false, error: null, result: { sessions: listFor(query), hasMore: false, totalCount: listFor(query).length } }); }, 0);
        return { dispose() { disposed = true; }, refresh: async () => {} };
      },
    },
    request: async (method, params) => {
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      if (method === "projects.list") return { projects: PROJECTS };
      if (method === "sessions.list") { const sessions = listFor(params); return { sessions, hasMore: false, totalCount: sessions.length }; }
      return {};
    },
    navigation: { openPage() {} },
    ui: {
      registerAction: () => () => {},
      registerPage: () => () => {},
      registerNavigation: () => () => {},
      pinNavigation() {},
      unpinNavigation() {},
      selectReplacement() {},
      registerReplacement(value) { replacement = value; return () => {}; },
    },
  };

  const plugin = window.ProjectSidebarPlugin.default;
  plugin.activate(host);
  const container = document.querySelector(".sidebar-shell__body");
  replacement.mount(container, {
    host, signal: new AbortController().signal, props: {}, presented: true,
    mountDefault() { throw new Error("mountDefault is never used"); },
  });
  window.__demoReady = true;
})();
