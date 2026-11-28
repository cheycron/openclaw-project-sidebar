import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, tick, plugin } from "./helpers/dom.ts";
import { fakeHost, standalone } from "./helpers/fake-host.ts";

test("host grows live query, ignores late old snapshots, refreshes own subscription", async () => {
  dom(); const fixture = fakeHost();
  const { container } = fixture.mount();
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [], hasMore: true, totalCount: 300 } });
  await tick();
  assert.match(container.textContent, /Sin sesiones/);
  assert.match(container.textContent, /0 de 300/);
  container.querySelector<HTMLButtonElement>(".oc-load-more-btn")!.click();
  await tick();
  assert.equal(fixture.observers[1].query.limit, 2000);
  assert.equal(fixture.observers[0].disposed, true);
  fixture.observers[1].callback({ loading: false, error: null, result: { sessions: [row("latest")], hasMore: false, totalCount: 1 } });
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("obsolete")] } });
  assert.match(container.textContent, /latest/); assert.doesNotMatch(container.textContent, /obsolete/);
  container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!.click(); await tick();
  assert.equal(fixture.refreshed(), 1);
  fixture.stop();
});

test("contextual create uses registered id and mutation errors remain visible, deduplicated", async () => {
  dom(); let resolvePatch: any;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return Promise.resolve({ projects: [{ id: "p", displayName: "Project" }] });
    if (method === "sessions.create") return Promise.resolve({ ok: true, key: "created" });
    if (method === "sessions.list") return { sessions: [row("one")] };
    if (method === "sessions.patch") return new Promise((_resolve, reject) => { resolvePatch = reject; });
    return Promise.resolve({});
  } });
  const { container } = fixture.mount();
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("one")] } });
  await tick(); await tick();
  container.querySelector<HTMLElement>(".oc-project-more-btn")!.click();
  document.querySelector<HTMLElement>(".oc-project-add-btn")!.click();
  document.querySelector<HTMLElement>(".oc-agent-picker-item")!.click();
  await tick();
  const creation = fixture.calls.find(([method]: any) => method === "sessions.create")[1];
  assert.equal(creation.projectId, "p"); assert.ok(creation.idempotencyKey);
  assert.equal(fixture.calls.find(([method]: any) => method === "open")[1].sessionKey, "created");
  container.querySelector<HTMLElement>(".oc-action-more")!.click();
  const pin = document.querySelector<HTMLElement>(".oc-action-pin")!;
  pin.click();
  await tick();
  assert.equal(fixture.calls.filter(([method]: any) => method === "sessions.patch").length, 1);
  assert.equal(container.querySelector<HTMLButtonElement>(".oc-action-more")!.disabled, true);
  assert.match(container.textContent, /Operación en curso/);
  resolvePatch(new Error("permission denied")); await tick();
  assert.match(container.textContent, /permission denied/);
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("one")] } });
  assert.match(container.textContent, /permission denied/);
  assert.equal(fixture.refreshed(), 2);
  fixture.stop();
});

test("prune rechecks terminal identity and revision, refreshes after partial failure", async () => {
  const { window } = dom();
  const fixture = fakeHost({ request(method: string, params: any) {
    if (method === "projects.list") return { projects: [] };
    if (method === "sessions.list") return { sessions: [row(params.search, { createdVia: "spawn", status: params.search === "changed" ? "running" : "done", sessionId: `id-${params.search}`, updatedAt: 123 })] };
    if (method === "sessions.delete" && params.key === "fails") throw new Error("revision conflict");
    return {};
  } });
  const { container } = fixture.mount();
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: ["ok", "changed", "fails", "replaced"].map(key => row(key, { createdVia: "spawn", status: "done", sessionId: key === "replaced" ? "id-original" : `id-${key}` })) } });
  const allBtn = container.querySelector<HTMLButtonElement>("button[aria-label='Todos']")!;
  allBtn.click();
  container.querySelector<HTMLElement>(".oc-project-more-btn")!.click();
  const prune = document.querySelector<HTMLElement>(".oc-prune-btn")!; prune.click(); prune.click(); await tick(); await tick();
  const deletes = fixture.calls.filter(([method]: any) => method === "sessions.delete");
  assert.deepEqual(deletes.map(([, value]: any) => value.key), ["ok", "fails"]);
  assert.equal(deletes[0][1].expectedSessionId, "id-ok");
  assert.equal(deletes[0][1].expectedSessionUpdatedAt, 123);
  assert.equal(fixture.refreshed(), 1);
  assert.match(container.textContent, /1 eliminadas; 3 no eliminadas/);
  assert.match(container.textContent, /reemplazada después de la confirmación/);
  fixture.stop();
});

