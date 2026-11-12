import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView, plugin, formatAgentTooltip } from "./helpers/dom.ts";

test("agent avatar rail renders agents ordered by active status and toggles filtering", () => {
  dom();
  const view = makeView();
  const testAgents = new Map([
    ["alpha", { id: "alpha", name: "Agent Alpha" }],
    ["beta", { id: "beta", name: "Agent Beta" }],
  ]);
  const sessions = [
    row("s-alpha", { agentId: "alpha", hasActiveRun: false }),
    row("s-beta", { agentId: "beta", hasActiveRun: true }),
  ];

  view.updateSessions(sessions, "", testAgents);

  const rail = view.element.querySelector(".oc-agent-rail")!;
  assert.ok(rail, "Agent rail should exist");

  const buttons = rail.querySelectorAll<HTMLButtonElement>(".oc-agent-rail-btn");
  assert.equal(buttons.length, 2, "Should render 2 agent avatar buttons");

  // Alphabetical sort: alpha is first, beta is second
  assert.equal(buttons[0].dataset.agentId, "alpha");
  assert.ok(buttons[0].classList.contains("is-inactive-agent"));

  assert.equal(buttons[1].dataset.agentId, "beta");
  assert.ok(buttons[1].classList.contains("is-active-agent"));
  assert.ok(buttons[1].querySelector(".is-running"), "Active agent avatar should have is-running halo class");

  // Click on beta to filter
  buttons[1].click();
  const selectedBetaBtn = rail.querySelector<HTMLButtonElement>('[data-agent-id="beta"]')!;
  assert.ok(selectedBetaBtn.classList.contains("is-selected"));
  let visibleSessions = view.element.querySelectorAll(".oc-session-card");
  assert.equal(visibleSessions.length, 1);
  assert.equal(visibleSessions[0].getAttribute("data-session-key"), "s-beta");

  // Click on beta again to untoggle
  selectedBetaBtn.click();
  const untoggledBetaBtn = rail.querySelector<HTMLButtonElement>('[data-agent-id="beta"]')!;
  assert.ok(!untoggledBetaBtn.classList.contains("is-selected"));
  visibleSessions = view.element.querySelectorAll(".oc-session-card");
  assert.equal(visibleSessions.length, 2);

  view.dispose();
});

test("agent list shows role without tooltip and middle click opens new session page", () => {
  dom();
  let openedNewSessionAgent = "";
  let openedInNewTab = false;
  const testAgents = new Map([
    ["erin", { id: "erin", name: "Erin", description: "Coordinator — Control plane" } as any],
    ["selina", { id: "selina", name: "Selina" } as any]
  ]);
  const view = makeView({
    onOpenNewSessionPage: (agentId: string, inNewTab: boolean) => {
      openedNewSessionAgent = agentId;
      openedInNewTab = Boolean(inNewTab);
    }
  });
  view.updateSessions([row("s1", { agentId: "erin" })], "", testAgents);
  const rail = view.element.querySelector<HTMLElement>(".oc-agent-rail")!;
  assert.ok(rail);

  const erinBtn = rail.querySelector<HTMLButtonElement>('[data-agent-id="erin"]')!;
  assert.ok(erinBtn);

  // Visible role replaces the redundant tooltip; accessible label remains.
  assert.equal(erinBtn.hasAttribute("title"), false);
  assert.equal(erinBtn.querySelector(".oc-agent-rail-role")!.textContent, "Coordinator");
  assert.match(erinBtn.getAttribute("aria-label")!, /Erin, Coordinator/);
  // Without native metadata the plugin invents no role.
  assert.equal(rail.querySelector('[data-agent-id="selina"] .oc-agent-rail-role'), null);

  // Middle-click (auxclick with button 1) triggers onOpenNewSessionPage with inNewTab=true
  const auxEvent = new (globalThis as any).window.Event("auxclick");
  Object.assign(auxEvent, { button: 1 });
  erinBtn.dispatchEvent(auxEvent);
  assert.equal(openedNewSessionAgent, "erin", "Middle-click should open new session page for erin");
  assert.equal(openedInNewTab, true, "Middle-click should request opening in a new tab");

  view.dispose();
});

