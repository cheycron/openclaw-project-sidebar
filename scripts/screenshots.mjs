#!/usr/bin/env node
// Captures the documentation screenshots (docs/images/*.png) from the REAL OpenClaw Control UI: installs a plugin
// archive into a throwaway state directory, starts a loopback-only Gateway with a random token, seeds fictional
// agents, projects and sessions, drives headless Chromium and removes everything it started. Same disposable setup
// as scripts/smoke-gateway.mjs; it never reads ~/.openclaw or touches a running Gateway.
//
//   npm run build && npm run screenshots                          # packs the current build
//   SCREENSHOT_ARCHIVE=path/to/plugin.tgz npm run screenshots    # an exact release archive, no build needed
//
// OPENCLAW_ENTRY      openclaw.mjs of the OpenClaw to capture (default: the devDependency).
// SCREENSHOT_TMPDIR   parent of the throwaway directory (default /tmp, outside the checkout).
// SCREENSHOT_OUT_DIR  destination (default docs/images/ in this checkout).
// CHROME_PATH         Chromium binary; otherwise a Playwright-managed browser or google-chrome.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(process.env.SCREENSHOT_OUT_DIR ?? join(root, "docs", "images"));
const entry = resolve(process.env.OPENCLAW_ENTRY ?? join(root, "node_modules", "openclaw", "openclaw.mjs"));
const freePort = () => new Promise((ok, fail) => {
  const server = createServer().once("error", fail).listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => ok(port)); });
});
const port = await freePort();
const dir = mkdtempSync(join(process.env.SCREENSHOT_TMPDIR ?? "/tmp", "project-sidebar-shots-"));
const shots = ["overview.png", "search.png", "session-menu.png"];
const token = randomBytes(24).toString("hex");
for (const sub of ["home", "state", "projects", "agents"]) mkdirSync(join(dir, sub));

// Fictional agents with generated letter avatars (data: URIs, so no font or network is needed).
const avatar = (letter, fill) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${fill}"/><text x="32" y="42" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`).toString("base64")}`;
const agents = {
  main: { identity: { name: "Nova", avatar: avatar("N", "#6366f1") } },
  atlas: { workspace: join(dir, "agents", "atlas"), identity: { name: "Atlas", avatar: avatar("A", "#0d9488") } },
  pixel: { workspace: join(dir, "agents", "pixel"), identity: { name: "Pixel", avatar: avatar("P", "#db2777") } },
};
writeFileSync(join(dir, "openclaw.json"), JSON.stringify({
  gateway: { mode: "local", bind: "loopback", port, auth: { mode: "token", token }, controlUi: { experimental: { customPlugins: true } } },
  agents: { ownership: "explicit", defaults: { systemAgent: { agentId: "main" } }, entries: agents },
}), { mode: 0o600 });
const env = { PATH: process.env.PATH ?? "", HOME: join(dir, "home"), OPENCLAW_HOME: join(dir, "home"), OPENCLAW_STATE_DIR: join(dir, "state"), OPENCLAW_CONFIG_PATH: join(dir, "openclaw.json") };
const redact = text => String(text ?? "").split(token).join("<token>");
const log = message => console.error(`[screenshots] ${redact(message)}`);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: options.cwd ?? dir, env, encoding: "utf8", timeout: 180_000, maxBuffer: 16 << 20 });
  if (result.status !== 0) throw new Error(`${[command, ...args].map(redact).join(" ")} exited ${result.status}: ${redact((result.stderr || result.stdout).slice(-1500))}`);
  return result;
}
const openclaw = (args, options) => run(process.execPath, [entry, ...args], options);
// A fresh state directory makes the Gateway restart once after its first-boot migrations: retry transport errors.
async function call(method, params) {
  const until = Date.now() + 90_000;
  for (;;) {
    const result = spawnSync(process.execPath, [entry, "gateway", "call", method, "--json", "--expect-url", `ws://127.0.0.1:${port}`, "--params", JSON.stringify(params)], { cwd: dir, env, encoding: "utf8", timeout: 60_000 });
    if (result.status === 0) return JSON.parse(result.stdout);
    if (!/gateway_transport_error/.test(result.stdout) || Date.now() > until) throw new Error(`${method} failed: ${redact(result.stdout.slice(-1000))}`);
    await new Promise(r => setTimeout(r, 2000));
  }
}

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter(name => /^chromium-\d+$/.test(name)).sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))) {
      for (const rel of ["chrome-linux64/chrome", "chrome-linux/chrome", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
        if (existsSync(join(cache, dir, rel))) return join(cache, dir, rel);
      }
    }
  }
  for (const candidate of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"]) if (existsSync(candidate)) return candidate;
  return undefined;
}

