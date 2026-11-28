import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, tick, afterRetries } from "./helpers/dom.ts";
import { fakeHost } from "./helpers/fake-host.ts";

// Parent verified these registry identities/display names via live read-only projects.list.
// Roots are deliberately omitted: operator.read may receive labels without filesystem metadata.
const liveRegistryLabels = [
  { id: "36-cobalt-site", displayName: "Cobalt.com" },
  { id: "vault", displayName: "Obsidian: Vault" },
  { id: "acme-acmecore", displayName: "Acme: AcmeCore" },
  { id: "acme-acmeos", displayName: "Acme: AcmeOS" },
  { id: "acme-acmerelay", displayName: "Acme: Relay" },
  { id: "mock-gateway-mcp", displayName: "Mock: Gateway MCP" },
];

const registryRows = liveRegistryLabels.map(p => row(p.id, { projectId: p.id }));

const projectTitles = (container: HTMLElement) => Array.from(container.querySelectorAll(".oc-project-card-title"), el => el.textContent).sort();

const expectedRegistryTitles = liveRegistryLabels.map(p => p.displayName).sort();

const projectionError = "UNAVAILABLE: Session projection changed while preparing the listing. Retry the request.";

test("repeated real projection error uses configured labels only for visible IDs, preserving expansion and native recovery", async () => {
  const { storage, window } = dom(); let recovered = false; let attempts = 0;
  storage.set("oc_project_sidebar_expanded", JSON.stringify(["collapsed:proj:project:vault"]));
  const aliases = Object.fromEntries(liveRegistryLabels.map(p => [p.id, p.displayName]));
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") { attempts++; if (!recovered) throw new Error(projectionError); return { projects: [{ id: "vault", displayName: "Native recovered" }] }; }
    if (method === "project-sidebar.projectAliases") return { projectAliases: { ...aliases, hidden: "Must not appear" } };
    if (method === "sessions.list") throw new Error(projectionError);
    throw new Error(`Unexpected RPC ${method}`);
  } });
  const { container } = fixture.mount();
  try {
    fixture.observers[0].callback({ loading: false, error: projectionError, result: { sessions: registryRows } });
    await afterRetries();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    const indicator = container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!;
    assert.equal(indicator.hidden, false);
    assert.match(indicator.title, /No se pudieron cargar proyectos/);
    assert.match(indicator.getAttribute("aria-label")!, /Respaldo temporal/);
    assert.match(container.querySelector(".oc-operation-feedback")!.textContent!, /Session projection changed/);
    assert.doesNotMatch(container.querySelector(".oc-operation-feedback")!.textContent!, /Respaldo temporal|No se pudieron cargar proyectos/);
    assert.doesNotMatch(container.textContent!, /Must not appear/);
    const vault = Array.from(container.querySelectorAll(".oc-project-card")).find(card => card.querySelector(".oc-project-card-title")?.textContent === "Obsidian: Vault")!;
    assert.ok(vault.classList.contains("is-collapsed"));
    assert.equal(vault.querySelector(".oc-session-card"), null);
    const before = attempts;
    window.dispatchEvent(new window.Event("focus")); await afterRetries();
    assert.equal(attempts - before, 3, "one initial request plus the two bounded retries");
    assert.ok(attempts >= 2); assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    recovered = true; window.dispatchEvent(new window.Event("focus")); await tick(); await tick();
    assert.ok(projectTitles(container).includes("Native recovered"));
    assert.ok(!projectTitles(container).includes("Obsidian: Vault"));
    assert.equal(indicator.hidden, true);
    assert.equal(indicator.title, "");
    assert.equal(storage.get("oc_project_sidebar_expanded"), JSON.stringify(["collapsed:proj:project:vault"]));
    assert.equal(fixture.calls.some(([method]: any) => /projects\.(register|remove)|config\./.test(method)), false);
  } finally { fixture.stop(); }
});

