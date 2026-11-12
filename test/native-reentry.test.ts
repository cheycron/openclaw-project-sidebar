import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE, BRIDGE_LISTENER, NATIVE_VIEW, PINNED, PROJECT_VIEW, TOGGLE, env, fakeHistory, fakeHost, plugin, row, tick } from "./helpers/native-host.ts";

const LEGACY_NATIVE = "oc_project_sidebar_native_preference";

test("the button is registered in both modes with the localized label, folder icon and one action", () => {
  for (const [locale, label, show, back] of [["es-AR", "Proyectos", "Mostrar vista de proyectos", "Volver a la vista nativa"], ["en", "Projects", "Show project view", "Back to the native view"]] as const) {
    for (const stored of [undefined, "1"]) {
      const e = env(stored ? { [ACTIVE]: stored } : {}); const fixture = fakeHost({ locale });
      try {
        const item = fixture.navigation.get(TOGGLE);
        assert.equal(item.label, label); assert.equal(item.icon, "folder"); assert.equal(item.defaultVisible, true);
        assert.deepEqual(item.page, { id: TOGGLE });
        assert.equal(item.actions.length, 1);
        assert.equal(item.actions[0].label, stored ? back : show, "labelled with the destination state");
        assert.equal(fixture.pages.get(TOGGLE).label, label);
      } finally { fixture.stop(); e.restore(); }
    }
  }
});

test("the toolbar tooltip points to the sidebar Projects button in both languages", async () => {
  for (const [locale, text] of [["en", "Projects button"], ["es", "botón Proyectos"]] as const) {
    const e = env(); const fixture = fakeHost({ locale });
    try {
      const { container, handle } = fixture.mount();
      const button = container.querySelector<HTMLButtonElement>(".oc-native-switch-btn")!;
      assert.ok(button.title.includes(text), button.title);
      handle.dispose();
    } finally { fixture.stop(); e.restore(); }
  }
});

test("a click activates the project view and keeps item and pin; the next click returns to native, stops work and keeps them again", async () => {
  const e = env(); const fixture = fakeHost({ rows: [row("one")] }); const history = fakeHistory();
  try {
    assert.deepEqual(fixture.selections, []);
    history.click();
    const first = fixture.mountPage();
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]);
    assert.equal(e.storage.get(ACTIVE), "1");
    assert.equal(history.log.back, 1, "the bridge page steps back once");
    assert.ok(first.container.textContent!.length > 0, "never blank while switching");
    assert.ok(fixture.navigation.has(TOGGLE)); assert.ok(fixture.pins.has(TOGGLE));
    first.handle.dispose(); history.go(-1);
    // The host mounts the replacement in response to the selection.
    const view = fixture.mount(); await tick(); await tick();
    assert.equal(fixture.liveObservers(), 1);
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Volver a la vista nativa");
    // Second click.
    history.click();
    const second = fixture.mountPage();
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(fixture.selections.length, 2);
    assert.equal(e.storage.get(ACTIVE), "0");
    assert.equal(fixture.liveObservers(), 0, "stopWork ran before the host unmounted the view");
    assert.equal(history.log.back, 2);
    second.handle.dispose(); view.handle.dispose();
    assert.ok(fixture.navigation.has(TOGGLE)); assert.ok(fixture.pins.has(TOGGLE));
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Mostrar vista de proyectos");
    assert.ok(!fixture.nav.includes(`pin-${TOGGLE}`), "never unpinned");
    assert.equal(fixture.nav.filter(entry => entry === `pin+${TOGGLE}`).length, 1, "pinned a single time");
    assert.equal(e.live.intervals.size, 0); assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
  } finally { fixture.stop(); e.restore(); }
});

