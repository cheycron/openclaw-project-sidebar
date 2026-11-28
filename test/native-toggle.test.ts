import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE, BRIDGE_LISTENER, PINNED, TOGGLE, env, fakeHost, plugin, row, sleep, tick } from "./helpers/native-host.ts";

const ARCHIVED = "oc_project_sidebar_show_archived";

const transient = ["Session projection changed while preparing the listing. Retry the request.", "Project access changed while preparing the listing. Retry the request."];

test("first activation without preferences is native: item registered and pinned once, no selectReplacement, no RPC, observer, timer or listener", async () => {
  const e = env(); const fixture = fakeHost();
  try {
    await sleep(30);
    assert.equal(fixture.calls.length, 0);
    assert.equal(fixture.observers.length, 0);
    assert.equal(fixture.subscribers.size, 0);
    assert.equal(e.live.intervals.size, 0);
    assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
    assert.deepEqual(fixture.selections, [], "the host's own choice is never overridden");
    assert.ok(fixture.navigation.has(TOGGLE)); assert.ok(fixture.pages.has(TOGGLE));
    assert.equal(fixture.nav.filter(entry => entry === `pin+${TOGGLE}`).length, 1);
    assert.ok(fixture.pins.has(TOGGLE));
    assert.equal(e.storage.get(PINNED), "1");
    assert.equal(e.storage.get(ACTIVE), undefined, "nothing is saved until the user chooses");
    assert.equal(document.querySelectorAll("[class*=oc-]").length, 0);
  } finally { fixture.stop(); e.restore(); }
});

test("switching to the native list persists the choice and leaves no DOM, RPC, timer, observer or listener, but the button stays", async () => {
  const e = env({ [ACTIVE]: "1" }); const fixture = fakeHost({ rows: [row("one")] });
  try {
    assert.deepEqual(fixture.selections, [["session-list", "project-sidebar-view"]]);
    const { container, handle } = fixture.mount();
    await tick(); await tick();
    assert.ok(container.querySelector(".oc-project-sidebar"));
    assert.equal(fixture.liveObservers(), 1); assert.equal(e.live.intervals.size, 1);
    assert.ok(fixture.subscribers.size === 1); assert.ok(e.listenersLeft().length > 0);
    container.querySelector<HTMLButtonElement>(".oc-native-switch-btn")!.click();
    // The host reacts to selectReplacement(null) by unmounting the replacement.
    assert.deepEqual(fixture.selections.at(-1), ["session-list", null]);
    assert.equal(e.storage.get(ACTIVE), "0");
    assert.equal(fixture.liveObservers(), 0, "work stops right away, even before the host unmounts the view");
    handle.dispose(); container.remove();
    const before = fixture.calls.length;
    await sleep(1300);
    assert.equal(fixture.calls.length, before, "no RPC after leaving the plugin view");
    assert.equal(fixture.liveObservers(), 0);
    assert.equal(fixture.subscribers.size, 0);
    assert.equal(e.live.intervals.size, 0);
    assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
    assert.equal(document.querySelectorAll(".oc-project-sidebar, .oc-context-menu, .oc-agent-picker-menu, .oc-modal-backdrop").length, 0);
    assert.ok(fixture.navigation.has(TOGGLE) && fixture.pages.has(TOGGLE), "the button is permanent");
    assert.ok(!fixture.nav.includes(`pin-${TOGGLE}`));
    // The plugin never touched the host's agent selection or scope.
    assert.equal(fixture.count("agents.select") + fixture.count("agents.setScope"), 0);
  } finally { fixture.stop(); e.restore(); }
});

test("the choice survives a reload in both states; Customize UI choosing the plugin view marks it active", async () => {
  const e = env({ [ACTIVE]: "0" }); const fixture = fakeHost({ rows: [row("one")] });
  try {
    assert.deepEqual(fixture.selections, [], "native: selectReplacement is never called");
    await sleep(30);
    assert.equal(fixture.calls.length, 0); assert.equal(fixture.observers.length, 0); assert.equal(e.live.intervals.size, 0);
    // The user picks the plugin view in Plugins → Advanced → Customize UI: the host mounts it.
    const { container, handle } = fixture.mount();
    assert.equal(e.storage.get(ACTIVE), "1");
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Volver a la vista nativa", "the item follows the new state");
    assert.ok(fixture.pins.has(TOGGLE));
    await tick(); await tick();
    assert.ok(container.querySelector('[data-session-key="one"]'));
    handle.dispose();
    assert.equal(fixture.liveObservers(), 0);
  } finally { fixture.stop(); e.restore(); }
  const reloaded = env({ [ACTIVE]: "1" }); const next = fakeHost();
  try { assert.deepEqual(next.selections, [["session-list", "project-sidebar-view"]]); } finally { next.stop(); reloaded.restore(); }
});

