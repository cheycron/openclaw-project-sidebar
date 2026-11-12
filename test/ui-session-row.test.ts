import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView, tick, closeActiveContextMenu } from "./helpers/dom.ts";

test("rename is once-only, preserves draft during refresh and uses sibling input", () => {
  const { window } = dom(); let renames = 0;
  const view = makeView({ onRenameSession() { renames++; } });
  view.updateSessions([row("one")], "", agents);
  view.element.querySelector<HTMLElement>(".oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
  const input = view.element.querySelector<HTMLInputElement>("input.oc-inline-rename-input")!;
  input.value = "Draft";
  view.updateSessions([row("one", { hasActiveRun: true })], "", agents);
  assert.equal(view.element.querySelector("input.oc-inline-rename-input"), input);
  assert.equal(view.element.querySelectorAll("button input").length, 0);
  const enter = new window.Event("keydown"); Object.defineProperty(enter, "key", { value: "Enter" });
  input.dispatchEvent(enter); input.dispatchEvent(new window.Event("blur"));
  assert.equal(renames, 1);
  assert.ok(view.element.querySelector(".oc-session-card.is-running"));
  view.dispose();
});

test("copy button writes session key to clipboard and triggers visual feedback", async () => {
  dom();
  let copiedText = "";
  let hookCalledKey = "";
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: async (text: string) => {
        copiedText = text;
      },
    },
    configurable: true,
    writable: true,
  });

  const sessionKey = "agent:heidi:dashboard:e8492020-0000";
  const view = makeView({
    onCopySessionId(session: any) {
      hookCalledKey = session.key;
    },
  });
  view.updateSessions([row(sessionKey)], "", agents);

  const moreBtn = view.element.querySelector<HTMLButtonElement>(".oc-action-more")!;
  assert.ok(moreBtn, "More options button should be rendered in session card");
  moreBtn.click();

  const copyBtn = document.querySelector<HTMLButtonElement>(".oc-action-copy")!;
  assert.ok(copyBtn, "Copy button should be rendered in session context menu");
  assert.match(copyBtn.textContent!, /Copiar ID de sesión/);

  copyBtn.click();
  await tick();

  assert.equal(copiedText, sessionKey);
  assert.equal(hookCalledKey, sessionKey);

  view.dispose();
});

test("double click enters inline edit mode with save, delete, and cancel buttons", async () => {
  const { window } = dom();
  let renamedTitle = "";
  const view = makeView({
    onRenameSession(s: any, newTitle: string) {
      renamedTitle = newTitle;
    },
    onDeleteSession() {},
    onTogglePin() {},
  });
  view.updateSessions([row("s-edit", { label: "Original" })], "", agents);

  // In normal state: only the more button is present in actions wrapper
  const card = view.element.querySelector<HTMLElement>(".oc-session-card")!;
  assert.ok(card.querySelector(".oc-action-more"), "More button should be present in default state");
  assert.equal(card.querySelector(".oc-action-pin"), null, "Pin button should not be present in default state");
  assert.equal(card.querySelector(".oc-action-copy"), null, "Copy button should not be present in default state");
  assert.equal(card.querySelector(".oc-action-rename"), null, "Rename button should not be present in default state");
  assert.equal(card.querySelector(".oc-action-delete"), null, "Delete button should not be present in default state");

  // Double click to enter edit mode
  const select = card.querySelector<HTMLElement>(".oc-session-select")!;
  select.dispatchEvent(new window.Event("dblclick"));
  assert.ok(card.classList.contains("is-editing"));

  // In edit mode: Save, Delete, Cancel buttons are present
  const saveBtn = card.querySelector<HTMLButtonElement>(".oc-action-save")!;
  const deleteBtn = card.querySelector<HTMLButtonElement>(".oc-action-delete")!;
  const cancelBtn = card.querySelector<HTMLButtonElement>(".oc-action-cancel")!;
  const input = card.querySelector<HTMLInputElement>("input.oc-inline-rename-input")!;
  assert.ok(saveBtn, "Save button should exist in edit mode");
  assert.ok(deleteBtn, "Delete button should exist in edit mode");
  assert.ok(cancelBtn, "Cancel button should exist in edit mode");
  assert.ok(input, "Rename input should exist in edit mode");

  // Test Cancel
  cancelBtn.click();
  assert.equal(card.classList.contains("is-editing"), false, "Cancel should exit edit mode");
  assert.ok(card.querySelector(".oc-action-more"));
  assert.equal(card.querySelector(".oc-action-save"), null);

  // Re-enter edit mode and Save
  select.dispatchEvent(new window.Event("dblclick"));
  const input2 = card.querySelector<HTMLInputElement>("input.oc-inline-rename-input")!;
  input2.value = "Updated Title";
  card.querySelector<HTMLButtonElement>(".oc-action-save")!.click();

  assert.equal(renamedTitle, "Updated Title");
  assert.equal(card.classList.contains("is-editing"), false);

  view.dispose();
});

