import test from "node:test";
import assert from "node:assert/strict";
import { dom, tick } from "./helpers/dom.ts";
import { fakeHost } from "./helpers/fake-host.ts";

// Fatal (unexpected) render failures. The host catches throws from mount()/update() itself; outside those calls
// the view's optional reportError ends the view. RPC failures are not fatal and never reach this path.

function failingHost() {
  const fixture = fakeHost();
  const state = { boom: false };
  const rows = fixture.host.agents.rows;
  // Fails only once background work is running (the host subscription exists), to exercise partial cleanup.
  Object.defineProperty(fixture.host.agents, "rows", { get() {
    if (state.boom && fixture.listeners.size > 0) throw new Error("render boom");
    return rows;
  } });
  const idle = () => fixture.listeners.size === 0 && fixture.observers.every((observer: any) => observer.disposed);
  return { fixture, state, idle };
}

test("a throw during mount undoes the partial mount and leaves recovery to the host", async () => {
  dom();
  const { fixture, state, idle } = failingHost();
  const reports: unknown[] = [];
  state.boom = true;
  let container!: HTMLElement;
  try {
    assert.throws(() => { ({ container } = fixture.mount({ reportError: (error: unknown) => reports.push(error) })); }, /render boom/);
    assert.ok(fixture.observers.length > 0, "work had started before the failure");
    assert.ok(idle(), "subscription and observer are gone");
    assert.equal(reports.length, 0, "the host's own catch reports a synchronous throw; no duplicate recovery");
    assert.equal(document.querySelector(".oc-project-sidebar, [data-oc-project-sidebar]"), null);
    state.boom = false;
    ({ container } = fixture.mount());
    await tick();
    assert.ok(container.childElementCount > 0, "Retry mounts a fresh view");
    assert.equal(fixture.listeners.size, 1);
  } finally { fixture.stop(); }
});

test("a fatal render outside host calls stops work and calls reportError once", async () => {
  dom();
  const { fixture, state, idle } = failingHost();
  const reports: unknown[] = [];
  const { handle } = fixture.mount({ reportError: (error: unknown) => reports.push(error) });
  try {
    await tick();
    assert.equal(fixture.listeners.size, 1);
    state.boom = true;
    assert.doesNotThrow(() => fixture.notify());
    assert.equal(reports.length, 1);
    assert.match(String(reports[0]), /render boom/);
    assert.ok(idle(), "background work stopped before reporting");
    // What the host does next: abort the view and dispose it.
    fixture.controller.abort();
    assert.doesNotThrow(() => handle.dispose());
    assert.equal(reports.length, 1);
  } finally { fixture.stop(); }
});

test("a throw from update() is left to the host (no reportError)", async () => {
  dom();
  const { fixture, state } = failingHost();
  const reports: unknown[] = [];
  const { handle } = fixture.mount({ reportError: (error: unknown) => reports.push(error) });
  try {
    await tick();
    state.boom = true;
    assert.throws(() => handle.update({ presented: true }), /render boom/);
    assert.equal(reports.length, 0);
  } finally { fixture.stop(); }
});

test("without reportError (older host) a fatal render is rethrown and work is unchanged", async () => {
  dom();
  const { fixture, state } = failingHost();
  fixture.mount();
  try {
    await tick();
    state.boom = true;
    assert.throws(() => fixture.notify(), /render boom/);
    assert.equal(fixture.listeners.size, 1);
  } finally { fixture.stop(); }
});
