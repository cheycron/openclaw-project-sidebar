import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView, tick } from "./helpers/dom.ts";

test("prune only terminal subagents and cleans avatars, picker and global listeners", () => {
  const { window, document } = dom(); let live = 0; let globalKeys = 0;
  const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
  window.addEventListener = (type: string, ...args: any[]) => { if (type === "keydown") globalKeys++; return (add as any)(type, ...args); };
  window.removeEventListener = (type: string, ...args: any[]) => { if (type === "keydown") globalKeys--; return (remove as any)(type, ...args); };
  let pruned: any[] = [];
  const view = makeView({ hostComponents: { mountAgentAvatar() { live++; return { dispose() { live--; } }; } }, onPruneSubagents(rows: any[]) { pruned = rows; } });
  view.updateSessions([row("direct"), row("cron", { createdVia: "cron", status: "done" }), row("system", { createdVia: "internal", status: "done" }), row("idle", { createdVia: "spawn" }), row("running", { createdVia: "spawn", status: "running" }), row("terminal", { createdVia: "spawn", status: "done" })], "", agents);
  const allBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Todos']")!;
  allBtn.click();
  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const prune = document.querySelector<HTMLButtonElement>(".oc-prune-btn")!;
  assert.match(prune.title, /1/); prune.click();
  assert.match(prune.innerHTML, /Borrar/); prune.click();
  assert.deepEqual(pruned.map(row => row.key), ["terminal"]);
  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  document.querySelector<HTMLButtonElement>(".oc-project-add-btn")!.click();
  assert.ok(document.querySelector(".oc-agent-picker-menu"));
  view.dispose();
  assert.equal(globalKeys, 0); assert.equal(live, 0);
  assert.equal(document.querySelector(".oc-agent-picker-menu"), null);
});

test("footer prune all cleans prunable sessions across projects", async () => {
  dom();
  let prunedSessions = null as any[] | null;
  const view = makeView({
    locale: "es",
    onPruneSubagents: (sessions: any[]) => { prunedSessions = sessions; },
  });

  const agents = new Map([["agent-1", { name: "Agent 1" }]]);
  const s1 = row("s1", { projectId: "P1", createdVia: "spawn", status: "done", hasActiveRun: false });
  const s2 = row("s2", { projectId: "P2", createdVia: "spawn", status: "failed", hasActiveRun: false });
  const s3 = row("s3", { projectId: "P1", createdVia: "spawn", status: "running", hasActiveRun: true });

  view.updateSessions([s1, s2, s3], "", agents);

  const pruneAllBtn = view.element.querySelector<HTMLButtonElement>(".oc-prune-all-btn")!;
  assert.ok(pruneAllBtn);
  assert.equal(pruneAllBtn.title, "Limpiar 2 tareas cerradas");

  // First click initiates confirmation
  pruneAllBtn.click();
  assert.ok(pruneAllBtn.classList.contains("is-confirming"));
  assert.equal(pruneAllBtn.title, "¿Limpiar 2 tareas cerradas?");
  assert.equal(prunedSessions, null);

  // Second click confirms and executes prune
  pruneAllBtn.click();
  await tick();

  assert.ok(prunedSessions);
  assert.equal((prunedSessions as any[]).length, 2);
  assert.deepEqual((prunedSessions as any[]).map((s: any) => s.key).sort(), ["s1", "s2"]);

  view.dispose();
});

test("footer prune requires a new confirmation when a row is replaced under the same key", async () => {
  dom(); const batches: string[][] = [];
  const view = makeView({ onPruneSubagents: (rows: any[]) => { batches.push(rows.map(row => row.sessionId)); } });
  const closed = (sessionId: string) => row("same-key", { createdVia: "spawn", status: "done", sessionId });
  try {
    view.updateSessions([closed("old-id")], "", agents);
    const erase = view.element.querySelector<HTMLButtonElement>(".oc-prune-all-btn")!;
    erase.click();
    view.updateSessions([closed("new-id")], "", agents);
    erase.click(); await tick();
    assert.deepEqual(batches, [], "a replacement requires its own confirmation");
    erase.click(); await tick();
    assert.deepEqual(batches, [["new-id"]]);
  } finally { view.dispose(); }
});

test("filter toolbar renders all, active, older, tasks, unread buttons and supports toggle back to all", () => {
  dom();
  const view = makeView();
  const filterGroup = view.element.querySelector(".oc-filter-switch-group")!;
  const buttons = filterGroup.querySelectorAll<HTMLButtonElement>(".oc-segmented-btn");
  assert.equal(buttons.length, 5, "Toolbar includes an explicit tasks filter");

  const allBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Todos']")!;
  const activeBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Activos']")!;
  const olderBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Viejas']")!;
  const unreadBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='No leídos']")!;

  assert.ok(allBtn);
  assert.ok(activeBtn);
  assert.ok(olderBtn);
  assert.ok(unreadBtn);

  // Default is 'all'
  assert.ok(allBtn.classList.contains("is-active"), "All button should be active by default");
  assert.ok(!activeBtn.classList.contains("is-active"));
  assert.ok(!olderBtn.classList.contains("is-active"));
  assert.ok(!unreadBtn.classList.contains("is-active"));

  // Click active -> active becomes active
  activeBtn.click();
  assert.ok(!allBtn.classList.contains("is-active"));
  assert.ok(activeBtn.classList.contains("is-active"));

  // Click active again -> toggles back to all
  activeBtn.click();
  assert.ok(allBtn.classList.contains("is-active"), "Toggling active button reverts to all");
  assert.ok(!activeBtn.classList.contains("is-active"));

  // Click older -> older becomes active
  olderBtn.click();
  assert.ok(!allBtn.classList.contains("is-active"));
  assert.ok(olderBtn.classList.contains("is-active"));

  // Click older again -> toggles back to all
  olderBtn.click();
  assert.ok(allBtn.classList.contains("is-active"), "Toggling older button reverts to all");
  assert.ok(!olderBtn.classList.contains("is-active"));

  // Click unread -> unread becomes active
  unreadBtn.click();
  assert.ok(!allBtn.classList.contains("is-active"));
  assert.ok(unreadBtn.classList.contains("is-active"));

  // Click unread again -> toggles back to all
  unreadBtn.click();
  assert.ok(allBtn.classList.contains("is-active"), "Toggling unread button reverts to all");
  assert.ok(!unreadBtn.classList.contains("is-active"));

  view.dispose();
});

test("global prune includes nested terminal descendants", async () => {
  dom(); let candidates: any[] = [];
  const view = makeView({ onPruneSubagents: async (rows: any[]) => { candidates = rows; } });
  view.updateSessions([row("root"), row("child", { parentSessionKey: "root", createdVia: "spawn", status: "done" }), row("grandchild", { parentSessionKey: "child", createdVia: "spawn", status: "failed" })], "", agents);
  view.element.querySelector<HTMLElement>(".oc-prune-all-btn")!.click();
  view.element.querySelector<HTMLElement>(".oc-prune-all-btn")!.click(); await tick();
  assert.deepEqual(candidates.map(row => row.key).sort(), ["child", "grandchild"]);
  view.dispose();
});
