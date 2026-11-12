#!/usr/bin/env node
// Generates the documentation screenshots into docs/images/ from the REAL plugin bundle and CSS,
// mounted in a simulated Control UI host with 100% fictional data.
//
//   npm run build && npm run screenshots
//
// Needs a Chromium: CHROME_PATH, a Playwright-managed browser (~/.cache/ms-playwright) or google-chrome.
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { AGENTS, MAIN_THREAD, PROJECTS, SESSIONS } from "./screenshots/demo-data.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "docs", "images");
const here = join(root, "scripts", "screenshots");

// 1. The real build output: the stylesheet the host would load.
const manifest = JSON.parse(readFileSync(join(root, "openclaw.plugin.json"), "utf8"));
const cssPath = join(root, manifest.controlUi?.styles?.[0] ?? "");
if (!manifest.controlUi?.styles?.[0] || !existsSync(cssPath)) {
  console.error("Built stylesheet not found. Run `npm run build` first.");
  process.exit(1);
}
const pluginCss = readFileSync(cssPath, "utf8");

// 2. The real plugin code, bundled for the browser like test/helpers/bundle.ts (SDK entry stubbed; CSS is injected above).
const bundled = await build({
  entryPoints: [join(root, "src", "control-ui.ts")], bundle: true, write: false, format: "iife", globalName: "ProjectSidebarPlugin",
  platform: "browser", loader: { ".css": "empty" },
  plugins: [{ name: "sdk-definition", setup(b) {
    b.onResolve({ filter: /^openclaw\/plugin-sdk\/control-ui$/ }, () => ({ path: "sdk", namespace: "demo" }));
    b.onLoad({ filter: /.*/, namespace: "demo" }, () => ({ contents: "export const defineControlUiPlugin = value => value" }));
  } }],
});
const pluginJs = bundled.outputFiles[0].text;

// Headless Chromium on a server often has no colour-emoji font, and the view uses a few emoji (unread 💬, archived 🗄).
// Optional: EMOJI_FONT=/path/to/a/colour-emoji.ttf (or a Playwright-bundled Firefox Twemoji) is embedded into the demo page.
function findEmojiFont() {
  if (process.env.EMOJI_FONT) return process.env.EMOJI_FONT;
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(cache)) return undefined;
  for (const dir of readdirSync(cache).filter(name => name.startsWith("firefox"))) {
    const font = join(cache, dir, "firefox", "fonts", "TwemojiMozilla.ttf");
    if (existsSync(font)) return font;
  }
  return undefined;
}
const emojiFont = findEmojiFont();
if (!emojiFont) console.warn("No colour-emoji font found (set EMOJI_FONT); emoji badges may render as empty boxes.");
const emojiCss = emojiFont
  ? `@font-face { font-family: "DemoEmoji"; src: url(data:font/ttf;base64,${readFileSync(emojiFont).toString("base64")}); unicode-range: U+1F000-1FFFF, U+2600-27BF, U+FE0F; }
body { font-family: "DemoEmoji", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }`
  : "";

const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  chat: icon('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>'),
  sessions: icon('<rect x="4" y="4" width="16" height="6" rx="1.5"/><rect x="4" y="14" width="16" height="6" rx="1.5"/>'),
  folder: icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  agents: icon('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  settings: icon('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'),
};

const page = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Project Sidebar demo</title>
<style>${readFileSync(join(here, "host-theme.css"), "utf8")}
.sidebar-rail__pin { display: contents; }
.sidebar-rail__pin a.nav-item--active { background: rgba(122, 162, 247, 0.16); color: var(--accent); }</style>
<style>${emojiCss}</style>
<style id="plugin-css">${pluginCss}</style></head><body>
<div class="shell">
  <nav class="sidebar-rail" aria-label="Rail">
    <div class="sidebar-rail__brand">C</div>
    <button class="sidebar-rail__button" data-navigation-view="pages" aria-pressed="false">${ICONS.chat}Chat</button>
    <button class="sidebar-rail__button" data-navigation-view="sessions" aria-pressed="true">${ICONS.sessions}Sessions</button>
    <div class="sidebar-rail__pin" data-sidebar-entry="plugin:project-sidebar/project-view-reentry"><a class="nav-item" href="#projects">${ICONS.folder}Projects</a></div>
    <button class="sidebar-rail__button" data-navigation-view="online" aria-pressed="false">${ICONS.agents}Agents</button>
    <div class="sidebar-rail__spacer"></div>
    <button class="sidebar-rail__button" aria-pressed="false">${ICONS.settings}Settings</button>
  </nav>
  <aside class="sidebar-shell">
    <div class="sidebar-shell__header">Sessions <small>demo workspace</small></div>
    <div class="sidebar-shell__body"></div>
  </aside>
  <main class="main">
    <div class="main__top">${MAIN_THREAD.title} <span>· Bob</span></div>
    <div class="main__thread">${MAIN_THREAD.messages.map(([who, text]) => `<div class="msg msg--${who}">${text}</div>`).join("")}</div>
    <div class="main__composer">Message Bob…</div>
  </main>