test("renders delegation tree in UI with toggleable chevron, delegation badge, and active status", () => {
  const { window } = dom();
  const view = makeView();

  const sessions = [
    row("root-session", {
      projectId: "P1",
      label: "Root session",
      createdVia: "operator",
    }),
    row("child-session", {
      projectId: "P1",
      parentSessionKey: "root-session",
      label: "Child subtask",
      createdVia: "spawn",
      status: "running",
      hasActiveRun: true,
    }),
  ];

  view.updateSessions(sessions, "", agents);

  // Root item should have tree classes and chevron
  const rootTreeItem = view.element.querySelector<HTMLElement>(".oc-session-tree-item.oc-item-root")!;
  assert.ok(rootTreeItem, "Root tree item exists");

  const chevron = rootTreeItem.querySelector<HTMLElement>(".oc-session-chevron")!;
  assert.ok(chevron, "Chevron button exists for parent with children");

  const badge = rootTreeItem.querySelector<HTMLElement>(".oc-delegation-badge")!;
  assert.ok(badge, "Delegation badge exists");
  assert.ok(badge.classList.contains("has-active"), "Badge has active class because child is running");
  assert.ok(badge.querySelector(".oc-pulse-dot"), "Badge includes pulse dot animation");

  // Initially collapsed in 'all' view
  assert.equal(rootTreeItem.querySelector(".oc-session-children"), null, "Children collapsed initially");

  // Toggle chevron to expand
  chevron.click();
  const childrenContainer = view.element.querySelector<HTMLElement>(".oc-session-children")!;
  assert.ok(childrenContainer, "Children container rendered after expanding chevron");
  const childRow = childrenContainer.querySelector<HTMLElement>(".oc-session-card[data-session-key='child-session']")!;
  assert.ok(childRow, "Child session rendered inside children container");
  assert.ok(childRow.classList.contains("is-delegation"), "Child row has is-delegation class");

  // Clicking active filter auto-expands delegation trees with active runs
  const activeBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Activos']")!;
  activeBtn.click();
  const autoExpandedChildren = view.element.querySelector<HTMLElement>(".oc-session-children");
  assert.ok(autoExpandedChildren, "Active filter auto-expands branches with active children");

  view.dispose();
});

test("session context menu opens on more button or right click and performs actions", async () => {
  const { window, document } = dom();
  let deletedKey = "";
  let pinnedKey = "";
  const view = makeView({
    onDeleteSession(s: any) {
      deletedKey = s.key;
    },
    onTogglePin(s: any) {
      pinnedKey = s.key;
    },
  });

  const sessionRow = row("ctx-session", { agentId: "erin", label: "Architecture review" });
  view.updateSessions([sessionRow], "", agents);

  const card = view.element.querySelector<HTMLElement>(".oc-session-card")!;
  assert.ok(card);

  // 1. Open context menu via more button
  const moreBtn = card.querySelector<HTMLButtonElement>(".oc-action-more")!;
  assert.ok(moreBtn, "More options button exists");
  moreBtn.click();

  let menu = document.querySelector<HTMLElement>(".oc-context-menu")!;
  assert.ok(menu, "Context menu rendered in document");
  assert.match(menu.textContent || "", /Architecture review/);

  // Check pin action
  const pinItem = menu.querySelector<HTMLButtonElement>(".oc-context-pin")!;
  assert.ok(pinItem);
  pinItem.click();
  assert.equal(pinnedKey, "ctx-session");
  assert.equal(document.querySelector(".oc-context-menu"), null, "Menu closes after clicking pin");

  // 2. Open context menu via right click (contextmenu event)
  const ctxEvent = new window.Event("contextmenu");
  Object.assign(ctxEvent, { clientX: 100, clientY: 150 });
  card.dispatchEvent(ctxEvent);
  menu = document.querySelector<HTMLElement>(".oc-context-menu")!;
  assert.ok(menu, "Context menu opened via right click");
  assert.equal(menu.style.left, "100px");

  // Check rename action
  const renameItem = menu.querySelector<HTMLButtonElement>(".oc-context-rename")!;
  assert.ok(renameItem);
  renameItem.click();
  assert.equal(document.querySelector(".oc-context-menu"), null);
  assert.ok(card.classList.contains("is-editing"), "Rename triggers inline edit mode");

  // Cancel inline rename to test delete
  card.querySelector<HTMLButtonElement>(".oc-action-cancel")!.click();
  assert.equal(card.classList.contains("is-editing"), false);

  // 3. Open context menu and test Delete confirmation
  moreBtn.click();
  menu = document.querySelector<HTMLElement>(".oc-context-menu")!;
  assert.ok(menu);
  const deleteItem = menu.querySelector<HTMLButtonElement>(".oc-context-delete")!;
  assert.ok(deleteItem);

  // First click triggers confirmation
  deleteItem.click();
  assert.ok(deleteItem.classList.contains("is-confirming"));
  assert.equal(deletedKey, "", "Not deleted on first click");

  // Second click executes delete
  deleteItem.click();
  assert.equal(deletedKey, "ctx-session");
  assert.equal(document.querySelector(".oc-context-menu"), null);

  view.dispose();
});

