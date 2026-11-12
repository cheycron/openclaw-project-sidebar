import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView } from "./helpers/dom.ts";
import { standalone } from "./helpers/fake-host.ts";

function agentCard(view: any, name = "Worker") {
  return Array.from(view.element.querySelectorAll(".oc-project-card"))
    .find((card: any) => card.querySelector(".oc-project-card-title")?.textContent === name) as HTMLElement;
}

test("path display aliases retain saved expansion keys and alphabetical project order", () => {
  const { storage } = dom();
  const home = "/home/demo-user";
  const collapsed = `collapsed:proj:path:${home}`;
  storage.set("oc_project_sidebar_expanded", JSON.stringify([collapsed]));
  const view = makeView();
  const rows = [
    row("orbit", { projectId: "", workspaceDir: "/srv/projects/10-demo-alpha" }),
    row("home", { projectId: "", workspaceDir: home }),
    row("portal", { projectId: "", workspaceDir: "/srv/projects/20-demo-portal" }),
  ];
  view.updateSessions(rows, "", agents);
  assert.deepEqual(Array.from(view.element.querySelectorAll(".oc-project-card-title"), el => el.textContent), [
    "Demo-alpha", "Demo-portal", "Demo-user",
  ]);
  const homeCard = Array.from(view.element.querySelectorAll(".oc-project-card"))
    .find(el => el.querySelector(".oc-project-card-title")?.textContent === "Demo-user")!;
  assert.ok(homeCard.classList.contains("is-collapsed"));
  assert.equal(homeCard.querySelector(".oc-session-card"), null);
  view.updateSessions(rows.map(r => ({ ...r, totalTokens: 7 })), "", agents);
  assert.ok(homeCard.classList.contains("is-collapsed"));
  assert.equal(storage.get("oc_project_sidebar_expanded"), JSON.stringify([collapsed]));
  homeCard.querySelector<HTMLButtonElement>(".oc-project-toggle-btn")!.click();
  assert.ok(view.element.querySelector('[data-session-key="home"]'));
  assert.deepEqual(JSON.parse(storage.get("oc_project_sidebar_expanded")!), [`expanded:proj:path:${home}`]);
  view.dispose();
});

test("groups standalone sessions by agent under AGENTES with agent avatar and direct creation", () => {
  dom();
  let createdAgentId = "";
  const testAgents = new Map([
    ["erin", { id: "erin", name: "Erin" }],
    ["selina", { id: "selina", name: "Selina" }],
  ]);
  const view = makeView({
    onCreateSession(agentId: string) {
      createdAgentId = agentId;
    },
  });

  const sessions = [
    // 1. Project session
    row("s-proj", { agentId: "erin", projectId: "MyCodebase" }),
    // 2. Erin standalone session (under .openclaw/workspaces/erin)
    row("s-erin", { agentId: "erin", projectId: "", workspaceDir: "/home/user/.openclaw/workspaces/erin" }),
    // 3. Selina standalone session (no workspaceDir, but agentId is selina)
    row("s-selina", { agentId: "selina", projectId: "" }),
    // 4. Orphan system task (no agent)
    row("s-sys", { agentId: "system", projectId: "", createdVia: "cron" }),
  ];

  view.updateSessions(sessions, "", testAgents);

  // AGENTES accordion card
  const agentsGroupCard = view.element.querySelector(".oc-agents-group-card");
  assert.ok(agentsGroupCard, "Agents group card should exist");
  assert.match(agentsGroupCard.querySelector(".oc-project-card-title")!.textContent!, /AGENTES/);

  // Project session MyCodebase is rendered under projects list, followed by AGENTES card
  const projectCards = view.element.querySelectorAll(".oc-project-card");
  // Automatic-only workspaces are hidden by default.
  assert.equal(projectCards.length, 4);

  // Erin agent card has agent avatar in header
  const erinCard = Array.from(projectCards).find(c => c.querySelector(".oc-project-card-title")?.textContent === "Erin")!;
  assert.ok(erinCard, "Erin card must exist");
  assert.ok(erinCard.querySelector(".oc-project-agent-avatar"), "Erin card header includes agent avatar");

  // Erin more button -> New session with Erin directly creates session
  erinCard.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const addBtn = document.querySelector<HTMLButtonElement>(".oc-project-add-btn")!;
  assert.ok(addBtn);
  assert.match(addBtn.textContent!, /Nueva sesión con Erin/);
  addBtn.click();
  assert.equal(createdAgentId, "erin", "Creates session directly with erin");

  view.dispose();
});

