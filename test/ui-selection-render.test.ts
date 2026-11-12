import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView } from "./helpers/dom.ts";

test("snapshots apply all fields immediately, identical snapshots preserve DOM, empty/error recover", () => {
  dom();
  const view = makeView();
  const snapshot = { sessions: [row("one")], loading: false, error: null };
  view.updateSnapshot(snapshot, "", agents, []);
  const initial = view.element.querySelector(".oc-session-card");
  view.updateSnapshot(snapshot, "", agents, []);
  assert.equal(view.element.querySelector(".oc-session-card"), initial);
  view.updateSnapshot({ ...snapshot, sessions: [row("one", { hasActiveRun: true, projectId: "new", lastMessagePreview: "fresh" })] }, "one", agents, []);
  assert.equal(view.element.querySelector(".oc-project-card-title")!.textContent, "new");
  assert.ok(view.element.querySelector(".oc-session-card.is-running.is-selected"));
  assert.equal(view.element.querySelectorAll("button button, button input").length, 0);
  view.updateSnapshot({ sessions: [], loading: false, error: "unavailable" }, "", agents, []);
  assert.match(view.element.textContent, /unavailable/);
  view.updateSnapshot({ sessions: [], loading: false, error: null }, "", agents, []);
  assert.match(view.element.textContent, /Sin sesiones/);
  assert.equal(view.element.querySelector(".oc-loading-skeleton"), null);
  view.dispose();
});

test("external selection expands collapsed project and handles selector metacharacters", () => {
  dom(); const view = makeView(); const key = 'session["unsafe]';
  view.updateSessions([row(key)], "", agents);
  view.element.querySelector<HTMLButtonElement>(".oc-project-toggle-btn")!.click();
  assert.equal(view.element.querySelector(".oc-session-card"), null);
  view.setSelectedKey(key);
  assert.ok(view.element.querySelector(".oc-session-card.is-selected"));
  view.dispose();
});

test("initial persisted selection expands once when its row arrives, user collapse stays", () => {
  const { storage } = dom();
  storage.set("oc_project_sidebar_expanded", JSON.stringify(["collapsed:proj:project:p"]));
  const view = makeView({ initialSelectedKey: "one" });
  view.updateSessions([], "one", agents);
  view.updateSessions([row("one")], "one", agents);
  assert.ok(view.element.querySelector(".oc-session-card.is-selected"));
  view.element.querySelector<HTMLButtonElement>(".oc-project-toggle-btn")!.click();
  view.updateSessions([row("one", { hasActiveRun: true })], "one", agents);
  assert.equal(view.element.querySelector(".oc-session-card"), null);
  view.dispose();
});

test("selection and busy state distinguish agents sharing a raw session key", () => {
  dom();
  const view = makeView();
  const sessions = [row("global", { agentId: "a", projectId: "pa" }), row("global", { agentId: "b", projectId: "pb" })];
  const roster = new Map([['a', { id: 'a', name: 'A' }], ['b', { id: 'b', name: 'B' }]]);
  view.updateSnapshot({ sessions, loading: false, error: null }, "global", roster, [], "a");
  let selected = view.element.querySelectorAll<HTMLElement>(".oc-session-card.is-selected");
  assert.equal(selected.length, 1);
  assert.equal(selected[0].dataset.sessionIdentity, JSON.stringify(["a", "global"]));
  view.updateSnapshot({ sessions, loading: false, error: null }, "global", roster, [], "b");
  selected = view.element.querySelectorAll<HTMLElement>(".oc-session-card.is-selected");
  assert.equal(selected.length, 1);
  assert.equal(selected[0].dataset.sessionIdentity, JSON.stringify(["b", "global"]));
  view.setBusy(new Set([`session:${JSON.stringify(["a", "global"])}`]));
  const cards = Array.from(view.element.querySelectorAll<HTMLElement>(".oc-session-card"));
  assert.equal(cards.find(c => c.dataset.sessionIdentity === JSON.stringify(["a", "global"]))!.getAttribute("aria-busy"), "true");
  assert.equal(cards.find(c => c.dataset.sessionIdentity === JSON.stringify(["b", "global"]))!.getAttribute("aria-busy"), "false");
  view.updateSnapshot({ sessions, loading: false, error: null }, "global", roster, []);
  assert.equal(view.element.querySelectorAll(".oc-session-card.is-selected").length, 0, "ambiguous raw key must not select both agents");
  view.dispose();
});