test("background session updates do not dismiss active context menu or agent picker", () => {
  dom();
  const view = makeView();
  view.updateSessions([row("s1", { label: "Original Session" })], "", agents);

  // 1. Open context menu
  const moreBtn = view.element.querySelector<HTMLButtonElement>(".oc-action-more")!;
  moreBtn.click();
  assert.ok(document.querySelector(".oc-context-menu"), "Context menu should be open");

  // Simulate an incoming session update from host polling/heartbeat
  view.updateSessions([row("s1", { label: "Updated Session from Polling" }), row("s2", { label: "New Background Session" })], "", agents);

  // Context menu must remain open and not be destroyed
  assert.ok(document.querySelector(".oc-context-menu"), "Context menu must remain open during background updates");

  // Close context menu
  closeActiveContextMenu();
  assert.equal(document.querySelector(".oc-context-menu"), null);

  // Now deferred render should have applied the updated session labels
  assert.match(view.element.textContent!, /Updated Session from Polling/);

  // 2. Open agent picker menu from project header
  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  document.querySelector<HTMLButtonElement>(".oc-project-add-btn")!.click();
  assert.ok(document.querySelector(".oc-agent-picker-menu"), "Agent picker should be open");

  // Simulate another background update
  view.updateSessions([row("s1", { label: "Third Session State" })], "", agents);
  assert.ok(document.querySelector(".oc-agent-picker-menu"), "Agent picker must remain open during background updates");

  view.dispose();
});

test("parent session waiting for child session is rendered as running (green indicator)", () => {
  dom();
  const view = makeView();
  view.updateSessions([
    row("parent-sess", {
      label: "Parent Coordinator",
      status: "idle",
      hasActiveRun: false,
    }),
    row("child-sess", {
      label: "Child Worker",
      parentSessionKey: "parent-sess",
      status: "running",
      hasActiveRun: true,
      createdVia: "spawn",
    }),
  ], "", agents);

  const parentCard = view.element.querySelector<HTMLElement>(".oc-session-card[data-session-key='parent-sess']")!;
  assert.ok(parentCard, "Parent card must exist");
  assert.ok(parentCard.classList.contains("is-running"), "Parent card must have is-running class (green border)");
  assert.ok(parentCard.classList.contains("has-active-child"), "Parent card must have has-active-child class");

  const avatar = parentCard.querySelector<HTMLElement>(".oc-agent-avatar")!;
  assert.ok(avatar.classList.contains("is-running"), "Parent avatar must have is-running class (green halo)");
  // Sessions do not have annoying hover tooltips
  assert.equal(avatar.title, "", "Session avatar must not have a tooltip");
  assert.equal(parentCard.title, "", "Session card row must not have a tooltip");

  view.dispose();
});

test("session cards and mini avatars do not have hover tooltips", () => {
  dom();
  const view = makeView();
  view.updateSessions([
    row("sess-1", { agentId: "erin", title: "My Session", hasActiveRun: true }),
    row("sess-2", { agentId: "erin", title: "Idle Session" }),
  ], "", agents);

  const cards = view.element.querySelectorAll<HTMLElement>(".oc-session-card");
  assert.equal(cards.length, 2);

  for (const card of cards) {
    // Card itself must not have a tooltip
    assert.equal(card.title, "", "Session card must not have title attribute");
    // Avatar must not have a tooltip
    const av = card.querySelector<HTMLElement>(".oc-agent-avatar")!;
    assert.ok(av);
    assert.equal(av.title, "", "Session avatar must not have title attribute");
  }

  view.dispose();
});