test("an unpresented or aborted mount stops all background work and resumes on present", async () => {
  const e = env(); const fixture = fakeHost({ rows: [row("one")] });
  try {
    const { container, handle, controller } = fixture.mount(false);
    await sleep(30);
    assert.equal(fixture.calls.length, 0); assert.equal(fixture.liveObservers(), 0); assert.equal(e.live.intervals.size, 0);
    assert.equal(container.querySelector(".oc-project-sidebar")!.getAttribute("data-presented"), "false");
    handle.update({ presented: true });
    await tick(); await tick();
    assert.equal(fixture.liveObservers(), 1); assert.equal(e.live.intervals.size, 1);
    handle.update({ presented: false });
    assert.equal(fixture.liveObservers(), 0); assert.equal(e.live.intervals.size, 0); assert.equal(fixture.subscribers.size, 0);
    assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
    handle.update({ presented: true });
    assert.equal(fixture.liveObservers(), 1);
    controller.abort();
    assert.equal(fixture.liveObservers(), 0); assert.equal(e.live.intervals.size, 0); assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
    handle.dispose();
  } finally { fixture.stop(); e.restore(); }
});

test("sessions are listed without dock rows, archived rows only on demand and the choice persists", async () => {
  const e = env(); const fixture = fakeHost({ rows: [row("live"), row("old", { archived: true }), row("later", { snoozedUntil: Date.now() + 3600_000 })] });
  try {
    const { container, handle } = fixture.mount();
    await tick(); await tick();
    assert.equal(fixture.observers[0].query.excludeDock, true);
    assert.equal(fixture.observers[0].query.archived, false);
    const first = fixture.calls.find(([method]) => method === "sessions.list")[1];
    assert.equal(first.excludeDock, true); assert.equal(first.archived, false);
    assert.ok(container.querySelector('[data-session-key="live"]'));
    assert.equal(container.querySelector('[data-session-key="old"]'), null);
    assert.equal(container.querySelector('[data-session-key="later"]'), null);
    container.querySelector<HTMLButtonElement>(".oc-archived-toggle-btn")!.click();
    await tick(); await tick();
    assert.equal(e.storage.get(ARCHIVED), "1");
    assert.equal(fixture.observers[0].disposed, true);
    assert.equal(fixture.observers.at(-1).query.archived, "all");
    assert.equal(fixture.observers.at(-1).query.excludeDock, true);
    const last = fixture.calls.filter(([method]) => method === "sessions.list").at(-1)[1];
    assert.equal(last.archived, "all"); assert.equal(last.excludeDock, true);
    assert.ok(container.querySelector('[data-session-key="old"]'));
    assert.ok(container.querySelector('[data-session-key="later"]'));
    handle.dispose();
    // Reload: the filter is restored from the browser profile.
    const second = fakeHost({ rows: [] }); second.mount(); await tick();
    assert.equal(second.observers[0].query.archived, "all");
    second.stop();
  } finally { fixture.stop(); e.restore(); }
});

