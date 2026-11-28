import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, tick } from "./helpers/dom.ts";
import { fakeHost } from "./helpers/fake-host.ts";

// Session feed fencing by the public connection authority (connected + permission flags). The SDK exposes
// no connection identity, so these tests drive the mask the plugin can actually observe.

const keys = (container: HTMLElement) => [...new Set(Array.from(container.querySelectorAll<HTMLElement>(".oc-session-card[data-session-key], [data-session-key]"), el => el.dataset.sessionKey))].sort();
const listCalls = (fixture: ReturnType<typeof fakeHost>) => fixture.calls.filter(([method]: any) => method === "sessions.list").length;
const settle = async () => { for (let i = 0; i < 4; i++) await tick(); };

function feedHost(responses: { current: any[] }, extra: any = {}) {
  const pending: Array<{ resolve: (value: any) => void; rows: any[] }> = [];
  const fixture = fakeHost({ ...extra, request(method: string, params: any) {
    if (method === "projects.list") return { projects: [] };
    if (method === "project-sidebar.projectAliases") return { projectAliases: {} };
    if (method === "sessions.list") {
      if (extra.hold?.()) return new Promise(resolve => pending.push({ resolve, rows: responses.current }));
      return { sessions: responses.current };
    }
    return extra.request?.(method, params) ?? {};
  } });
  return { fixture, pending };
}

test("membership reconciliation requests compact rows without conditional revisions", async () => {
  dom(); const { fixture } = feedHost({ current: [row("alpha")] });
  const { container } = fixture.mount();
  try {
    await settle();
    const call = fixture.calls.find(([method]) => method === "sessions.list");
    assert.equal(call?.[1].rowMode, "compact");
    assert.ok(!("ifRowsRevision" in call![1]));
    assert.ok(!("rowMode" in fixture.observers[0].query));
    assert.deepEqual(keys(container), ["alpha"]);
  } finally { fixture.stop(); }
});

test("revoking read clears rows and tombstones, blocks RPCs and ignores late observer/RPC answers; restore starts fresh", async () => {
  const { window } = dom(); const responses = { current: [row("alpha"), row("beta")] }; let hold = false;
  const { fixture, pending } = feedHost(responses, { hold: () => hold });
  const { container } = fixture.mount();
  try {
    await settle();
    assert.deepEqual(keys(container), ["alpha", "beta"]);
    const oldObserver = fixture.observers.at(-1);
    hold = true; window.dispatchEvent(new window.Event("focus")); await tick();
    assert.equal(pending.length, 1, "a sessions.list from the readable authority is in flight");

    fixture.host.connection.canRead = false; fixture.notify(); await settle();
    assert.deepEqual(keys(container), [], "rows of the revoked authority are gone");
    assert.equal(oldObserver.disposed, true);
    assert.match(container.querySelector(".oc-operation-feedback")!.textContent!, /operator\.read/);

    const before = listCalls(fixture); const observers = fixture.observers.length;
    pending[0].resolve({ sessions: [row("stale-rpc")] });
    oldObserver.callback({ loading: false, error: null, result: { sessions: [row("stale-observer")] } });
    window.dispatchEvent(new window.Event("focus"));
    container.querySelector<HTMLButtonElement>(".oc-refresh-btn")!.click();
    await settle();
    assert.deepEqual(keys(container), []);
    assert.equal(listCalls(fixture), before, "no sessions.list without read");
    assert.equal(fixture.observers.length, observers, "no observer without read");

    hold = false; responses.current = [row("gamma")];
    fixture.host.connection.canRead = true; fixture.notify(); await settle();
    assert.deepEqual(keys(container), ["gamma"]);
    assert.equal(fixture.observers.length, observers + 1, "one fresh observer for the restored authority");
    oldObserver.callback({ loading: false, error: null, result: { sessions: [row("stale-observer")] } });
    await settle();
    assert.deepEqual(keys(container), ["gamma"]);
  } finally { fixture.stop(); }
});

test("disconnect and reconnect discards rows, tombstones and in-flight answers of the old connection", async () => {
  dom(); const responses = { current: [row("alpha"), row("gone")] }; let hold = false;
  const { fixture, pending } = feedHost(responses, { hold: () => hold });
  const { container } = fixture.mount();
  try {
    await settle();
    hold = true;
    fixture.host.connection.connected = false; fixture.notify(); await settle();
    assert.deepEqual(keys(container), []);
    assert.doesNotMatch(container.querySelector(".oc-operation-feedback")!.textContent!, /operator\.read/, "disconnected is not a permission error");
    fixture.host.connection.connected = true; fixture.notify(); await tick();
    assert.equal(pending.length, 1);
    hold = false; pending[0].resolve({ sessions: [row("fresh")] }); await settle();
    assert.deepEqual(keys(container), ["fresh"]);
  } finally { fixture.stop(); }
});