test("session hierarchy places delegation button on the left and renders inline dot and unread badge", () => {
  dom();
  const view = makeView();

  const sessions = [
    row("parent-1", {
      projectId: "P1",
      agentId: "erin",
      title: "Parent Orchestration",
      hasActiveRun: true,
      unread: true,
    }),
    row("child-1", {
      projectId: "P1",
      agentId: "selina",
      title: "Subagent Task",
      parentSessionKey: "parent-1",
      hasActiveRun: true,
    }),
  ];

  view.updateSessions(sessions, "", agents);

  const parentTreeItem = view.element.querySelector<HTMLElement>(".oc-session-tree-item.oc-item-root")!;
  assert.ok(parentTreeItem, "Root tree item exists");

  const parentCard = parentTreeItem.querySelector<HTMLElement>(".oc-session-card")!;
  assert.ok(parentCard, "Parent session card exists");

  // Left delegation chevron button is the first child in parent card
  const delegBtn = parentCard.querySelector<HTMLElement>(".oc-delegation-btn")!;
  assert.ok(delegBtn, "Delegation button exists");
  assert.equal(parentCard.firstElementChild, delegBtn, "Delegation button is positioned as first child on the left");

  // Active running session has glowing halo on avatar
  const runningAvatar = parentCard.querySelector(".oc-agent-avatar.is-running");
  assert.ok(runningAvatar, "Active running session avatar should have is-running class");

  // Unread badge pill is rendered with message count
  const unreadPill = parentCard.querySelector(".oc-pill-messages");
  assert.ok(unreadPill, "Unread session should render compact message pill");

  // Expand delegation button and verify nested children container
  delegBtn.click();

  const childrenContainer = view.element.querySelector<HTMLElement>(".oc-session-children");
  assert.ok(childrenContainer, "Subagent tree container should be rendered after expanding chevron");
  const childRow = childrenContainer.querySelector<HTMLElement>('[data-session-key="child-1"]');
  assert.ok(childRow, "Child session should be inside .oc-session-children container");

  view.dispose();
});

test("renders two-row layout with avatar dropdown overlay for sub-sessions and right-side meta/actions", () => {
  dom();
  const view = makeView();

  const sessions = [
    row("parent-sess", {
      projectId: "P1",
      agentId: "erin",
      label: "Full system orchestration",
      hasActiveRun: true,
      updatedAt: Date.now() - 7200000,
    }),
    row("child-sess", {
      projectId: "P1",
      agentId: "selina",
      label: "Scrape target directory",
      parentSessionKey: "parent-sess",
      updatedAt: Date.now() - 3600000,
    }),
    row("solo-sess", {
      projectId: "P1",
      agentId: "alice",
      label: "Solo task without subagents",
      updatedAt: Date.now() - 1800000,
    }),
  ];

  view.updateSessions(sessions, "", agents);

  // 1. Parent session with children: Avatar wrapper has dropdown capabilities
  const parentCard = view.element.querySelector<HTMLElement>('[data-session-key="parent-sess"]')!;
  assert.ok(parentCard);

  const parentAvatarWrap = parentCard.querySelector<HTMLElement>(".oc-session-avatar-wrap")!;
  assert.ok(parentAvatarWrap);
  assert.ok(parentAvatarWrap.classList.contains("oc-delegation-btn"), "Parent avatar wrap functions as delegation button");
  assert.ok(parentAvatarWrap.querySelector(".oc-avatar-dropdown-chevron"), "Dropdown chevron overlay exists inside avatar wrap");

  // 2. Solo session without children: Avatar wrapper is normal, no dropdown
  const soloCard = view.element.querySelector<HTMLElement>('[data-session-key="solo-sess"]')!;
  assert.ok(soloCard);
  const soloAvatarWrap = soloCard.querySelector<HTMLElement>(".oc-session-avatar-wrap")!;
  assert.ok(soloAvatarWrap);
  assert.equal(soloAvatarWrap.classList.contains("oc-delegation-btn"), false, "Solo session avatar is not a dropdown button");
  assert.equal(soloAvatarWrap.querySelector(".oc-avatar-dropdown-chevron"), null);

  // 3. Two-row layout structure in parent card
  const content = parentCard.querySelector<HTMLElement>(".oc-session-content")!;
  assert.ok(content);

  // Row 1: Agent name in bold
  const row1 = content.querySelector<HTMLElement>(".oc-session-card-title")!;
  assert.ok(row1);
  const agentName = row1.querySelector<HTMLElement>(".oc-session-agent-name")!;
  assert.ok(agentName);
  assert.equal(agentName.textContent, "Erin");

  // Row 2: Description or Session Title (smaller font)
  const row2 = content.querySelector<HTMLElement>(".oc-session-desc-row")!;
  assert.ok(row2);
  const titleText = row2.querySelector<HTMLElement>(".oc-session-title-text")!;
  assert.ok(titleText);
  assert.equal(titleText.textContent, "Full system orchestration");

  // 4. Right side: Meta showing timeAgo and actions container
  const meta = parentCard.querySelector<HTMLElement>(".oc-session-meta")!;
  assert.ok(meta);
  const time = meta.querySelector<HTMLElement>(".oc-session-time")!;
  assert.ok(time);
  assert.equal(time.textContent, "2h");

  const actions = parentCard.querySelector<HTMLElement>(".oc-session-actions")!;
  assert.ok(actions, "Actions container exists for hover display");

  // 5. Clicking avatar triggers dropdown expand
  assert.equal(view.element.querySelector(".oc-session-children"), null, "Children collapsed initially");
  parentAvatarWrap.click();
  const children = view.element.querySelector<HTMLElement>(".oc-session-children");
  assert.ok(children, "Sub-sessions expand when clicking avatar with subagents");

  view.dispose();
});

