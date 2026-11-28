import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, tick, afterRetries } from "./helpers/dom.ts";
import { bundle } from "./helpers/bundle.ts";
import { fakeHost } from "./helpers/fake-host.ts";

const { classifyProjectError, gatewayErrorCode } = await bundle<typeof import("../src/data/catalog.ts")>("src/data/catalog.ts");

/** Mirrors the stable client's GatewayProtocolRequestError: code/gatewayCode, boolean retryable, optional retryAfterMs. */
const gatewayError = (code: string, message: string, retryable = false, retryAfterMs?: number) =>
  Object.assign(new Error(message), { name: "GatewayProtocolRequestError", code, gatewayCode: code, retryable, retryAfterMs });
const legacyMessage = "Session projection changed while preparing the listing. Retry the request.";

test("classification: terminal codes win over the flag, structured retry for UNAVAILABLE, legacy text only for unflagged UNAVAILABLE", () => {
  assert.deepEqual(classifyProjectError(gatewayError("UNAVAILABLE", "Project listing changed; try again", true)), { retry: true, retryAfterMs: undefined });
  assert.deepEqual(classifyProjectError(gatewayError("UNAVAILABLE", "x", true, 60_000)), { retry: true, retryAfterMs: 5000 }, "hint is capped");
  assert.equal(classifyProjectError(gatewayError("UNAVAILABLE", "disk failure", false)).retry, false);
  assert.equal(classifyProjectError(gatewayError("FORBIDDEN", legacyMessage, false)).retry, false, "a terminal code never falls back to the regex");
  assert.equal(classifyProjectError(gatewayError("INVALID_REQUEST", "bad", false)).retry, false);
  assert.equal(classifyProjectError(gatewayError("FORBIDDEN", "x", true, 100)).retry, false, "a terminal code is not retried even when flagged retryable");
  assert.equal(classifyProjectError(gatewayError("INVALID_REQUEST", legacyMessage, true)).retry, false);
  assert.deepEqual(classifyProjectError({ code: "UNAVAILABLE", retryable: true, retryAfterMs: 300 }), { retry: true, retryAfterMs: 300 }, "plain code (no gatewayCode) is enough");
  assert.equal(classifyProjectError({ retryable: true }).retry, true, "code-less structured flag still retries");
  assert.equal(classifyProjectError(gatewayError("UNAVAILABLE", legacyMessage, false)).retry, true, "pre-2026.11.10 gateways omit the flag");
  assert.equal(classifyProjectError(new Error(legacyMessage)).retry, true, "no metadata at all");
  assert.equal(classifyProjectError(new Error("Gateway not connected")).retry, false);
  assert.equal(gatewayErrorCode(gatewayError("FORBIDDEN", "x")), "FORBIDDEN");
  assert.equal(gatewayErrorCode({ code: "token=SECRET /root" }), null, "free text is never echoed as a code");
});

function catalogHost(projectsList: () => unknown) {
  let attempts = 0;
  const fixture = fakeHost({ request(method: string) {
    if (method === "projects.list") { attempts++; return projectsList(); }
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    if (method === "sessions.list") return { sessions: [row("one", { projectId: "p" })] };
    return {};
  } });
  return { fixture, attempts: () => attempts };
}

test("structured retryable error without the legacy text is retried within the bound", async () => {
  dom();
  const { fixture, attempts } = catalogHost(() => { throw gatewayError("UNAVAILABLE", "Projects are being republished", true); });
  const { container } = fixture.mount();
  try {
    await afterRetries();
    assert.equal(attempts(), 3);
    assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /No se pudieron cargar proyectos/);
  } finally { fixture.stop(); }
});

test("retryAfterMs delays the next attempt beyond the default backoff", async () => {
  dom(); let calls = 0;
  const { fixture, attempts } = catalogHost(() => {
    if (++calls === 1) throw gatewayError("UNAVAILABLE", "busy", true, 600);
    return { projects: [{ id: "p", displayName: "Recovered" }] };
  });
  fixture.mount();
  try {
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(attempts(), 1, "default 250 ms backoff yields to the gateway hint");
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(attempts(), 2);
  } finally { fixture.stop(); }
});

test("terminal code is reported with its code, not re-requested automatically, and manual refresh asks again", async () => {
  const { window } = dom(); let allow = false;
  const { fixture, attempts } = catalogHost(() => {
    if (!allow) throw gatewayError("FORBIDDEN", `${legacyMessage} token=DO_NOT_SHOW`);
    return { projects: [{ id: "p", displayName: "Allowed" }] };
  });
  const { container } = fixture.mount();
  try {
    await afterRetries();
    assert.equal(attempts(), 1, "no retry for a terminal code even with the legacy text");
    const status = container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!;
    assert.match(status.title, /projects\.list: FORBIDDEN/);
    assert.doesNotMatch(container.outerHTML, /DO_NOT_SHOW/);
    window.dispatchEvent(new window.Event("focus")); fixture.notify(); await tick(); await tick();
    assert.equal(attempts(), 1, "focus and host updates do not hammer a terminal error");
    allow = true;
    await (container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!.onclick as any)(new window.Event("click")).catch(() => {});
    await tick(); await tick();
    assert.equal(attempts(), 2);
    assert.equal(status.hidden, true);
  } finally { fixture.stop(); }
});

test("FORBIDDEN flagged retryable is terminal: one attempt, code reported", async () => {
  dom();
  const { fixture, attempts } = catalogHost(() => { throw gatewayError("FORBIDDEN", "no access", true, 100); });
  const { container } = fixture.mount();
  try {
    await afterRetries();
    assert.equal(attempts(), 1);
    assert.match(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.title, /projects\.list: FORBIDDEN/);
  } finally { fixture.stop(); }
});

test("a terminal error is forgotten when the authority changes", async () => {
  dom(); let allow = false;
  const { fixture, attempts } = catalogHost(() => {
    if (!allow) throw gatewayError("FORBIDDEN", "denied");
    return { projects: [{ id: "p", displayName: "Granted" }] };
  });
  const { container } = fixture.mount();
  try {
    await tick(); await tick();
    assert.equal(attempts(), 1);
    allow = true; fixture.host.connection.canAdmin = false; fixture.notify(); await tick(); await tick();
    assert.equal(attempts(), 2);
    assert.equal(container.querySelector<HTMLButtonElement>(".oc-catalog-status-btn")!.hidden, true);
  } finally { fixture.stop(); }
});

test("losing read during a retry wait cancels the remaining attempts", async () => {
  dom();
  const { fixture, attempts } = catalogHost(() => { throw gatewayError("UNAVAILABLE", "race", true); });
  fixture.mount();
  try {
    await tick(); assert.equal(attempts(), 1);
    fixture.host.connection.canRead = false; // even before the host notifies
    await afterRetries();
    assert.equal(attempts(), 1);
  } finally { fixture.stop(); }
});