test("non-admin delete surfaces permission and makes no destructive request", async () => {
  const { window } = dom(); const fixture = fakeHost(); fixture.host.connection.canAdmin = false;
  const { container } = fixture.mount();
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("one")] } });
  container.querySelector<HTMLElement>(".oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
  const remove = container.querySelector<HTMLElement>(".oc-action-delete")!;
  remove.click(); remove.click(); await tick();
  assert.equal(fixture.calls.filter(([method]: any) => method === "sessions.delete").length, 0);
  assert.match(container.textContent, /operator.admin/);
  fixture.stop();
});

test("admin delete removes session only after confirmed sessions.delete", async () => {
  const { window } = dom(); const fixture = fakeHost();
  const { container } = fixture.mount();
  fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("to-delete", { sessionId: "confirmed-session" }), row("keep")] } });
  assert.equal(container.querySelectorAll(".oc-session-card").length, 2);
  container.querySelector<HTMLElement>("[data-session-key='to-delete'] .oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
  const remove = container.querySelector<HTMLElement>("[data-session-key='to-delete'] .oc-action-delete")!;
  remove.click();
  remove.click();
  await tick();
  assert.equal(container.querySelectorAll(".oc-session-card").length, 1);
  assert.equal(container.querySelector("[data-session-key='to-delete']"), null);
  await tick();
  assert.deepEqual(fixture.calls.filter(([method]) => method === "sessions.delete"), [["sessions.delete", {
    key: "to-delete", agentId: "worker", deleteTranscript: true, expectedSessionId: "confirmed-session",
  }]]);
  fixture.stop();
});

test("admin delete fails closed when the confirmed row has no server identity", async () => {
  const { window } = dom(); const fixture = fakeHost();
  const { container } = fixture.mount();
  try {
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("one")] } });
    container.querySelector<HTMLElement>(".oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
    const remove = container.querySelector<HTMLElement>(".oc-action-delete")!;
    remove.click(); remove.click(); await tick();
    assert.equal(fixture.calls.some(([method]) => method === "sessions.delete"), false);
    assert.match(container.textContent, /no se eliminó nada/);
  } finally { fixture.stop(); }
});

test("editing an existing registered project preserves its registry and reports unsupported edit", async () => {
  dom();
  const fixture = fakeHost({
    request(method: string) {
      if (method === "projects.list") {
        return Promise.resolve({
          projects: [{ id: "notes-memory", displayName: "notes-memory", repoRoot: "/srv/vault/bin/notes-memory" }],
        });
      }
      if (method === "projects.remove") return Promise.resolve({ removed: true });
      if (method === "projects.register") return Promise.resolve({ ok: true });
      return Promise.resolve({});
    },
  });
  const { container } = fixture.mount();
  await tick(); await tick();
  fixture.observers[0].callback({
    loading: false,
    error: null,
    result: { sessions: [row("s1", { projectId: "notes-memory" })] },
  });
  container.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const editBtn = document.querySelector<HTMLButtonElement>(".oc-project-edit-btn")!;
  assert.ok(editBtn);
  editBtn.click();

  const modal = document.querySelector(".oc-modal-card")!;
  const nameInput = modal.querySelector<HTMLInputElement>("input[placeholder='Nombre del proyecto']")!;
  nameInput.value = "Obsidian Memory";
  modal.querySelector<HTMLButtonElement>(".oc-modal-btn-primary")!.click();
  await tick();

  assert.equal(fixture.calls.some(([m]: any) => m === "projects.remove" || m === "projects.register"), false);
  assert.match(document.querySelector(".oc-modal-error-banner")!.textContent!, /edición segura/);

  fixture.stop();
});

test("RPC retains history across truncated observer snapshots and reconciles external removal", async () => {
  dom(); let rows = [row("live"), row("history")];
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return { projects: [] };
    if (method === "sessions.list") return { sessions: rows, totalCount: rows.length };
    return {};
  } });
  try {
    const { container } = fixture.mount(); await tick(); await tick();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("live", { label: "updated" })] } });
    assert.ok(container.querySelector('[data-session-key="history"]'));
    assert.match(container.textContent, /updated/);
    await new Promise(resolve => setTimeout(resolve, 180));
    rows = [];
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [] } });
    await new Promise(resolve => setTimeout(resolve, 180));
    assert.equal(container.querySelectorAll(".oc-session-card").length, 0);
  } finally { fixture.stop(); }
});