test("local navigation ignores old host selection without reopening manually collapsed project", () => {
  dom(); const view = makeView();
  const rows = [row("old", { projectId: "A" }), row("new", { projectId: "B" })];
  const snapshot = { sessions: rows, loading: false, error: null };
  const update = (key: string, agent = "worker") => view.updateSnapshot(snapshot, key, agents, [], agent);
  const projectA = () => Array.from(view.element.querySelectorAll<HTMLElement>(".oc-project-card")).find(card => card.querySelector(".oc-project-card-title")?.textContent === "A")!;
  try {
    update("old");
    projectA().querySelector<HTMLElement>(".oc-project-toggle-btn")!.click();
    view.element.querySelector<HTMLElement>('[data-session-key="new"] .oc-session-select')!.click();
    update("old"); update("old");
    assert.ok(projectA().classList.contains("is-collapsed"));
    assert.ok(view.element.querySelector('[data-session-key="new"].is-selected'));
    update("new"); update("new");
    assert.ok(projectA().classList.contains("is-collapsed"));
    // A genuine subsequent external navigation must still reveal its destination.
    update("old");
    assert.ok(projectA().classList.contains("is-expanded"));
    assert.ok(view.element.querySelector('[data-session-key="old"].is-selected'));
  } finally { view.dispose(); }
});

test("agent-first host notification does not revert local cross-agent navigation", () => {
  dom(); const view = makeView();
  const known = new Map([...agents, ["other", { id: "other", name: "Other" }]]);
  const snapshot = { sessions: [row("old", { projectId: "A" }), row("new", { projectId: "B", agentId: "other" })], loading: false, error: null };
  try {
    view.updateSnapshot(snapshot, "old", known, [], "worker");
    const projectA = () => Array.from(view.element.querySelectorAll<HTMLElement>(".oc-project-card")).find(card => card.querySelector(".oc-project-card-title")?.textContent === "A")!;
    projectA().querySelector<HTMLElement>(".oc-project-toggle-btn")!.click();
    view.element.querySelector<HTMLElement>('[data-session-key="new"] .oc-session-select')!.click();
    view.updateSnapshot(snapshot, "old", known, [], "other");
    view.updateSnapshot(snapshot, "old", known, [], "worker");
    assert.ok(projectA().classList.contains("is-collapsed"));
    assert.ok(view.element.querySelector('[data-session-key="new"].is-selected'));
    view.updateSnapshot(snapshot, "new", known, [], "other");
    assert.ok(projectA().classList.contains("is-collapsed"));
  } finally { view.dispose(); }
});

test("irrelevant snapshot metadata and changes in another project retain DOM and mounted avatars", () => {
  dom(); let mounts = 0, disposed = 0;
  const view = makeView({ hostComponents: { mountAgentAvatar() { mounts++; return { dispose() { disposed++; } }; } } });
  const sessions = [row("one"), row("two", { projectId: "q" })];
  view.updateSessions(sessions, "", agents);
  const one = view.element.querySelector('[data-session-key="one"]')!;
  const avatar = one.querySelector(".oc-agent-avatar");
  const initialMounts = mounts;
  view.updateSessions(sessions.map(s => ({ ...s, totalTokens: 12345 })), "", agents);
  assert.equal(view.element.querySelector('[data-session-key="one"]'), one);
  assert.equal(mounts, initialMounts, "nonvisual SDK fields must not remount avatars");
  view.updateSessions([sessions[0], { ...sessions[1], label: "Changed" }], "", agents);
  assert.equal(view.element.querySelector('[data-session-key="one"]'), one);
  assert.equal(one.querySelector(".oc-agent-avatar"), avatar);
  assert.match(view.element.textContent, /Changed/);
  view.dispose(); assert.equal(mounts, disposed, "retained and removed branches release mounts exactly once");
});

test("nonvisual metadata skips grouping/render and selection updates only indexed destinations", () => {
  dom(); const view = makeView();
  const sessions = [row("first"), row("second")];
  view.updateSessions(sessions, "first", agents);
  const first = view.element.querySelector('[data-session-key="first"].oc-session-card')!;
  const groupHeader = view.element.querySelector(".oc-project-card-header");
  view.updateSessions(sessions.map(s => ({ ...s, totalTokens: 456 })), "first", agents);
  assert.equal(view.element.querySelector(".oc-project-card-header"), groupHeader);
  view.setSelectedKey("second", "worker");
  assert.equal(first.classList.contains("is-selected"), false);
  assert.ok(view.element.querySelector('[data-session-key="second"].is-selected'));
  view.updateSessions(sessions.map(s => ({ ...s, totalTokens: 789 })), "second", agents);
  assert.equal(view.element.querySelector(".oc-project-card-header"), groupHeader);
  view.dispose();
});
