#!/usr/bin/env node
// Browser smoke of the pinned "Projects" rail item against a REAL, disposable Control UI (loopback Gateway with
// fictional state). It never starts, stops or configures a Gateway: point it at one you own.
//
//   SMOKE_URL=http://127.0.0.1:19500 SMOKE_TOKEN_FILE=/tmp/x/token [SMOKE_EXPECT=collapse|keep-open|auto] \
//     node scripts/smoke-rail.mjs
//
// SMOKE_EXPECT: `collapse` (stable 2026.11.x: open+Projects closes), `keep-open` (2026.12.1-beta.1: the host keeps an
// open section open), `bridge-page` (2026.10.5: no rail, the item navigates to the bridge page) or `auto` (default:
// whichever the host shows, reported as `mode`). Prints one JSON report; exit 1 on any failed check.
// Needs a Chromium: CHROME_PATH, a Playwright-managed browser (~/.cache/ms-playwright) or google-chrome.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = (process.env.SMOKE_URL ?? "").replace(/\/$/, "");
const tokenFile = process.env.SMOKE_TOKEN_FILE;
const expect = process.env.SMOKE_EXPECT ?? "auto";
if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(base) || !tokenFile) {
  console.error("Set SMOKE_URL to a loopback Control UI (http://127.0.0.1:<port>) and SMOKE_TOKEN_FILE to its token file.");
  process.exit(2);
}
const token = readFileSync(tokenFile, "utf8").trim();

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter(name => name.startsWith("chromium")).sort().reverse()) {
      const candidate = join(cache, dir, "chrome-linux", "chrome");
      if (existsSync(candidate)) return candidate;
    }
  }
  for (const candidate of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"]) if (existsSync(candidate)) return candidate;
  return undefined;
}

const PIN = '[data-sidebar-entry="plugin:project-sidebar/project-view-reentry"] a';
const SESSIONS = '[data-navigation-view="sessions"]';
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, ...(detail === undefined ? {} : { detail }) }); };
const redact = text => String(text).split(token).join("<token>");