test("failed delete retains session and reports error even when reconciliation fails", async () => {
  const { window } = dom(); let failRefresh = false;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return { projects: [] };
    if (method === "sessions.list") { if (failRefresh) throw new Error("RPC offline"); return { sessions: [row("keep", { sessionId: "confirmed-kept" })] }; }
    if (method === "sessions.delete") { failRefresh = true; throw new Error("delete denied"); }
    return {};
  } });
  try {
    const { container } = fixture.mount(); await tick(); await tick();
    container.querySelector<HTMLElement>(".oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
    const remove = container.querySelector<HTMLElement>(".oc-action-delete")!;
    remove.click(); remove.click(); await tick(); await tick();
    assert.ok(container.querySelector('[data-session-key="keep"]'));
    assert.match(container.textContent, /delete denied/);
    assert.match(container.textContent, /RPC offline/);
  } finally { fixture.stop(); }
});

test("agent plus navigates to native new route with row agent and base path, never plugin page or a hardcoded origin", async () => {
  const { window } = dom();
  (window as any).location = { origin: "https://example.test", href: "" };
  const fixture = fakeHost();
  let pluginNavigation = 0;
  fixture.host.navigation = { openPage() { pluginNavigation++; } };
  fixture.host.basePath = "/workspace/";
  fixture.host.agents.rows = [{ id: "bob", name: "Bob" }, { id: "ivan", name: "Ivan" }];
  try {
    await tick(); const { container } = fixture.mount();
    container.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
    container.querySelector<HTMLButtonElement>('.oc-agent-new-session-btn[data-agent-id="bob"]')!.click();
    assert.equal(window.location.href, "/workspace/new?agent=bob");
    assert.equal(pluginNavigation, 0);
    fixture.host.basePath = "/";
    container.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
    container.querySelector<HTMLButtonElement>('.oc-agent-new-session-btn[data-agent-id="ivan"]')!.click();
    assert.equal(window.location.href, "/new?agent=ivan");
    assert.equal(pluginNavigation, 0);
  } finally { fixture.stop(); }
});

test("contextual color palette patches the exact session and supports clearing without opening it", async () => {
  dom(); const fixture = fakeHost();
  fixture.host.components.resolveAppearanceColor = (value: string) => value === "purple" ? "#a855f7" : "#123abc";
  try {
    const { container } = fixture.mount();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("global", { color: "purple" })] } });
    await tick();
    container.querySelector<HTMLElement>(".oc-action-more")!.click();
    const palette = document.querySelector(".oc-context-color-palette")!;
    assert.equal(palette.querySelectorAll("button").length, 9);
    assert.equal(palette.querySelector('[data-color="purple"]')!.getAttribute("aria-pressed"), "true");
    palette.querySelector<HTMLButtonElement>('[data-color="blue"]')!.click();
    await tick(); await tick();
    const patches = () => fixture.calls.filter(([method]: any) => method === "sessions.patch");
    assert.deepEqual(patches()[0][1], { key: "global", agentId: "worker", color: "blue" });
    assert.equal(document.querySelector(".oc-context-menu"), null);
    assert.equal(fixture.calls.some(([method]: any) => method === "open"), false);
    container.querySelector<HTMLElement>(".oc-action-more")!.click();
    document.querySelector<HTMLButtonElement>('.oc-context-color-swatch[data-color="none"]')!.click();
    await tick(); await tick();
    assert.deepEqual(patches()[1][1], { key: "global", agentId: "worker", color: null });
  } finally { fixture.stop(); }
});

test("agent panel survives present updates and remounts; expanded branch survives background changes", async () => {
  dom(); const fixture = fakeHost();
  try {
    const sessions = [standalone("agent:worker:main"), standalone("extra")];
    const { container, handle } = fixture.mount();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions } });
    await tick(); await tick();
    container.querySelector<HTMLButtonElement>(".oc-agent-sessions-toggle")!.click();
    container.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
    const panel = container.querySelector<HTMLElement>(".oc-agent-dropdown-panel")!;
    const headerAvatar = container.querySelector(".oc-agents-group-body .oc-agent-avatar");
    handle.update({ presented: true });
    assert.equal(container.querySelector<HTMLElement>(".oc-agent-dropdown-panel"), panel);
    assert.notEqual(panel.style.display, "none");
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: sessions.map(s => ({ ...s, totalTokens: 333 })) } });
    assert.equal(container.querySelector(".oc-agent-dropdown-panel"), panel);
    assert.equal(container.querySelector(".oc-agents-group-body .oc-agent-avatar"), headerAvatar);
    assert.ok(container.querySelector(".oc-session-card"));
    // A host remount builds a fresh view: the old one leaves no DOM behind.
    handle.dispose(); container.remove();
    assert.equal(document.querySelectorAll(".oc-project-sidebar").length, 0);
    const remounted = fixture.mount();
    assert.equal(document.querySelectorAll(".oc-project-sidebar").length, 1);
    assert.ok(remounted.container.querySelector(".oc-agent-dropdown-panel"));
  } finally { fixture.stop(); }
});