test("a tombstone confirmed under the old connection does not hide a row the new connection reports", async () => {
  const { window } = dom(); const responses = { current: [row("keep"), row("victim", { sessionId: "victim-original" })] };
  const { fixture } = feedHost(responses, { request(method: string) { return method === "sessions.delete" ? {} : {}; } });
  const { container } = fixture.mount();
  try {
    await settle();
    container.querySelector<HTMLElement>("[data-session-key='victim'] .oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
    const remove = container.querySelector<HTMLElement>("[data-session-key='victim'] .oc-action-delete")!;
    remove.click(); remove.click(); await settle();
    assert.ok(fixture.calls.some(([method]: any) => method === "sessions.delete"), "delete confirmed");
    // The projection still lists the deleted row: only the tombstone hides it.
    fixture.notify(); await settle();
    assert.deepEqual(keys(container), ["keep"], "tombstone hides the lagging row");
    fixture.host.connection.connected = false; fixture.notify(); await settle();
    fixture.host.connection.connected = true; fixture.notify(); await settle();
    assert.deepEqual(keys(container), ["keep", "victim"], "the old connection's tombstone was discarded");
  } finally { fixture.stop(); }
});

test("a delete admitted before a reconnect still tombstones its confirmed row in the new authority", async () => {
  const { window } = dom(); const responses = { current: [row("keep"), row("victim", { sessionId: "victim-original" })] }; let confirmDelete: (() => void) | undefined;
  const { fixture } = feedHost(responses, { request(method: string) {
    if (method === "sessions.delete") return new Promise<void>(resolve => { confirmDelete = () => resolve(); });
    return {};
  } });
  const { container } = fixture.mount();
  try {
    await settle();
    container.querySelector<HTMLElement>("[data-session-key='victim'] .oc-session-select")!.dispatchEvent(new window.Event("dblclick"));
    const remove = container.querySelector<HTMLElement>("[data-session-key='victim'] .oc-action-delete")!;
    remove.click(); remove.click(); await tick();
    assert.ok(confirmDelete, "delete was admitted");
    fixture.host.connection.connected = false; fixture.notify(); await settle();
    fixture.host.connection.connected = true; fixture.notify(); await settle();
    // The gateway projection may still list the row briefly; the confirmed delete keeps it hidden.
    confirmDelete!(); await settle();
    assert.deepEqual(keys(container), ["keep"]);
    responses.current = [row("keep")]; fixture.notify(); await settle();
    assert.deepEqual(keys(container), ["keep"]);
  } finally { fixture.stop(); }
});

test("a write/admin change that keeps read re-reads without blanking the list", async () => {
  dom(); const responses = { current: [row("alpha")] };
  const { fixture } = feedHost(responses);
  const { container } = fixture.mount();
  try {
    await settle();
    const before = listCalls(fixture);
    fixture.host.connection.canAdmin = false; fixture.notify();
    assert.deepEqual(keys(container), ["alpha"], "rows stay while the new scope loads");
    await settle();
    assert.equal(listCalls(fixture), before + 1);
    assert.deepEqual(keys(container), ["alpha"]);
  } finally { fixture.stop(); }
});

test("authority lost while the view is paused is noticed on resume without any read", async () => {
  dom(); const responses = { current: [row("alpha")] };
  const { fixture } = feedHost(responses);
  const { container, handle } = fixture.mount();
  try {
    await settle();
    handle.update({ presented: false });
    fixture.host.connection.canRead = false; // no host notification reaches a paused view
    const before = listCalls(fixture); const observers = fixture.observers.length;
    handle.update({ presented: true }); await settle();
    assert.deepEqual(keys(container), []);
    assert.equal(listCalls(fixture), before);
    assert.equal(fixture.observers.length, observers);
  } finally { fixture.stop(); }
});

test("an answer that resolves after an unnotified authority change is rejected at arrival", async () => {
  dom(); const responses = { current: [row("alpha")] }; let hold = false;
  const { fixture, pending } = feedHost(responses, { hold: () => hold });
  const { container } = fixture.mount();
  try {
    await settle();
    hold = true; fixture.observers.at(-1).callback({ loading: false, error: null, result: { sessions: [row("alpha"), row("new")] } });
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(pending.length, 1);
    fixture.host.connection.canRead = false; // the host has not notified yet
    pending[0].resolve({ sessions: [row("alpha"), row("new"), row("leak")] }); await settle();
    assert.deepEqual(keys(container), []);
  } finally { fixture.stop(); }
});