test("catalog-only UNAVAILABLE plus aliases leaves feedback empty and no added sidebar row at desktop/mobile widths", async () => {
  for (const width of [1280, 267]) {
    const { window } = dom(); Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") throw new Error(projectionError);
      if (method === "project-sidebar.projectAliases") return { projectAliases: { vault: "Obsidian: Vault" } };
      if (method === "sessions.list") return { sessions: [row("vault", { projectId: "vault" })] };
      throw new Error(`Unexpected RPC ${method}`);
    } });
    const { container } = fixture.mount();
    try {
      const sidebar = container.querySelector(".oc-project-sidebar")!;
      const children = Array.from(sidebar.children);
      await afterRetries();
      assert.deepEqual(projectTitles(container), ["Obsidian: Vault"]);
      const feedback = container.querySelector<HTMLElement>(".oc-operation-feedback")!;
      assert.equal(feedback.textContent, ""); assert.equal(feedback.hidden, true);
      assert.deepEqual(Array.from(sidebar.children), children, "DOM structural assertion only; no layout engine");
      const indicator = container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!;
      assert.equal(indicator.parentElement, container.querySelector(".oc-filter-controls-wrap"));
      assert.equal(indicator.type, "button"); assert.equal(indicator.hidden, false);
      assert.equal(indicator.getAttribute("aria-haspopup"), "dialog");
      assert.match(indicator.title, /projects.list.*Respaldo temporal/);
      assert.equal(indicator.getAttribute("aria-label"), `Nombres de proyectos: diagnóstico: ${indicator.title}`);
      indicator.click();
      const detail = document.querySelector<HTMLElement>(".oc-catalog-diagnostic")!;
      assert.equal(detail.getAttribute("role"), "dialog");
      assert.equal(detail.querySelector("p")!.textContent, indicator.title);
      assert.equal(detail.parentElement, document.body, "shared fixed overlay outside sidebar flow");
      assert.equal(indicator.getAttribute("aria-expanded"), "true");
      const escape = new window.Event("keydown"); Object.defineProperty(escape, "key", { value: "Escape" });
      window.dispatchEvent(escape);
      assert.equal(document.querySelector(".oc-catalog-diagnostic"), null);
      assert.equal(indicator.getAttribute("aria-expanded"), "false");
      indicator.click(); document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
      assert.equal(document.querySelector(".oc-catalog-diagnostic"), null);
      indicator.click(); fixture.stop();
      assert.equal(document.querySelector(".oc-catalog-diagnostic"), null);
    } finally { fixture.stop(); delete (window as any).innerWidth; }
  }
});

test("aliases do not mask pending operations, mutation failures or session snapshot errors", async () => {
  dom(); let rejectPatch: (error: Error) => void = () => {};
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") throw new Error(projectionError);
    if (method === "project-sidebar.projectAliases") return { projectAliases: { vault: "Obsidian: Vault" } };
    if (method === "sessions.list") return { sessions: [row("one", { projectId: "vault" })] };
    if (method === "sessions.patch") return new Promise((_resolve, reject) => { rejectPatch = reject; });
    throw new Error(`Unexpected RPC ${method}`);
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    container.querySelector<HTMLButtonElement>(".oc-action-more")!.click();
    document.querySelector<HTMLButtonElement>(".oc-action-pin")!.click(); await tick();
    const feedback = container.querySelector<HTMLElement>(".oc-operation-feedback")!;
    assert.match(feedback.textContent!, /Operación en curso/); assert.equal(feedback.hidden, false);
    rejectPatch(new Error("permission denied")); await tick(); await tick();
    fixture.observers[0].callback({ loading: false, error: "sessions snapshot unavailable", result: { sessions: [row("one", { projectId: "vault" })] } });
    assert.match(feedback.textContent!, /permission denied/);
    assert.match(feedback.textContent!, /sessions snapshot unavailable/);
    assert.doesNotMatch(feedback.textContent!, /Respaldo temporal|No se pudieron cargar proyectos/);
    assert.deepEqual(projectTitles(container), ["Obsidian: Vault"]);
  } finally { fixture.stop(); }
});

test("manual refresh with catalog and sessions failures keeps session errors in visible feedback", async () => {
  dom(); let failSessions = false;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") throw new Error(projectionError);
    if (method === "project-sidebar.projectAliases") return { projectAliases: { vault: "Obsidian: Vault" } };
    if (method === "sessions.list") {
      if (failSessions) throw new Error("sessions refresh unavailable");
      return { sessions: [row("one", { projectId: "vault" })] };
    }
    throw new Error(`Unexpected RPC ${method}`);
  } });
  const { container } = fixture.mount();
  try {
    await tick(); failSessions = true;
    const refresh = container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!;
    await assert.rejects(() => (refresh.onclick as any)(new Event("click")), /sessions refresh unavailable/);
    await tick();
    const feedback = container.querySelector<HTMLElement>(".oc-operation-feedback")!;
    assert.equal(feedback.hidden, false); assert.match(feedback.textContent!, /sessions refresh unavailable/);
    assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, false);
  } finally { fixture.stop(); }
});