test("session click opens exact destination once without preliminary agent navigation", async () => {
  dom(); const fixture = fakeHost(); let agentSelections = 0;
  fixture.host.agents.select = () => { agentSelections++; };
  try {
    const { container } = fixture.mount();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("destination")] } });
    await tick();
    container.querySelector<HTMLButtonElement>(".oc-session-select")!.click();
    assert.equal(agentSelections, 0, "opening an identified session must not first navigate to the agent");
    assert.deepEqual(fixture.calls.filter(([method]: any[]) => method === "open"), [
      ["open", { sessionKey: "destination", agentId: "worker" }],
    ]);
    assert.ok(container.querySelector(".oc-session-card.is-selected"));
  } finally { fixture.stop(); }
});

test("observer field-only changes do not schedule repeated membership RPCs", async () => {
  dom(); const fixture = fakeHost();
  try {
    fixture.mount();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("live")] } });
    await new Promise(resolve => setTimeout(resolve, 200));
    const before = fixture.calls.filter(([method]: any[]) => method === "sessions.list").length;
    for (let i = 0; i < 5; i++) fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [row("live", { label: `Live ${i}` })] } });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(fixture.calls.filter(([method]: any[]) => method === "sessions.list").length, before);
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [] } });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(fixture.calls.filter(([method]: any[]) => method === "sessions.list").length, before + 1);
  } finally { fixture.stop(); }
});

test("concurrent passive refreshes share one RPC and explicit refresh follows the in-flight response", async () => {
  const { window } = dom(); let release: ((value: any) => void) | undefined; let requests = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return { projects: [] };
    if (method === "sessions.list") {
      requests++;
      if (requests === 1) return new Promise(resolve => { release = resolve; });
      return { sessions: [row("fresh")] };
    }
    return {};
  } });
  try {
    const { container } = fixture.mount();
    window.dispatchEvent(new window.Event("focus"));
    window.dispatchEvent(new window.Event("focus"));
    assert.equal(requests, 1);
    container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!.click();
    await tick(); assert.equal(requests, 1);
    release!({ sessions: [row("stale")] });
    await tick(); await tick();
    assert.equal(requests, 2, "manual refresh must read after an earlier in-flight response");
    assert.ok(container.querySelector('[data-session-key="fresh"]'));
    assert.equal(container.querySelector('[data-session-key="stale"]'), null);
  } finally { fixture.stop(); }
});

test("opening a bottom agent preserves scroll across host remount and focus", async () => {
  dom(); const fixture = fakeHost();
  try {
    const first = fixture.mount();
    fixture.observers[0].callback({ loading: false, error: null, result: { sessions: [standalone("agent:worker:main")] } });
    await tick(); await tick();
    const content = first.container.querySelector<HTMLElement>(".oc-sidebar-content")!;
    content.scrollTop = 740;
    content.dispatchEvent(new Event("scroll"));
    first.container.querySelector<HTMLButtonElement>(".oc-agent-main-btn")!.click();
    assert.equal(content.scrollTop, 740);
    first.handle.dispose();
    first.container.remove();
    // The view is destroyed on unmount (no plugin DOM may linger); only the scroll offset is carried over.
    assert.equal(document.querySelector(".oc-project-sidebar"), null);
    const next = fixture.mount();
    const content2 = next.container.querySelector<HTMLElement>(".oc-sidebar-content")!;
    assert.notEqual(content2, content);
    assert.equal(content2.scrollTop, 740);
    const search = next.container.querySelector<HTMLInputElement>(".oc-search-input")!;
    let focusOptions: FocusOptions | undefined;
    search.focus = (options?: FocusOptions) => { focusOptions = options; if (!options?.preventScroll) content2.scrollTop = 0; };
    next.handle.focus();
    assert.equal(content2.scrollTop, 740);
    assert.equal(focusOptions?.preventScroll, true);
  } finally { fixture.stop(); }
});
