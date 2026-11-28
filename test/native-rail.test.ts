import test from "node:test";
import assert from "node:assert/strict";
import { bundle } from "./helpers/bundle.ts";
import { ACTIVE, BRIDGE_LISTENER, NATIVE_VIEW, PROJECT_VIEW, env, fakeHistory, fakeHost, plugin, sleep } from "./helpers/native-host.ts";

// ---- Rail bridge: Projects as one more view of the host's sidebar rail -------------------------------
// linkedom has no real capture/bubble propagation, so a small dispatcher plays the browser's part: capture
// listeners registered on the document run first (and can stop the event); then the host's own delegated handlers
// run, copied from the bundle (control-ui-boot-shared, rail button click) and the plugin link (navigates).
const ENTRY = "plugin:project-sidebar/project-view-reentry";

class FakeMutationObserver {
  static all: FakeMutationObserver[] = [];
  targets: any[] = []; connected = true; callback: (records: any[]) => void;
  constructor(callback: (records: any[]) => void) { this.callback = callback; FakeMutationObserver.all.push(this); }
  observe(target: any) { this.targets.push(target); }
  disconnect() { this.connected = false; this.targets = []; }
}

function railEnv(e: ReturnType<typeof env>) {
  const capture: ((event: any) => void)[] = [];
  const add = document.addEventListener.bind(document);
  (document as any).addEventListener = (type: string, listener: any, options?: any) => {
    if (type === "click" && options === true) capture.push(listener);
    return add(type, listener, options);
  };
  const remove = document.removeEventListener.bind(document);
  (document as any).removeEventListener = (type: string, listener: any, options?: any) => {
    if (type === "click" && options === true) { const index = capture.indexOf(listener); if (index >= 0) capture.splice(index, 1); }
    return remove(type, listener, options);
  };
  FakeMutationObserver.all = [];
  (globalThis as any).MutationObserver = FakeMutationObserver;
  const warnings: string[] = []; const realWarn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args.join(" ")); };
  return { capture, warnings, restore() { console.warn = realWarn; delete (globalThis as any).MutationObserver; e.restore(); } };
}

function fakeRail(rail: ReturnType<typeof railEnv>, options: { open?: boolean; view?: string; mobile?: boolean; toggle?: boolean; pin?: boolean; shell?: boolean; sameKeepsOpen?: boolean; toggleClass?: string; back?: boolean } = {}) {
  const state = { open: options.open ?? true, view: options.view ?? "sessions", mobile: !!options.mobile };
  const navigated: string[] = []; const toggled: number[] = [];
  const shell = document.createElement("div"); shell.className = state.mobile ? "shell shell--mobile-nav" : "shell";
  const buttons: Record<string, any> = {};
  const railEl = document.createElement("div"); railEl.className = "sidebar-rail";
  for (const view of ["pages", "sessions", "online"]) {
    const button = document.createElement("button"); button.className = "sidebar-rail__button"; button.setAttribute("data-navigation-view", view);
    buttons[view] = button; railEl.append(button);
  }
  const pin = document.createElement("div"); pin.className = "sidebar-rail__pin"; pin.setAttribute("data-sidebar-entry", ENTRY);
  const anchor = document.createElement("a"); anchor.className = "nav-item"; anchor.setAttribute("href", "/plugins/project-sidebar/project-view-reentry");
  pin.append(anchor); if (options.pin !== false) railEl.append(pin);
  const toggle = document.createElement("button"); toggle.className = options.toggleClass ?? "shell-chrome-controls__button shell-chrome-controls__nav-toggle";
  const back = document.createElement("button"); back.className = "mobile-nav-toggle topbar-nav-toggle topbar-back";
  const backs: number[] = [];
  if (options.back) shell.append(back);
  shell.append(railEl); if (options.toggle !== false) shell.append(toggle);
  if (options.shell !== false) document.body.append(shell);
  const fire = () => {
    for (const observer of FakeMutationObserver.all) if (observer.connected && observer.targets.length) observer.callback([{ type: "attributes", target: buttons.sessions }]);
  };
  const render = () => {
    for (const view of Object.keys(buttons)) buttons[view].setAttribute("aria-pressed", String(state.open && state.view === view));
    fire();
  };
  render();
  const dispatch = (target: any, init: any = {}) => {
    const event: any = { type: "click", target, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, detail: 1, ...init,
      defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const listener of [...rail.capture]) listener(event);
    if (event.stopped) return event;
    // Host handlers (bubble phase, delegated).
    const rb = target.closest("[data-navigation-view]");
    if (rb) {
      const view = rb.getAttribute("data-navigation-view"); const same = state.view === view;
      // 2026.12.1-beta.1 (app-sidebar-rail.tsx:287): an already pressed Sessions button returns.
      if (options.sameKeepsOpen && same && state.open) return event;
      state.view = view;
      if (!state.mobile && ((same && view !== "online") || !state.open)) state.open = !state.open;
      render();
    } else if (target.closest(".topbar-back")) { backs.push(1); }
    else if (target === toggle) { state.open = !state.open; toggled.push(1); render(); }
    else if (target.closest("a[href]") && event.button === 0 && !event.ctrlKey && !event.metaKey) { event.preventDefault(); navigated.push(target.closest("a").getAttribute("href")); }
    return event;
  };
  for (const element of [...Object.values(buttons), anchor, toggle, back]) element.click = () => dispatch(element);
  return { state, buttons, anchor, toggle, navigated, toggled, backs, dispatch, render, shell };
}