test("native success or empty catalog with valid aliases needs no permanent diagnostic; ID fallback remains informative", async () => {
  for (const projects of [[], [{ id: "vault", displayName: "Native" }]]) {
    dom();
    const fixture = fakeHost({ request(method: string) {
      if (method === "projects.list") return { projects };
      if (method === "project-sidebar.projectAliases") return { projectAliases: { vault: "Temporary" } };
      return { sessions: [row("one", { projectId: "vault" })] };
    } });
    const { container } = fixture.mount();
    try {
      await tick();
      assert.deepEqual(projectTitles(container), [projects.length ? "Native" : "Temporary"]);
      assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
      assert.equal(container.querySelector(".oc-operation-feedback")!.textContent, "");
    } finally { fixture.stop(); }
  }
  dom();
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") throw new Error("token=DO_NOT_DISPLAY /private/root");
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: [row("one", { projectId: "vault" })] };
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    assert.deepEqual(projectTitles(container), ["vault"]);
    const indicator = container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!;
    assert.equal(indicator.hidden, false); assert.match(indicator.title, /projects.list/);
    assert.doesNotMatch(indicator.title, /Respaldo temporal/);
    assert.equal(container.querySelector(".oc-operation-feedback")!.textContent, "");
    assert.doesNotMatch(container.outerHTML, /DO_NOT_DISPLAY|private\/root/);
  } finally { fixture.stop(); }
});

test("temporary alias lifecycle deduplicates, clears on disconnect/revoke/failure, fences reconnect and disposal", async () => {
  const { window } = dom(); const pending: Array<(value: any) => void> = [];
  const fixture = fakeHost({ connection: { canWrite: false, canAdmin: false }, request(method: string) {
    if (method === "projects.list") throw new Error(projectionError);
    if (method === "project-sidebar.projectAliases") return new Promise(resolve => pending.push(resolve));
    return { sessions: [row("vault", { projectId: "vault" })] };
  } });
  const { container } = fixture.mount();
  try {
    await tick(); fixture.notify(); fixture.notify(); await tick(); assert.equal(pending.length, 1);
    fixture.host.connection.connected = false; fixture.notify();
    fixture.host.connection.connected = true; fixture.notify(); await tick(); assert.equal(pending.length, 2);
    pending[1]({ projectAliases: { vault: "Current" } }); await tick();
    pending[0]({ projectAliases: { vault: "Stale" } }); await tick();
    assert.deepEqual(projectTitles(container), ["Current"]);
    // Revoking read fences the session feed too: no rows of the previous authority remain.
    fixture.host.connection.canRead = false; fixture.notify(); await tick(); assert.deepEqual(projectTitles(container), []);
    window.dispatchEvent(new window.Event("focus")); await tick(); assert.equal(pending.length, 2);
    fixture.host.connection.canRead = true; fixture.notify(); await tick();
    pending[2]({ projectAliases: { vault: "Restored" } }); await tick(); await tick(); assert.deepEqual(projectTitles(container), ["Restored"]);
    window.dispatchEvent(new window.Event("focus")); await tick();
    pending[3]({ projectAliases: { vault: "\nSECRET /root" } }); await tick();
    assert.deepEqual(projectTitles(container), ["vault"]); assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /Respaldo temporal de nombres no disponible/);
    assert.doesNotMatch(container.textContent!, /SECRET|\/root/);
    window.dispatchEvent(new window.Event("focus")); await tick();
    fixture.stop(); Object.defineProperty(fixture.host, "connection", { get() { throw new Error("Disposed authority read"); } });
    pending[4]({ projectAliases: { vault: "Late" } }); await tick(); await tick();
    assert.ok(fixture.calls.every(([method]: any) => ["projects.list", "sessions.list", "project-sidebar.projectAliases"].includes(method)));
  } finally { fixture.stop(); }
});