test("formatAgentTooltip produces clean tooltip with name and role only", () => {
  // 1. Native description "Role — Specialty": only the role is shown
  const tooltip = formatAgentTooltip({
    agentName: "Atlas",
    agentId: "atlas",
    activeCount: 2,
    isSelected: false,
    customDescription: "Senior Engineer — Systems and networks",
  });
  assert.equal(tooltip, "Atlas\nSenior Engineer");

  // 2. Selected agent still shows only name and role
  const selectedTooltip = formatAgentTooltip({
    agentName: "Atlas",
    agentId: "atlas",
    activeCount: 1,
    isSelected: true,
    customDescription: "Senior Engineer",
  });
  assert.equal(selectedTooltip, "Atlas\nSenior Engineer");

  // 3. No metadata: no catalog fallback, even for familiar ids
  assert.equal(formatAgentTooltip({ agentName: "Erin", agentId: "erin" }), "Erin");
  assert.equal(formatAgentTooltip({ agentName: "Unnamed", agentId: "unknown-agent" }), "Unnamed");
});

test("floating agent selector filters, closes and offers independent creation per agent", () => {
  dom();
  let createdSessionAgent = "";
  const testAgents = new Map([
    ["alpha", { id: "alpha", name: "Alpha Agent" } as any],
    ["beta", { id: "beta", name: "Beta Agent" } as any],
    ["charlie", { id: "charlie", name: "Charlie Agent" } as any],
  ]);
  const view = makeView({
    onOpenNewSessionPage: (agentId: string) => {
      createdSessionAgent = agentId;
    }
  });

  view.updateSessions([
    row("s-1", { agentId: "alpha" }),
    row("s-2", { agentId: "beta", hasActiveRun: true }),
    row("s-3", { agentId: "charlie" }),
  ], "", testAgents);

  const rail = view.element.querySelector<HTMLElement>(".oc-agent-rail")!;
  assert.ok(rail);

  // 1. Toggle bar exists with initial count 3
  const toggleBar = rail.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!;
  assert.ok(toggleBar);
  assert.equal(toggleBar.querySelector(".oc-agent-toggle-badge")?.textContent, "3");
  assert.equal(toggleBar.getAttribute("aria-expanded"), "false");

  const panel = rail.querySelector<HTMLElement>(".oc-agent-dropdown-panel")!;
  assert.ok(panel);
  assert.equal(panel.style.display, "none", "Panel starts closed by default");

  // 2. Click toggle bar to expand
  toggleBar.click();
  const expandedToggleBar = rail.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!;
  assert.equal(expandedToggleBar.getAttribute("aria-expanded"), "true");
  const expandedPanel = rail.querySelector<HTMLElement>(".oc-agent-dropdown-panel")!;
  assert.notEqual(expandedPanel.style.display, "none", "Panel is visible when expanded");

  // 3. Lists agents in comfortable layout without search
  const visibleAgentBtns = expandedPanel.querySelectorAll<HTMLButtonElement>(".oc-agent-rail-btn");
  assert.equal(visibleAgentBtns.length, 3);
  assert.equal(visibleAgentBtns[0].dataset.agentId, "alpha");
  assert.equal(visibleAgentBtns[1].dataset.agentId, "beta");
  assert.equal(visibleAgentBtns[2].dataset.agentId, "charlie");

  // 4. Select an agent (e.g. beta)
  const betaBtn = expandedPanel.querySelector<HTMLButtonElement>('[data-agent-id="beta"]')!;
  betaBtn.click();

  // Re-queried elements after render
  const selectedBetaBtn = rail.querySelector<HTMLButtonElement>('[data-agent-id="beta"]')!;
  assert.ok(selectedBetaBtn.classList.contains("is-selected"));
  assert.equal(selectedBetaBtn.getAttribute("aria-pressed"), "true");
  assert.ok(selectedBetaBtn.parentElement!.classList.contains("is-selected"));

  // Toggle bar reflects selected agent name
  const updatedToggleBar = rail.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!;
  assert.match(updatedToggleBar.textContent || "", /Agentes/);
  assert.ok(updatedToggleBar.querySelector(".oc-agent-toggle-clear"), "Clear button should appear in toggle bar");

  // 5. Each agent has a separate sibling creation action, with no footer.
  assert.equal(rail.querySelector(".oc-agent-dropdown-footer"), null);
  assert.equal(rail.querySelector(".oc-agent-create-btn"), null);
  assert.equal(rail.querySelectorAll("button button").length, 0);
  assert.equal(rail.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.getAttribute("aria-expanded"), "false");
  const createBtn = rail.querySelector<HTMLButtonElement>('.oc-agent-new-session-btn[data-agent-id="beta"]')!;
  assert.ok(createBtn);
  createBtn.click();
  assert.equal(createdSessionAgent, "beta", "Create session button should trigger for selected agent beta");

  // 6. Clear selection via toggle bar clear button
  const clearBtn = rail.querySelector<HTMLElement>(".oc-agent-toggle-clear")!;
  clearBtn.click();
  const resetBetaBtn = rail.querySelector<HTMLButtonElement>('[data-agent-id="beta"]')!;
  assert.equal(resetBetaBtn.classList.contains("is-selected"), false);

  view.dispose();
});