test("main-only agent is a direct link without disclosure, duplicate row or nested buttons", () => {
  dom(); const opened: any[] = [];
  const view = makeView({ onSelectSession: (s: any) => opened.push(s) });
  view.updateSessions([
    standalone("agent:worker:main"),
    standalone("automatic", { createdVia: "cron", hasActiveRun: true }),
    standalone("heartbeat", { createdVia: "internal" }),
  ], "", agents);
  const card = agentCard(view);
  assert.ok(card);
  assert.equal(card.querySelector(".oc-agent-sessions-toggle"), null);
  assert.equal(card.querySelector(".oc-project-card-body"), null);
  assert.equal(card.querySelector(".oc-pill-count")?.textContent, "1");
  assert.equal(card.querySelector(".oc-pill-active"), null, "hidden runs do not inflate activity");
  const main = card.querySelector<HTMLButtonElement>(".oc-agent-main-btn")!;
  assert.equal(main.hasAttribute("aria-expanded"), false);
  main.click();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].key, "agent:worker:main");
  assert.ok(card.querySelector(".oc-project-card-header.is-selected"));
  assert.equal(main.getAttribute("aria-current"), "page");
  assert.equal(view.element.querySelectorAll("button button").length, 0);
  view.dispose();
});

test("agent disclosure lists only other sessions, does not navigate, and main click preserves collapse", () => {
  dom(); const opened: any[] = [];
  const view = makeView({ onSelectSession: (s: any) => opened.push(s) });
  const sessions = [standalone("agent:worker:main"), standalone("second")];
  view.updateSessions(sessions, "", agents);
  assert.equal(agentCard(view).querySelector(".oc-session-card"), null, "agent starts compact");
  const disclosure = agentCard(view).querySelector<HTMLButtonElement>(".oc-agent-sessions-toggle")!;
  assert.ok(disclosure.classList.contains("oc-delegation-btn"));
  assert.ok(disclosure.querySelector(".oc-agent-avatar"));
  assert.ok(disclosure.querySelector(".oc-avatar-dropdown-chevron"));
  assert.equal(disclosure.parentElement, agentCard(view).querySelector(".oc-project-card-header"));
  assert.equal(agentCard(view).querySelector(".oc-accordion-right .oc-agent-sessions-toggle"), null);
  assert.equal(agentCard(view).querySelectorAll("button button").length, 0);
  assert.equal(disclosure.getAttribute("aria-expanded"), "false");
  disclosure.click();
  assert.equal(agentCard(view).querySelector(".oc-agent-sessions-toggle")?.getAttribute("aria-expanded"), "true");
  assert.equal(opened.length, 0);
  assert.equal(agentCard(view).querySelectorAll(".oc-session-card").length, 1);
  assert.equal(agentCard(view).querySelector<HTMLElement>(".oc-session-card")?.dataset.sessionKey, "second");
  agentCard(view).querySelector<HTMLButtonElement>(".oc-session-select")!.click();
  assert.equal(opened.at(-1).key, "second");
  agentCard(view).querySelector<HTMLButtonElement>(".oc-agent-sessions-toggle")!.click();
  agentCard(view).querySelector<HTMLButtonElement>(".oc-agent-main-btn")!.click();
  assert.equal(opened.at(-1).key, "agent:worker:main");
  assert.equal(agentCard(view).querySelector(".oc-project-card-body"), null);
  view.updateSnapshot({ sessions, loading: false, error: null }, "agent:worker:main", agents, [], "worker");
  assert.equal(agentCard(view).querySelector(".oc-project-card-body"), null, "main echo keeps collapse");
  view.setSelectedKey("second", "worker");
  assert.ok(agentCard(view).querySelector(".oc-session-card.is-selected"), "external secondary selection reveals it");
  view.dispose();
});

test("tasks are available through explicit filter and its toggle restores the compact agent", () => {
  dom(); const view = makeView();
  view.updateSessions([
    standalone("agent:worker:main"),
    standalone("automatic", { createdVia: "cron" }),
    standalone("heartbeat", { createdVia: "internal" }),
  ], "", agents);
  const tasks = view.element.querySelector<HTMLButtonElement>("button[aria-label='Tareas']")!;
  tasks.click();
  assert.equal(agentCard(view).querySelectorAll(".oc-session-card").length, 2);
  assert.ok(agentCard(view).querySelector(".oc-internal-divider"));
  tasks.click();
  assert.equal(agentCard(view).querySelector(".oc-agent-sessions-toggle"), null);
  assert.equal(agentCard(view).querySelector(".oc-session-card"), null);
  view.dispose();
});

test("main delegates remain reachable and agents without main keep their sessions", () => {
  dom(); const view = makeView();
  view.updateSessions([
    standalone("agent:worker:main"),
    standalone("child", { createdVia: "spawn", parentSessionKey: "agent:worker:main" }),
    standalone("no-main", { agentId: "other" }),
  ], "", agents);
  agentCard(view).querySelector<HTMLButtonElement>(".oc-agent-sessions-toggle")!.click();
  assert.equal(agentCard(view).querySelector<HTMLElement>(".oc-session-card")?.dataset.sessionKey, "child");
  assert.ok(agentCard(view, "Other").querySelector(".oc-session-card"));
  view.dispose();
});