test("an alias label never supplies a registered project ID to existing contextual creation", async () => {
  dom();
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") throw new Error(projectionError);
    if (method === "project-sidebar.projectAliases") return { projectAliases: { vault: "Approved label" } };
    if (method === "sessions.list") return { sessions: [row("one", { projectId: "vault" })] };
    if (method === "sessions.create") return { ok: true, key: "created" };
    throw new Error("Unexpected RPC");
  } });
  const { container } = fixture.mount();
  try {
    await afterRetries();
    container.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
    document.querySelector<HTMLButtonElement>(".oc-project-add-btn")!.click();
    document.querySelector<HTMLButtonElement>(".oc-agent-picker-item")!.click(); await tick();
    const creation = fixture.calls.find(([method]: any) => method === "sessions.create")[1];
    assert.equal(Object.hasOwn(creation, "projectId"), false);
    assert.equal(Object.hasOwn(creation, "label"), false, "label would claim a unique name: INVALID_REQUEST label already in use");
    assert.equal(creation.displayName, "Approved label - Worker");
    assert.equal(fixture.calls.some(([method]: any) => /projects\.(register|remove)/.test(method)), false);
  } finally { fixture.stop(); }
});

test("catalog recovers on connect after UI activation before gateway readiness", async () => {
  dom();
  const fixture = fakeHost({ connection: { connected: false, canRead: false }, request(method: string) {
    if (method === "projects.list") {
      if (!fixture.host.connection.connected) throw new Error("Gateway not connected");
      return { projects: liveRegistryLabels };
    }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    fixture.host.connection = { connected: true, canRead: true, canAdmin: false, canWrite: false };
    fixture.notify(); await tick(); await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    assert.equal(fixture.calls.filter(([method]: any) => method === "projects.list").length, 1);
  } finally { fixture.stop(); }
});

test("transient catalog failure recovers on focus without session membership changes", async () => {
  const { window } = dom(); let attempts = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") {
      if (++attempts === 1) throw new Error("temporary transport failure");
      return { projects: liveRegistryLabels };
    }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  try {
    await tick(); assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /No se pudieron cargar proyectos/);
    window.dispatchEvent(new window.Event("focus")); await tick(); await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
  } finally { fixture.stop(); }
});

test("late catalog result from disconnected authority cannot win over reconnect", async () => {
  dom(); let resolveOld: any; let attempts = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") {
      if (++attempts === 1) return new Promise(resolve => { resolveOld = resolve; });
      return { projects: liveRegistryLabels };
    }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    fixture.host.connection.connected = false; fixture.notify();
    fixture.host.connection.connected = true; fixture.notify(); await tick();
    resolveOld({ projects: [{ id: "vault", displayName: "STALE AUTHORITY" }] }); await tick(); await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
  } finally { fixture.stop(); }
});

test("catalog failure keeps known labels within authority and retries on automatic refresh", async () => {
  dom(); const timers: Array<() => void> = []; const original = globalThis.setInterval;
  let attempts = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") {
      if (++attempts === 2) throw new Error("unavailable");
      return { projects: liveRegistryLabels };
    }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  globalThis.setInterval = ((callback: () => void) => { timers.push(callback); return 0; }) as any;
  const { container } = fixture.mount();
  globalThis.setInterval = original;
  try {
    await tick();
    const refresh = container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!;
    await assert.rejects(() => (refresh.onclick as any)(new Event("click")), /Could not load projects/);
    await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /No se pudieron cargar proyectos/);
    assert.equal(container.querySelector(".oc-operation-feedback")!.textContent, "");
    for (const callback of timers) callback(); await tick(); await tick();
    assert.equal(attempts, 3);
    assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
  } finally { fixture.stop(); }
});