async function seed() {
  // Three registered git checkouts (fictional), sessions for each agent and one delegated child session.
  for (const [id, name] of [["aurora-web", "Aurora Web"], ["ledger-api", "Ledger API"], ["docs-portal", "Docs Portal"]]) {
    const path = join(dir, "projects", id);
    mkdirSync(path);
    run("git", ["-C", path, "init", "-q", "-b", "main"]);
    run("git", ["-C", path, "-c", "user.name=Demo", "-c", "user.email=demo@example.invalid", "commit", "-q", "--allow-empty", "-m", "init"]);
    await call("projects.register", { path, name });
  }
  const keys = {};
  for (const [displayName, agentId, projectId] of [
    ["Write the install guide", "pixel", "docs-portal"],
    ["Rate limiting for /v2", "main", "ledger-api"],
    ["Nightly ETL fails on empty batch", "atlas", "ledger-api"],
    ["Fix dark-mode contrast", "pixel", "aurora-web"],
    ["Add order history page", "atlas", "aurora-web"],
    ["Weekly planning notes", "main"],
    ["Redesign checkout flow", "main", "aurora-web"],
  ]) {
    keys[displayName] = (await call("sessions.create", { agentId, displayName, ...(projectId ? { projectId } : {}) })).key;
  }
  await call("sessions.create", { agentId: "pixel", displayName: "Audit payment form a11y", projectId: "aurora-web", parentSessionKey: keys["Redesign checkout flow"], spawnDepth: 1 });
  // chat.inject appends assistant notes to the transcript without an agent run (no model needed).
  for (const message of [
    "Checkout redesign: plan agreed. Step 1 merges shipping and payment into one page; step 2 adds saved addresses.",
    "Step 1 is done on branch `checkout-one-page`. The form now validates inline and the total updates as you type.",
    "I delegated an accessibility pass of the payment form to Pixel. Next: wire up the saved-address picker.",
  ]) await call("chat.inject", { sessionKey: keys["Redesign checkout flow"], message });
}

async function capture(base) {
  const PIN = '[data-sidebar-entry="plugin:project-sidebar/project-view-reentry"] a';
  const W = 1280, H = 800;
  const browser = await chromium.launch({ executablePath: findChromium(), env: { ...process.env, TMPDIR: "/tmp" }, args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"] });
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, colorScheme: "dark", locale: "en-US" });
    const page = await context.newPage();
    page.on("pageerror", error => log(`pageerror: ${error.message}`));
    await page.goto(`${base}/#token=${token}`);
    await page.waitForSelector(".shell", { timeout: 30_000 });
    // First run lands on model setup; the session list needs a chat page (as in scripts/smoke-rail.mjs).
    await page.evaluate(() => { history.pushState({}, "", "/chat"); dispatchEvent(new PopStateEvent("popstate")); });
    await page.waitForSelector(PIN, { timeout: 30_000 });
    // The host's one-off community invite card would cover the end of the list.
    const invite = page.locator(".invite__close");
    if (await invite.count()) await invite.first().click();
    for (let i = 0; i < 3 && !(await page.$(".oc-project-sidebar")); i++) { await page.click(PIN); await page.waitForTimeout(800); }
    await page.waitForSelector(".oc-project-card");

    const row = title => page.locator(".oc-session-card").filter({ hasText: title }).first();
    const shot = async (name, clip) => {
      await page.mouse.move(W - 40, H / 2); // keep the pointer away from hover states and tooltips
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(dir, name), ...(clip ? { clip } : {}) });
    };
    const sidebarRight = async () => Math.ceil(await page.evaluate(() => document.querySelector(".oc-project-sidebar").getBoundingClientRect().right));

    // (a) overview: project view next to a real conversation, with its delegated child session expanded.
    await row("Redesign checkout flow").locator(".oc-session-select").click();
    await page.getByText("Checkout redesign: plan agreed").waitFor({ timeout: 20_000 });
    const project = page.locator(".oc-project-card").filter({ has: page.getByText("Aurora Web", { exact: true }) });
    const rootRow = project.locator(".oc-session-card.is-direct.is-root").filter({ hasText: "Redesign checkout flow" });
    await rootRow.locator(".oc-delegation-btn").click();
    await project.locator(".oc-session-children .oc-session-card.is-delegation").filter({ hasText: "Audit payment form a11y" }).waitFor();
    if (await page.locator(".oc-project-sidebar .oc-session-card.is-root.is-internal").count()) {
      throw new Error("Demo conversations must render as direct sessions, not root tasks");
    }
    await shot("overview.png");

    // (b) search: titles, agents and last-message text.
    await page.fill(".oc-search-input", "checkout");
    await row("Add order history page").waitFor({ state: "hidden" });
    await row("Redesign checkout flow").waitFor({ state: "visible" });
    await shot("search.png", { x: 0, y: 0, width: await sidebarRight(), height: 370 });
    await page.fill(".oc-search-input", "");
    await row("Add order history page").waitFor({ state: "visible" });

    // (c) a session's context menu.
    await row("Redesign checkout flow").locator(".oc-session-select").click({ button: "right" });
    const menu = page.locator(".oc-context-menu");
    await menu.waitFor();
    await menu.getByText("Redesign checkout flow", { exact: true }).waitFor();
    await menu.locator(".oc-context-delete").waitFor({ state: "visible" });
    const box = await menu.boundingBox();
    if (!box || box.x + box.width > W || box.y + box.height > H) throw new Error("Session menu is outside the screenshot viewport");
    const right = Math.min(W, Math.ceil(Math.max(await sidebarRight(), box.x + box.width) + 16));
    const bottom = Math.min(H, Math.ceil(box.y + box.height + 16));
    await shot("session-menu.png", { x: 0, y: 0, width: right, height: bottom });
    await context.close();
  } finally {
    await browser.close();
  }
}