test("back/forward remounting the bridge page never toggles again and never steps back by itself", () => {
  const e = env(); const fixture = fakeHost(); const history = fakeHistory();
  try {
    history.click();
    const first = fixture.mountPage();
    first.handle.dispose(); history.go(-1);
    const switches = fixture.selections.length;
    assert.equal(switches, 1);
    // Forward to the entry that already switched: the host mounts the page again.
    history.go(1);
    const again = fixture.mountPage();
    assert.equal(fixture.selections.length, switches);
    assert.equal(history.log.back, 1, "no automatic second back()");
    assert.ok(again.container.querySelector(".oc-project-reentry-leave"), "the user gets an explicit way out");
    again.container.querySelector<HTMLButtonElement>(".oc-project-reentry-leave")!.click();
    assert.equal(history.log.back, 2);
    assert.equal(fixture.selections.length, switches);
    // Same entry mounted twice without a click in between (host re-mount): still one toggle.
    again.handle.dispose(); history.go(-1); history.go(1); fixture.mountPage();
    assert.equal(fixture.selections.length, switches);
    // A new click after going back pushes a fresh entry and toggles once more.
    history.go(-1); history.click(); fixture.mountPage();
    assert.equal(fixture.selections.length, switches + 1);
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW);
  } finally { fixture.stop(); e.restore(); }
});

test("the same entry mounted twice at once switches once", () => {
  const e = env(); const fixture = fakeHost(); const history = fakeHistory();
  try {
    history.click();
    fixture.mountPage(); fixture.mountPage();
    assert.equal(fixture.selections.length, 1);
    assert.equal(history.log.back, 1);
  } finally { fixture.stop(); e.restore(); }
});

test("quick repeated clicks toggle once per click and the extra remount neither toggles nor overshoots the history", () => {
  const e = env(); const fixture = fakeHost(); const history = fakeHistory();
  try {
    history.click();                    // [A, E1]
    const one = fixture.mountPage();    // toggle #1, back() queued
    history.click();                    // [A, E1, E2] before the first traversal completed
    const two = fixture.mountPage();    // toggle #2, back() queued
    assert.deepEqual(fixture.selections, [PROJECT_VIEW, NATIVE_VIEW]);
    assert.equal(e.storage.get(ACTIVE), "0");
    // The queued traversals run: E2 → E1 (the host re-mounts E1: already handled), then E1 → A.
    two.handle.dispose(); history.go(-1);
    const stale = fixture.mountPage(); one.handle.dispose();
    assert.equal(fixture.selections.length, 2);
    assert.equal(history.log.back, 2, "one step back per click, none from the stale remount");
    assert.equal(history.index, 1);
    stale.handle.dispose(); history.go(-1);
    assert.equal(history.index, 0);
  } finally { fixture.stop(); e.restore(); }
});

test("a bridge page opened as the first history entry switches once and falls back to the app root", () => {
  const e = env(); const fixture = fakeHost(); const history = fakeHistory();
  try {
    fixture.mountPage();
    assert.equal(fixture.selections.length, 1);
    assert.equal(history.log.back, 0); assert.deepEqual(history.log.replace, ["/"]);
  } finally { fixture.stop(); e.restore(); }
});

test("without a usable History API the page still switches once per mounted lifetime", () => {
  const e = env(); const fixture = fakeHost();
  (window as any).history = undefined; (window as any).location = undefined;
  try {
    const first = fixture.mountPage(); fixture.mountPage();
    assert.equal(fixture.selections.length, 1);
    first.handle.dispose();
  } finally { fixture.stop(); e.restore(); }
});

test("the item is not swapped while the bridge page is on screen; it follows the new state once the host leaves", () => {
  const e = env(); const fixture = fakeHost(); const history = fakeHistory();
  try {
    history.click();
    const before = fixture.nav.length;
    const page = fixture.mountPage();
    assert.deepEqual(fixture.nav.slice(before), [], "no item churn while its page is mounted");
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Mostrar vista de proyectos");
    page.handle.dispose();
    assert.deepEqual(fixture.nav.slice(before), [`nav-${TOGGLE}`, `nav+${TOGGLE}`]);
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Volver a la vista nativa");
    assert.ok(fixture.pins.has(TOGGLE), "re-registering the same ID keeps the pin");
  } finally { fixture.stop(); e.restore(); }
});