test("projects.list retries only the two transient listing errors, at most twice, and stops on disposal", async () => {
  for (const message of transient) {
    const e = env(); let attempts = 0;
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") { if (++attempts <= 2) throw new Error(`UNAVAILABLE: ${message}`); return { projects: [{ id: "p", displayName: "Recovered" }] }; }
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      return { sessions: [row("one")] };
    } });
    try {
      const { container, handle } = fixture.mount();
      await sleep(1250);
      assert.equal(attempts, 3, message);
      assert.match(container.textContent!, /Recovered/);
      assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
      handle.dispose();
    } finally { fixture.stop(); e.restore(); }
  }
  { // Any other failure is not retried.
    const e = env(); let attempts = 0;
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") { attempts++; throw new Error("UNAVAILABLE: something else"); }
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      return { sessions: [row("one")] };
    } });
    try { fixture.mount(); await sleep(1250); assert.equal(attempts, 1); } finally { fixture.stop(); e.restore(); }
  }
  { // Persistent transient failures give up after the bounded retries.
    const e = env(); let attempts = 0;
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") { attempts++; throw new Error(`UNAVAILABLE: ${transient[0]}`); }
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      return { sessions: [] };
    } });
    try { fixture.mount(); await sleep(1500); assert.equal(attempts, 3); } finally { fixture.stop(); e.restore(); }
  }
  { // Leaving the view cancels a pending retry.
    const e = env(); let attempts = 0;
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") { attempts++; throw new Error(`UNAVAILABLE: ${transient[1]}`); }
      if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
      return { sessions: [] };
    } });
    try {
      const { handle } = fixture.mount(); await sleep(60);
      assert.equal(attempts, 1);
      handle.dispose();
      await sleep(1200);
      assert.equal(attempts, 1, "no retry after the view was dismissed");
    } finally { fixture.stop(); e.restore(); }
  }
});

test("session creation sends displayName, never label, and a double click creates once", async () => {
  const e = env(); let release: any;
  const fixture = fakeHost({ request(method: string) {
    if (method === "sessions.create") return new Promise(resolve => { release = () => resolve({ ok: true, key: "created" }); });
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    if (method === "projects.list") return { projects: [{ id: "p", displayName: "Project" }] };
    return { sessions: [row("one")] };
  } });
  try {
    const { container } = fixture.mount();
    await tick(); await tick();
    container.querySelector<HTMLElement>(".oc-project-more-btn")!.click();
    document.querySelector<HTMLElement>(".oc-project-add-btn")!.click();
    const item = document.querySelector<HTMLElement>(".oc-agent-picker-item")!;
    item.click(); item.click(); await tick();
    assert.equal(fixture.count("sessions.create"), 1);
    const params = fixture.calls.find(([method]) => method === "sessions.create")[1];
    assert.equal(params.displayName, "Project - Worker");
    assert.equal(Object.hasOwn(params, "label"), false);
    assert.equal(params.projectId, "p");
    release(); await tick(); await tick();
    assert.deepEqual(fixture.calls.find(([method]) => method === "open")[1], { sessionKey: "created", agentId: "worker" });
  } finally { fixture.stop(); e.restore(); }
});

test("prune revalidation keeps excluding dock rows", async () => {
  const e = env();
  const candidates = [row("done", { createdVia: "spawn", status: "done", sessionId: "id" })];
  const fixture = fakeHost({ rows: candidates, request(method: string, params: any) {
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    if (method === "projects.list") return { projects: [] };
    if (method === "sessions.list") return { sessions: params.search ? [{ ...candidates[0], sessionId: "id", updatedAt: 1 }] : candidates };
    return {};
  } });
  try {
    const { container } = fixture.mount();
    await tick(); await tick();
    container.querySelector<HTMLButtonElement>("button[aria-label='Todos']")!.click();
    container.querySelector<HTMLElement>(".oc-project-more-btn")!.click();
    const prune = document.querySelector<HTMLElement>(".oc-prune-btn")!; prune.click(); prune.click();
    await tick(); await tick(); await tick();
    const revalidation = fixture.calls.filter(([method, params]) => method === "sessions.list" && params?.search).at(-1)!;
    assert.equal(revalidation[1].excludeDock, true);
  } finally { fixture.stop(); e.restore(); }
});

test("unsupported project edit message is localized", async () => {
  const e = env(); const fixture = fakeHost({ locale: "en", rows: [row("s1", { projectId: "obsidian" })], request(method: string) {
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    if (method === "projects.list") return { projects: [{ id: "obsidian", displayName: "obsidian", repoRoot: "/x/obsidian" }] };
    return { sessions: [row("s1", { projectId: "obsidian" })] };
  } });
  try {
    const { container } = fixture.mount();
    await tick(); await tick();
    container.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
    document.querySelector<HTMLButtonElement>(".oc-project-edit-btn")!.click();
    const modal = document.querySelector(".oc-modal-card")!;
    modal.querySelector<HTMLInputElement>("input")!.value = "Renamed";
    modal.querySelector<HTMLButtonElement>(".oc-modal-btn-primary")!.click();
    await tick(); await tick();
    assert.match(document.querySelector(".oc-modal-error-banner")!.textContent!, /no safe way to edit registered projects/);
  } finally { fixture.stop(); e.restore(); }
});