let gateway;
let exitCode = 1;
try {
  log(`OpenClaw: ${openclaw(["--version"]).stdout.trim()}`);
  let archive = process.env.SCREENSHOT_ARCHIVE && resolve(process.env.SCREENSHOT_ARCHIVE);
  if (!archive) {
    archive = join(dir, "project-sidebar.tgz");
    run(process.execPath, [join(root, "node_modules", "openclaw", "openclaw.mjs"), "plugins", "pack", "--json", "--out", archive], { cwd: root });
  }
  log(`archive ${archive.startsWith(dir) ? "(packed from dist/)" : archive.split("/").pop()} sha256 ${createHash("sha256").update(readFileSync(archive)).digest("hex")}`);
  // --force: a local archive is outside ClawHub review; --accept-capabilities: required consent.
  openclaw(["plugins", "install", archive, "--force", "--accept-capabilities"]);

  gateway = spawn(process.execPath, [entry, "gateway", "run", "--port", String(port), "--bind", "loopback"], { cwd: dir, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let gatewayLog = "";
  const keep = chunk => { gatewayLog = (gatewayLog + chunk).slice(-20_000); };
  gateway.stdout.on("data", keep); gateway.stderr.on("data", keep);
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (gateway.exitCode !== null) throw new Error(`Gateway exited ${gateway.exitCode}: ${redact(gatewayLog.slice(-1500))}`);
    try { if ((await fetch(base)).ok) break; } catch { /* not listening yet */ }
    if (Date.now() > deadline) throw new Error(`Gateway did not answer on ${base}: ${redact(gatewayLog.slice(-1500))}`);
    await new Promise(r => setTimeout(r, 1000));
  }
  log(`Gateway listening on ${base}`);
  await seed();
  await capture(base);
  mkdirSync(outDir, { recursive: true });
  for (const name of shots) {
    copyFileSync(join(dir, name), join(outDir, name));
    log(`wrote ${name}`);
  }
  exitCode = 0;
} catch (error) {
  log(error?.stack ?? error);
} finally {
  if (gateway && gateway.exitCode === null) {
    // The Gateway spawns workers: stop the whole process group it leads.
    try { process.kill(-gateway.pid, "SIGTERM"); } catch { /* already gone */ }
    const until = Date.now() + 20_000;
    while (Date.now() < until) {
      try { process.kill(-gateway.pid, 0); } catch { break; }
      await new Promise(r => setTimeout(r, 500));
    }
    try { process.kill(-gateway.pid, "SIGKILL"); } catch { /* stopped */ }
  }
  rmSync(dir, { recursive: true, force: true });
}
process.exit(exitCode);