test("rail matrix, Sessions button: open+native closes (untouched); closed opens native; open+plugin goes native and stays open", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    // open + native: the host's own behaviour, nothing of ours.
    let fixture = fakeHost(); let dom = fakeRail(rail);
    let event = dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, false); assert.equal(event.defaultPrevented, false);
    assert.deepEqual(fixture.selections, []); assert.equal(e.storage.get(ACTIVE), undefined);
    // closed (native): opens, still native.
    dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, true); assert.deepEqual(fixture.selections, []);
    fixture.stop(); dom.shell.remove();
    // closed + plugin: opens in native mode.
    e.storage.set(ACTIVE, "1");
    fixture = fakeHost(); dom = fakeRail(rail, { open: false });
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]);
    dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, true);
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(e.storage.get(ACTIVE), "0");
    fixture.stop(); dom.shell.remove();
    // open + plugin: native, and the sidebar stays open (the host's same-view toggle is neutralised).
    e.storage.set(ACTIVE, "1");
    fixture = fakeHost(); dom = fakeRail(rail, { open: true });
    event = dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, true, "stays open");
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(e.storage.get(ACTIVE), "0");
    // …and now it is a plain native button again: the next click closes.
    event = dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, false); assert.equal(event.defaultPrevented, false);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("rail matrix, Projects button: closed opens the plugin view; open+native switches; open+plugin closes; never navigates or steps back", async () => {
  const e = env(); const rail = railEnv(e); const history = fakeHistory();
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: false });
    // closed → open in plugin mode
    let event = dom.dispatch(dom.anchor);
    assert.equal(event.defaultPrevented, true);
    assert.equal(dom.state.open, true); assert.deepEqual(fixture.selections, [PROJECT_VIEW]); assert.equal(e.storage.get(ACTIVE), "1");
    // open + plugin → closes, the choice stays plugin (no new selection)
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, false); assert.deepEqual(fixture.selections, [PROJECT_VIEW]); assert.equal(e.storage.get(ACTIVE), "1");
    // closed + plugin → opens again, no selection churn
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, true); assert.equal(fixture.selections.length, 1);
    // back to native through the Sessions button (open + plugin → native, stays open)
    dom.dispatch(dom.buttons.sessions);
    assert.equal(dom.state.open, true); assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW);
    // open + native → plugin, stays open
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, true); assert.deepEqual(fixture.selections.at(-1), PROJECT_VIEW); assert.equal(fixture.selections.length, 3);
    // another rail view open (pages): switches to Sessions + plugin, stays open
    dom.dispatch(dom.buttons.pages); assert.equal(dom.state.view, "pages");
    dom.dispatch(dom.buttons.sessions);              // plugin + (not pressed) → native
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(dom.state.view, "sessions");
    dom.dispatch(dom.buttons.pages);
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.view, "sessions"); assert.equal(dom.state.open, true);
    assert.deepEqual(fixture.selections.at(-1), PROJECT_VIEW);
    // Never the bridge page: no navigation, no history.back(), no page mounted
    assert.deepEqual(dom.navigated, []); assert.equal(history.log.back, 0); assert.deepEqual(history.log.replace, []);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("rail indicator: Projects looks active (and Sessions does not) only with the sidebar open on the plugin view; all of it is undone", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: true });
    const active = () => dom.anchor.classList.contains("nav-item--active");
    assert.equal(active(), false, "native mode: nothing marked");
    assert.equal(FakeMutationObserver.all.filter(o => o.connected).length, 0, "native mode: nothing observed");
    dom.dispatch(dom.anchor);                          // open + native → plugin
    assert.equal(active(), true); assert.equal(dom.anchor.getAttribute("aria-current"), "page");
    assert.equal(dom.buttons.sessions.style.getPropertyValue("background"), "transparent");
    assert.equal(dom.buttons.sessions.getAttribute("aria-pressed"), "true", "the host's own attribute is never rewritten");
    dom.dispatch(dom.anchor);                          // open + plugin → closed
    assert.equal(active(), false); assert.equal(dom.anchor.hasAttribute("aria-current"), false);
    assert.equal(dom.buttons.sessions.style.getPropertyValue("background"), "");
    dom.dispatch(dom.anchor);                          // closed → open (plugin)
    assert.equal(active(), true);
    dom.dispatch(dom.buttons.sessions);                // plugin → native
    assert.equal(active(), false); assert.equal(dom.buttons.sessions.style.getPropertyValue("color"), "");
    assert.equal(FakeMutationObserver.all.filter(o => o.connected).length, 0, "back to native: observer gone");
    dom.dispatch(dom.anchor); assert.equal(active(), true);
    fixture.stop();
    assert.equal(active(), false, "deactivation clears the marks");
    assert.equal(dom.buttons.sessions.style.getPropertyValue("background"), "");
    assert.equal(FakeMutationObserver.all.filter(o => o.connected).length, 0);
    assert.deepEqual(e.listenersLeft(), []); assert.equal(rail.capture.length, 0);
    dom.shell.remove();
  } finally { rail.restore(); }
});