test("the context-menu action toggles without a page, refreshes its label by re-registering and keeps the pin", () => {
  const e = env(); const fixture = fakeHost({ locale: "en" }); const history = fakeHistory();
  try {
    fixture.navigation.get(TOGGLE).actions[0].run();
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]);
    assert.equal(e.storage.get(ACTIVE), "1");
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Back to the native view");
    fixture.navigation.get(TOGGLE).actions[0].run();
    assert.deepEqual(fixture.selections, [PROJECT_VIEW, NATIVE_VIEW]);
    assert.equal(e.storage.get(ACTIVE), "0");
    assert.equal(fixture.navigation.get(TOGGLE).actions[0].label, "Show project view");
    assert.equal(fixture.navigation.size, 1); assert.equal(fixture.pages.size, 1); assert.ok(fixture.pins.has(TOGGLE));
    assert.ok(!fixture.nav.includes(`pin-${TOGGLE}`));
    assert.equal(history.log.back, 0);
  } finally { fixture.stop(); e.restore(); }
});

test("a pin the user removed is not restored: not on the next activation, not after toggling", () => {
  const e = env();
  const first = fakeHost();
  try { assert.ok(first.pins.has(TOGGLE)); first.pins.delete(TOGGLE); first.navigation.get(TOGGLE).actions[0].run(); assert.equal(first.pins.size, 0); first.stop(); } finally { /* same browser profile below */ }
  const second = fakeHost();
  try {
    assert.ok(second.navigation.has(TOGGLE));
    assert.equal(second.pins.size, 0);
    assert.ok(!second.nav.includes(`pin+${TOGGLE}`));
    second.navigation.get(TOGGLE).actions[0].run();
    assert.ok(!second.nav.includes(`pin+${TOGGLE}`));
  } finally { second.stop(); e.restore(); }
  // A q2 profile that still has the old "already offered" flag is respected as well.
  const legacy = env({ [PINNED]: "1" }); const third = fakeHost();
  try { assert.equal(third.pins.size, 0); } finally { third.stop(); legacy.restore(); }
});

test("legacy native preference: \"0\" (explicit project view) becomes active, anything else stays native, the key is always removed", () => {
  const cases: [string | undefined, string | undefined, boolean][] = [
    ["0", undefined, true], ["1", undefined, false], ["garbage", undefined, false], [undefined, undefined, false],
    ["0", "0", false], ["1", "1", true],
  ];
  for (const [legacy, current, active] of cases) {
    const initial: Record<string, string> = {};
    if (legacy !== undefined) initial[LEGACY_NATIVE] = legacy;
    if (current !== undefined) initial[ACTIVE] = current;
    const e = env(initial); const fixture = fakeHost();
    try {
      assert.equal(e.storage.has(LEGACY_NATIVE), false, `legacy=${legacy} current=${current}`);
      assert.deepEqual(fixture.selections, active ? [PROJECT_VIEW] : [], `legacy=${legacy} current=${current}`);
      if (legacy === "0" && current === undefined) assert.equal(e.storage.get(ACTIVE), "1");
    } finally { fixture.stop(); e.restore(); }
  }
});

test("deactivation disposes item and page, never unpins, and an ended activation cannot toggle", () => {
  const e = env(); const fixture = fakeHost();
  try {
    const action = fixture.navigation.get(TOGGLE).actions[0];
    fixture.stop();
    assert.equal(fixture.navigation.size, 0); assert.equal(fixture.pages.size, 0);
    assert.ok(!fixture.nav.includes(`pin-${TOGGLE}`));
    action.run();
    assert.deepEqual(fixture.selections, []);
    assert.deepEqual(e.listenersLeft(), [], "the bridge listener ends with the activation");
    assert.equal(e.storage.get(PINNED), "1", "the saved flag stays so a plugin refresh does not look like a removal");
  } finally { e.restore(); }
});