const browser = await chromium.launch({ executablePath: chromePath(), args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const warnings = [];
let version = null;
let observedMode = null;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  page.on("console", message => { if (message.text().includes("[project-sidebar]")) warnings.push(redact(message.text()).slice(0, 300)); });
  page.on("pageerror", error => warnings.push(`pageerror: ${redact(error.message).slice(0, 300)}`));
  await page.goto(`${base}/#token=${token}`);
  await page.waitForSelector(".shell", { timeout: 30_000 });
  // First run lands on model setup; the session list (and, on older hosts, the pinned item) needs a chat page.
  await page.evaluate(() => { history.pushState({}, "", "/chat"); dispatchEvent(new PopStateEvent("popstate")); });
  await page.waitForSelector(PIN, { timeout: 30_000 });
  version = await page.evaluate(() => document.body.innerText.match(/\b20\d\d\.\d+\.\d+(?:-[\w.]+)?\b/)?.[0] ?? null);

  const state = () => page.evaluate(([pin, sessions]) => {
    const shell = document.querySelector(".shell");
    const anchor = document.querySelector(pin);
    return {
      open: document.querySelector(sessions)?.getAttribute("aria-pressed") === "true",
      collapsed: !!shell?.classList.contains("shell--nav-collapsed"),
      mobile: !!shell?.classList.contains("shell--mobile-nav"),
      plugin: !!document.querySelector(".oc-project-sidebar"),
      pinActive: !!anchor?.classList.contains("nav-item--active"),
      focusOnPin: document.activeElement === anchor,
      path: location.pathname,
      text: (document.querySelector(".oc-project-sidebar")?.textContent ?? "").replace(/\s+/g, " ").slice(0, 400),
    };
  }, [PIN, SESSIONS]);
  const settle = () => page.waitForTimeout(600);
  const ensure = async (open) => {
    // Start from a known rail state using the host's own Sessions button (native mode).
    for (let i = 0; i < 3 && (await state()).open !== open; i++) { await page.click(SESSIONS); await settle(); }
  };

  const hasRail = !!(await page.$(SESSIONS));
  if (!hasRail) {
    observedMode = "bridge-page";
    check("no rail: the host matches SMOKE_EXPECT", expect === "auto" || expect === observedMode, { expect, observed: observedMode });
    // Hosts without the rail (2026.10.5: lit sidebar, no [data-navigation-view]): the Projects item is an ordinary
    // navigation link and the bridge page toggles the view, then steps back to where the user was.
    const start = await state();
    await page.click(PIN); await page.waitForTimeout(2500);
    let s = await state();
    check("no rail: Projects shows the plugin view through the bridge page", s.plugin, s);
    check("no rail: the bridge page returns to the previous page", s.path === start.path, { before: start.path, after: s.path });
    check("no rail: fictional projects are listed", /Alpha Site/.test(s.text) && /Beta API/.test(s.text), s.text);
    check("no rail: the fallback is noted once", warnings.filter(w => w.includes("falls back")).length === 1, warnings);
    await page.click(PIN); await page.waitForTimeout(2500);
    s = await state();
    check("no rail: Projects again returns to the native list", !s.plugin && s.path === start.path, s);
    check("no page errors", !warnings.some(w => w.startsWith("pageerror")), warnings);
    await context.close();
  } else {
    // Desktop matrix.
    await ensure(false);
    const start = await state();
    await page.click(PIN); await settle();
    let s = await state();
    check("desktop: closed + Projects opens the plugin view", s.open && s.plugin && s.pinActive, s);
    check("desktop: the page does not navigate", s.path === start.path, { before: start.path, after: s.path });
    check("desktop: focus stays on Projects after opening", s.focusOnPin);
    check("desktop: fictional projects are listed", /Alpha Site/.test(s.text) && /Beta API/.test(s.text), s.text);

    await page.click(PIN); await settle(); await page.waitForTimeout(200);
    s = await state();
    const mode = s.open ? "keep-open" : "collapse";
    observedMode = mode;
    check(`desktop: open + Projects ${mode === "collapse" ? "closes the sidebar" : "keeps the project view open"}`,
      expect === "auto" || expect === mode, { expect, observed: mode, state: s });
    check("desktop: focus stays on Projects after the second click", s.focusOnPin);
    if (mode === "keep-open") {
      check("desktop: keep-open host is noted once", warnings.filter(w => w.includes("repeated Sessions click")).length === 1, warnings);
      check("desktop: keep-open host still shows the plugin view", s.plugin && s.pinActive);
    }
    if (!s.open) { await page.click(PIN); await settle(); }

    // Native round trip: Sessions while the plugin is shown goes native and stays open; Projects comes back.
    await page.click(SESSIONS); await settle();
    s = await state();
    check("desktop: Sessions from the plugin view goes native and stays open", s.open && !s.plugin && !s.pinActive, s);
    await page.click(PIN); await settle();
    s = await state();
    check("desktop: Projects from the native list returns to the plugin view, still open", s.open && s.plugin && s.pinActive, s);
    // Keyboard: Enter on the focused item behaves like a click.
    await page.focus(PIN); await page.keyboard.press("Enter"); await settle();
    const keyboard = await state();
    check("desktop: Enter on Projects follows the same matrix", mode === "collapse" ? !keyboard.open : keyboard.open && keyboard.plugin, keyboard);
    if (!keyboard.open) { await page.click(PIN); await settle(); }
    await page.click(SESSIONS); await settle();      // leave the browser profile in native mode
    await context.close();

    // Mobile drawer.
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const mobilePage = await phone.newPage();
    mobilePage.on("pageerror", error => warnings.push(`pageerror: ${redact(error.message).slice(0, 300)}`));
    await mobilePage.goto(`${base}/#token=${token}`);
    await mobilePage.waitForSelector(".shell", { timeout: 30_000 });
    await mobilePage.evaluate(() => { history.pushState({}, "", "/chat"); dispatchEvent(new PopStateEvent("popstate")); });
    await mobilePage.waitForTimeout(2500);
    // The closed drawer slides off-canvas (its elements keep client rects): "open" is the host's own aria-pressed on
    // the Sessions button, as in the bridge.
    const drawer = () => mobilePage.evaluate(([pin, sessions]) => ({
      mobile: !!document.querySelector(".shell.shell--mobile-nav"),
      open: document.querySelector(sessions)?.getAttribute("aria-pressed") === "true",
      pin: !!document.querySelector(pin),
      plugin: !!document.querySelector(".oc-project-sidebar"),
      path: location.pathname,
    }), [PIN, SESSIONS]);
    const openDrawer = async () => {
      const toggle = mobilePage.locator(".shell-chrome-controls__nav-toggle, .topbar-nav-toggle, .chat-pane__nav-toggle, .mobile-header__navigation")
        .and(mobilePage.locator(":not(.topbar-back)")).filter({ visible: true }).first();
      if (await toggle.count()) { await toggle.click(); await mobilePage.waitForTimeout(600); }
      return drawer();
    };
    let d = await drawer();
    check("mobile: the shell uses the drawer layout", d.mobile, d);
    if (!d.open) d = await openDrawer();
    if (d.open && d.pin) {
      const path = d.path;
      await mobilePage.click(PIN); await mobilePage.waitForTimeout(600);
      d = await drawer();
      check("mobile: Projects in the open drawer shows the plugin view and keeps it open", d.open && d.plugin, d);
      await mobilePage.click(PIN); await mobilePage.waitForTimeout(600);
      const closed = await drawer();
      check("mobile: Projects again closes the drawer through the host toggle", !closed.open && closed.path === path, closed);
      const reopened = await openDrawer();
      check("mobile: reopening the drawer returns to the plugin view", reopened.open && reopened.plugin, reopened);
    } else {
      check("mobile: drawer with the Projects item could be opened", false, d);
    }
    await phone.close();
    check("no page errors or bridge fallbacks", !warnings.some(w => w.startsWith("pageerror") || w.includes("falls back")), warnings);
  }
} catch (error) {
  check("smoke ran to completion", false, redact(error?.stack ?? error).slice(0, 800));
} finally {
  await browser.close();
}
const failed = checks.filter(c => !c.ok);
console.log(JSON.stringify({ url: base, version, expect, mode: observedMode, passed: checks.length - failed.length, failed: failed.length, warnings, checks }, null, 2));
process.exit(failed.length ? 1 : 0);