test("with the plugin idle the native list and rail stay 100% original: no marks, observers, RPC, timers or extra listeners", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: true });
    for (const view of ["pages", "sessions", "online", "sessions", "sessions"]) {
      const event = dom.dispatch(dom.buttons[view]);
      assert.equal(event.defaultPrevented, false); assert.equal(event.stopped, false);
    }
    await sleep(30);
    assert.deepEqual(fixture.selections, []); assert.equal(fixture.calls.length, 0); assert.equal(fixture.observers.length, 0);
    assert.equal(fixture.subscribers.size, 0); assert.equal(e.live.intervals.size, 0);
    assert.deepEqual(e.listenersLeft(), BRIDGE_LISTENER);
    assert.equal(FakeMutationObserver.all.length, 0);
    assert.equal(document.querySelectorAll("[class*=oc-], [style]").length, 0, "no plugin DOM or inline style anywhere");
    assert.equal(dom.anchor.classList.contains("nav-item--active"), false);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("without the host rail DOM it degrades to the bridge page and warns once; modified clicks keep the browser's behaviour", async () => {
  const e = env(); const rail = railEnv(e); const history = fakeHistory();
  try {
    const fixture = fakeHost();
    // No rail at all: only the pinned link exists.
    const dom = fakeRail(rail, { pin: true });
    for (const view of ["pages", "sessions", "online"]) dom.buttons[view].remove();
    let event = dom.dispatch(dom.anchor);
    assert.equal(event.defaultPrevented, true, "the host's own link handler ran");
    assert.deepEqual(dom.navigated, ["/plugins/project-sidebar/project-view-reentry"], "q3 behaviour: opens the bridge page");
    assert.equal(rail.warnings.length, 1);
    dom.dispatch(dom.anchor); assert.equal(rail.warnings.length, 1, "warned once");
    assert.deepEqual(fixture.selections, []);
    // The bridge page still toggles (fallback path intact).
    history.click(); const page = fixture.mountPage();
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]); page.handle.dispose();
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
  const e2 = env(); const rail2 = railEnv(e2);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail2, { open: false });
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }, { shiftKey: true }]) {
      const event = dom.dispatch(dom.anchor, init);
      assert.equal(event.stopped, false); assert.equal(dom.state.open, false);
    }
    assert.deepEqual(fixture.selections, []);
    // A page with no rail DOM at all must not throw on any click.
    dom.shell.remove(); dom.dispatch(document.body);
    fixture.stop();
  } finally { rail2.restore(); }
});