test("read permission changes invalidate catalog and reject stale responses without privilege escalation", async () => {
  dom();
  const fixture = fakeHost({ connection: { canRead: false, canAdmin: false, canWrite: false }, request(method: string) {
    if (method === "projects.list") return { projects: liveRegistryLabels };
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    assert.equal(fixture.calls.filter(([method]: any) => method === "projects.list").length, 0);
    fixture.host.connection.canRead = true; fixture.notify(); await tick(); await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    fixture.host.connection.canRead = false; fixture.notify(); await tick();
    assert.deepEqual(projectTitles(container), [], "revoked read leaves neither catalog labels nor session rows");
    assert.ok(fixture.calls.every(([method]: any) => ["projects.list", "sessions.list", "project-sidebar.projectAliases"].includes(method)));
  } finally { fixture.stop(); }
});

test("catalog resolves after mount, updates path labels, preserves expansion and exact aliases", async () => {
  const { storage } = dom(); let resolveCatalog: any;
  storage.set("oc_project_sidebar_expanded", JSON.stringify(["collapsed:proj:project:vault"]));
  const rows = [...registryRows,
    row("gateway-path", { projectId: "", workspaceDir: "/srv/projects/66-gateway-mcp" }),
    row("orbit-path", { projectId: "", workspaceDir: "/srv/projects/10-demo-alpha" }),
    row("portal-path", { projectId: "", workspaceDir: "/srv/projects/20-demo-portal" }),
    row("home-path", { projectId: "", workspaceDir: "/home/demo-user" }),
  ];
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return new Promise(resolve => { resolveCatalog = resolve; });
    return { sessions: rows };
  } });
  const { container } = fixture.mount();
  try {
    await tick(); assert.ok(projectTitles(container).includes("Gateway-mcp"));
    resolveCatalog({ projects: liveRegistryLabels.map(p => p.id === "mock-gateway-mcp"
      ? { ...p, repoRoot: "/srv/projects/66-gateway-mcp" } : p) });
    await tick(); await tick();
    assert.deepEqual(projectTitles(container), [...expectedRegistryTitles, "Demo-user", "Demo-portal", "Demo-alpha"].sort());
    const vault = Array.from(container.querySelectorAll(".oc-project-card"))
      .find(card => card.querySelector(".oc-project-card-title")?.textContent === "Obsidian: Vault")!;
    assert.ok(vault.classList.contains("is-collapsed"));
    assert.equal(storage.get("oc_project_sidebar_expanded"), JSON.stringify(["collapsed:proj:project:vault"]));
    const gateway = Array.from(container.querySelectorAll(".oc-project-card"))
      .find(card => card.querySelector(".oc-project-card-title")?.textContent === "Mock: Gateway MCP")!;
    assert.equal(gateway.querySelectorAll(".oc-session-card").length, 2);
  } finally { fixture.stop(); }
});

test("catalog read-only redaction leaves unmatched paths inferred and does not fetch privileged config", async () => {
  dom();
  const fixture = fakeHost({ connection: { canAdmin: false, canWrite: false }, request(method: string) {
    if (method === "projects.list") return { projects: liveRegistryLabels };
    return { sessions: [...registryRows, row("gateway-path", { projectId: "", workspaceDir: "/srv/projects/66-gateway-mcp" })] };
  } });
  const { container } = fixture.mount();
  try {
    await tick();
    assert.deepEqual(projectTitles(container), [...expectedRegistryTitles, "Gateway-mcp"].sort());
    for (let i = 0; i < 5; i++) fixture.notify();
    await tick();
    assert.equal(fixture.calls.filter(([method]: any) => method === "projects.list").length, 1);
    assert.ok(fixture.calls.every(([method]: any) => ["projects.list", "sessions.list", "project-sidebar.projectAliases"].includes(method)));
  } finally { fixture.stop(); }
});

test("malformed catalog and sensitive transport errors are controlled, retryable, and disposal-safe", async () => {
  const { window } = dom(); let attempts = 0; let resolveLate: any;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") {
      attempts++;
      if (attempts === 1) return { projects: [null] };
      if (attempts === 2) throw new Error("token=DO_NOT_DISPLAY /private/root");
      return new Promise(resolve => { resolveLate = resolve; });
    }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  await tick(); assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /projects.list/);
  window.dispatchEvent(new window.Event("focus")); await tick();
  assert.doesNotMatch(container.outerHTML, /DO_NOT_DISPLAY|private\/root/);
  window.dispatchEvent(new window.Event("focus")); await tick();
  fixture.stop();
  Object.defineProperty(fixture.host, "connection", { get() { throw new Error("activation ended"); } });
  resolveLate({ projects: liveRegistryLabels }); await tick(); await tick();
  assert.equal(attempts, 3);
});

test("successful empty catalog at reload is revalidated on focus without inventing labels", async () => {
  const { window } = dom(); let attempts = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") return { projects: ++attempts === 1 ? [] : liveRegistryLabels };
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    return { sessions: registryRows };
  } });
  const { container } = fixture.mount();
  try {
    await tick(); assert.deepEqual(projectTitles(container), liveRegistryLabels.map(p => p.id).sort());
    assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
    assert.equal(container.querySelector(".oc-operation-feedback")!.textContent, "");
    window.dispatchEvent(new window.Event("focus")); await tick(); await tick();
    assert.deepEqual(projectTitles(container), expectedRegistryTitles);
    assert.equal(attempts, 2);
  } finally { fixture.stop(); }
});