</div>
<script>window.__DEMO__ = ${JSON.stringify({ AGENTS, PROJECTS, SESSIONS })};
localStorage.setItem("oc_project_sidebar_projects_active", "1");</script>
<script>${pluginJs}</script>
<script>${readFileSync(join(here, "demo-host.js"), "utf8")}</script>
</body></html>`;

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    const dirs = readdirSync(cache).filter(name => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
    for (const dir of dirs) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
        if (existsSync(join(cache, dir, rel))) return join(cache, dir, rel);
      }
    }
  }
  for (const candidate of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"]) if (existsSync(candidate)) return candidate;
  return undefined;
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium(), args: ["--no-sandbox", "--font-render-hinting=none"] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 840 }, deviceScaleFactor: 2, colorScheme: "dark", locale: "en-US" });

async function fresh() {
  const tab = await ctx.newPage();
  await tab.setContent(page(), { waitUntil: "load" });
  await tab.waitForFunction(() => window.__demoReady === true);
  await tab.waitForSelector(".oc-project-card");
  await tab.waitForTimeout(250);
  return tab;
}
const shot = async (tab, name, clip) => {
  await tab.mouse.move(1100, 700); // keep the pointer away from hover states
  await tab.screenshot({ path: join(outDir, name), clip });
  console.log(`wrote docs/images/${name}`);
};
const H = 840;
const SIDE = { x: 0, y: 0, width: 60 + 340, height: H };

// (a) overview
let tab = await fresh();
// Expand the delegation trees (subagents) of the two busiest sessions.
for (const title of ["Redesign checkout flow", "Nightly ETL fails"]) {
  await tab.locator(".oc-session-card").filter({ hasText: title }).first().locator(".oc-delegation-btn").click();
}
await tab.waitForTimeout(250);
await shot(tab, "overview.png", { x: 0, y: 0, width: 1180, height: H });

// (b) search applied
await tab.fill(".oc-search-input", "checkout");
await tab.waitForTimeout(400);
await shot(tab, "search.png", SIDE);
await tab.close();

// (c) session context menu
tab = await fresh();
const row = tab.locator('.oc-session-card[data-session-key]').filter({ hasText: "Fix hydration mismatch" }).first();
await row.hover();
await row.locator(".oc-action-more").first().click();
await tab.waitForSelector(".oc-context-menu");
await tab.waitForTimeout(250);
await shot(tab, "session-menu.png", { x: 0, y: 0, width: 760, height: H });
await tab.close();

// (c2) agent picker expanded
tab = await fresh();
await tab.locator(".oc-agent-rail-header, .oc-agent-rail-toggle, .oc-agent-rail button").first().click().catch(() => {});
await tab.waitForTimeout(400);
await shot(tab, "agents.png", SIDE);
await tab.close();

// (d) archived sessions revealed with the toolbar toggle
tab = await fresh();
await tab.click(".oc-archived-toggle-btn");
await tab.waitForSelector(".oc-session-card.is-archived, .oc-session-card[data-archived='true']", { timeout: 4000 }).catch(() => {});
await tab.waitForTimeout(500);
await shot(tab, "archived.png", SIDE);
await tab.close();

// (e) the Projects button on the rail
tab = await fresh();
await shot(tab, "rail-projects.png", { x: 0, y: 0, width: 60 + 340, height: 282 });
await tab.close();

await browser.close();