test("mobile drawer: Projects switches to the plugin view; with the plugin already shown it closes the drawer through the host toggle", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { mobile: true, open: true });
    dom.dispatch(dom.anchor);
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]); assert.equal(dom.state.open, true);
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, false); assert.equal(dom.toggled.length, 1); assert.equal(fixture.selections.length, 1);
    // Native Sessions while the plugin is shown: native, drawer untouched (the rail never toggles it on mobile).
    dom.state.open = true; dom.render();
    dom.dispatch(dom.buttons.sessions);
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(dom.state.open, true);
    fixture.stop(); dom.shell.remove();
    // No toggle found: bridge page fallback.
    e.storage.set(ACTIVE, "1");
    const second = fakeHost(); const noToggle = fakeRail(rail, { mobile: true, open: true, toggle: false });
    const event = noToggle.dispatch(noToggle.anchor);
    assert.equal(noToggle.navigated.length, 1); assert.equal(rail.warnings.length, 1); void event;
    second.stop(); noToggle.shell.remove();
  } finally { rail.restore(); }
});

test("host that keeps an open section open (beta): open+plugin degrades once to staying on the project view, no shortcut or toggle", async () => {
  const e = env(); const rail = railEnv(e); const history = fakeHistory();
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: false, sameKeepsOpen: true });
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, true); assert.deepEqual(fixture.selections, [PROJECT_VIEW]);
    // First close request: the host ignores it; the bridge notices after the host's tick.
    let event = dom.dispatch(dom.anchor);
    assert.equal(event.defaultPrevented, true);
    assert.equal(dom.state.open, true);
    await sleep(5);
    assert.equal(rail.warnings.filter(w => w.includes("repeated Sessions click")).length, 1);
    // From now on open+plugin is a stable no-op: no host click, no toggle, no navigation, still the plugin view.
    const before = dom.toggled.length;
    event = dom.dispatch(dom.anchor);
    assert.equal(event.defaultPrevented, true); assert.equal(dom.state.open, true);
    await sleep(5);
    assert.equal(rail.warnings.filter(w => w.includes("repeated Sessions click")).length, 1, "noted once");
    assert.equal(dom.toggled.length, before); assert.deepEqual(dom.navigated, []); assert.equal(history.log.back, 0);
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]); assert.equal(e.storage.get(ACTIVE), "1");
    assert.ok(dom.anchor.classList.contains("nav-item--active"));
    // Native Sessions and back still work; closed (via the host's own toggle) reopens on the plugin view.
    dom.dispatch(dom.buttons.sessions);
    assert.deepEqual(fixture.selections.at(-1), NATIVE_VIEW); assert.equal(dom.state.open, true);
    dom.dispatch(dom.anchor); assert.deepEqual(fixture.selections.at(-1), PROJECT_VIEW);
    dom.dispatch(dom.toggle); assert.equal(dom.state.open, false);
    dom.dispatch(dom.anchor); assert.equal(dom.state.open, true);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("stable host: a close that lands on the host's next tick is not mistaken for a keep-open host", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: true });
    dom.dispatch(dom.anchor);                                 // open + native → plugin
    // Simulate an asynchronous attribute update: the host closes, but renders aria-pressed later.
    let deferred = false;
    dom.buttons.sessions.click = () => {
      dom.state.open = false; deferred = true; queueMicrotask(() => { for (const v of Object.keys(dom.buttons)) dom.buttons[v].setAttribute("aria-pressed", "false"); });
    };
    dom.dispatch(dom.anchor);
    assert.ok(deferred);
    await sleep(5);
    assert.equal(rail.warnings.filter(w => w.includes("repeated Sessions click")).length, 0);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("desktop focus: closing through the host's Sessions button returns focus to the Projects item (now and after the host's tick)", async () => {
  const e = env(); const rail = railEnv(e);
  let focused: any = null;
  Object.defineProperty(document, "activeElement", { configurable: true, get: () => focused ?? document.body });
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: false });
    dom.anchor.focus = () => { focused = dom.anchor; };
    const hostClick = dom.buttons.sessions.click;
    // The host focuses the open view's button, once synchronously and once on its next tick.
    dom.buttons.sessions.click = () => { hostClick(); focused = dom.buttons.sessions; setTimeout(() => { focused = dom.buttons.sessions; }, 0); };
    focused = dom.anchor; dom.dispatch(dom.anchor);           // closed → open plugin
    assert.equal(focused, dom.anchor);
    await sleep(5); assert.equal(focused, dom.anchor, "after the host's tick");
    dom.dispatch(dom.anchor);                                 // open + plugin → closed
    assert.equal(dom.state.open, false);
    await sleep(5); assert.equal(focused, dom.anchor);
    // Focus elsewhere (e.g. a pointer user clicking while typing): left alone.
    const other = document.createElement("input"); document.body.append(other); focused = other;
    dom.dispatch(dom.anchor); await sleep(5);
    assert.notEqual(focused, dom.anchor);
    fixture.stop(); dom.shell.remove(); other.remove();
  } finally { delete (document as any).activeElement; rail.restore(); }
});