test("context menu metadata stays literal text, preserving static icons and labels", async () => {
  dom();
  const payload = '<img src=x onerror="window.__injected=1"> & <svg onload="x">';
  const view = makeView({ onRegisterProject() {}, onTogglePin() {}, onRenameSession() {} });
  view.updateSnapshot({ sessions: [row("one", { agentId: payload })], loading: false, error: null }, "", new Map([[payload, { id: payload, name: payload }]]), [{ id: "p", displayName: payload }]);
  view.element.querySelector<HTMLElement>(".oc-project-more-btn")!.click();
  const menu = document.querySelector<HTMLElement>(".oc-project-context-menu")!;
  assert.ok(menu);
  assert.equal(menu.querySelectorAll("img, [onerror], [onload]").length, 0);
  assert.ok(menu.querySelector(".oc-project-menu-add > svg"));
  assert.ok(menu.querySelector(".oc-project-menu-add > span")!.textContent!.includes(payload));
  assert.ok(menu.querySelector(".oc-project-menu-edit > span")!.textContent!.includes(payload));
  closeActiveContextMenu();
  view.element.querySelector<HTMLElement>(".oc-action-more")!.click();
  const copy = document.querySelector<HTMLElement>(".oc-context-copy-agent")!;
  assert.ok(copy.querySelector("svg"));
  assert.ok(copy.querySelector("span")!.textContent!.includes(payload));
  assert.equal(document.querySelectorAll(".oc-context-menu img, .oc-context-menu [onerror], .oc-context-menu [onload]").length, 0);
  view.dispose();
});

test("session native color uses host resolver, updates live and clears without affecting activity", () => {
  dom(); const values: any[] = [];
  const view = makeView({ hostComponents: { resolveAppearanceColor(value: any) {
    values.push(value);
    return value === "purple" ? "#a855f7" : value === "#123abc" ? value : "";
  } } });
  const card = () => view.element.querySelector<HTMLElement>(".oc-session-card")!;
  try {
    view.updateSessions([row("one", { color: "purple", hasActiveRun: true })], "one", agents);
    assert.ok(card().classList.contains("has-session-color"));
    assert.ok(card().classList.contains("is-running"));
    assert.ok(card().classList.contains("is-selected"));
    assert.equal(card().style.getPropertyValue("--oc-session-color"), "#a855f7");
    view.updateSessions([row("one", { color: "#123abc" })], "one", agents);
    assert.equal(card().style.getPropertyValue("--oc-session-color"), "#123abc");
    view.updateSessions([row("one", { color: "invalid-css" })], "one", agents);
    assert.equal(card().classList.contains("has-session-color"), false);
    assert.equal(card().style.getPropertyValue("--oc-session-color"), "");
    view.updateSessions([row("one")], "one", agents);
    assert.equal(card().classList.contains("has-session-color"), false);
    assert.ok(values.includes("purple"));
  } finally { view.dispose(); }
});