test("agent overlay closes on outside pointer and Escape; plus does not change filter", () => {
  const { window, document } = dom(); const filters: any[] = []; const opens: any[] = [];
  const view = makeView({ onSelectAgentFilter: (id: string) => filters.push(id), onOpenNewSessionPage: (id: string) => opens.push(id) });
  try {
    view.updateSessions([row("one")], "", agents);
    const toggle = () => view.element.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!;
    toggle().click();
    document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
    assert.equal(toggle().getAttribute("aria-expanded"), "false");
    toggle().click();
    const escape = new window.Event("keydown"); Object.defineProperty(escape, "key", { value: "Escape" });
    window.dispatchEvent(escape);
    assert.equal(toggle().getAttribute("aria-expanded"), "false");
    toggle().click();
    view.element.querySelector<HTMLButtonElement>(".oc-agent-new-session-btn")!.click();
    assert.deepEqual(opens, ["worker"]);
    assert.deepEqual(filters, []);
    assert.equal(toggle().getAttribute("aria-expanded"), "false");
    toggle().click(); view.suspend();
    view.resume(); assert.equal(toggle().getAttribute("aria-expanded"), "false");
  } finally { view.dispose(); }
});

test("agent list shows roles only from native metadata and safely renders unknown agents", () => {
  dom();
  const view = makeView();
  const roster = new Map([
    ["carol", { id: "carol", name: "Carol" }],
    ["frank", { id: "frank", name: "Frank", description: "UI Engineer — Web interfaces" }],
    ["unknown", { id: "unknown", name: "<Custom>" }],
  ]);
  view.updateSessions([], "", roster);
  const rail = view.element.querySelector(".oc-agent-rail")!;
  assert.equal(rail.querySelector('[data-agent-id="carol"] .oc-agent-rail-role'), null, "no catalog fallback for known-looking ids");
  assert.equal(rail.querySelector('[data-agent-id="frank"] .oc-agent-rail-role')!.textContent, "UI Engineer");
  assert.equal(rail.querySelector('[data-agent-id="unknown"] .oc-agent-rail-role'), null);
  assert.equal(rail.querySelectorAll("button button").length, 0);
  view.dispose();
});

test("suspend and resume leave agent dropdown operable with cached rendering", () => {
  dom(); const view = makeView();
  view.updateSessions([row("one")], "", agents);
  view.element.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
  view.suspend(); view.resume();
  view.element.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
  assert.notEqual(view.element.querySelector<HTMLElement>(".oc-agent-dropdown-panel")!.style.display, "none");
  view.dispose();
});

test("avatar handles do not accumulate when toggling agent dropdown", () => {
  dom(); let mounts = 0, disposed = 0;
  const view = makeView({ hostComponents: { mountAgentAvatar() { mounts++; return { dispose() { disposed++; } }; } } });
  view.updateSessions([row("one")], "", agents);
  const initialLive = mounts - disposed;
  for (let i = 0; i < 6; i++) view.element.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")!.click();
  assert.equal(mounts - disposed, initialLive);
  view.dispose(); assert.equal(mounts, disposed);
});