test("mobile drawer toggle: the 2026.11.10 phone header toggle is used and a beta back button is never clicked", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { mobile: true, open: true, back: true, toggleClass: "mobile-nav-toggle mobile-header__navigation" });
    dom.dispatch(dom.anchor);
    assert.deepEqual(fixture.selections, [PROJECT_VIEW]);
    dom.dispatch(dom.anchor);
    assert.equal(dom.state.open, false); assert.equal(dom.toggled.length, 1); assert.deepEqual(dom.backs, []);
    assert.deepEqual(dom.navigated, []);
    fixture.stop(); dom.shell.remove();
  } finally { rail.restore(); }
});

test("re-registering the item (label refresh) re-creates its element: the indicator follows the new link", async () => {
  const e = env(); const rail = railEnv(e);
  try {
    const fixture = fakeHost(); const dom = fakeRail(rail, { open: true });
    dom.dispatch(dom.anchor);
    assert.ok(dom.anchor.classList.contains("nav-item--active"));
    const fresh = document.createElement("a"); fresh.className = "nav-item"; fresh.setAttribute("href", "/x");
    dom.anchor.parentElement!.replaceChildren(fresh);
    const observer = FakeMutationObserver.all.find(o => o.connected)!;
    assert.ok(observer.targets.length >= 2, "the pin's container is watched for re-created items");
    observer.callback([{ type: "childList", target: fresh.parentElement }]);
    assert.ok(fresh.classList.contains("nav-item--active"));
    fixture.stop(); dom.shell.remove();
    assert.equal(fresh.classList.contains("nav-item--active"), false);
  } finally { rail.restore(); }
});
