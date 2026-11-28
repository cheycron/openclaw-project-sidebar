#!/usr/bin/env node
// Disposable end-to-end smoke: packs the built plugin, installs it into a throwaway OpenClaw state directory,
// starts a loopback-only Gateway with a random token, seeds fictional git projects and sessions, runs
// scripts/smoke-rail.mjs against it and removes everything it started. Never touches ~/.openclaw or a running Gateway.
//
//   npm run build && node scripts/smoke-gateway.mjs
//
// OPENCLAW_ENTRY  openclaw.mjs of the OpenClaw to test (default: the devDependency; point it at an extracted
//                 beta/floor package for a canary run). Its peer dependency link is created by `plugins install`.
// SMOKE_PORT      loopback port (default 19500). SMOKE_EXPECT is forwarded (collapse | keep-open | bridge-page | auto).
// SMOKE_TMPDIR    parent of the throwaway directory (default /tmp, outside the checkout).
// SMOKE_KEEP=1    keep the temporary directory (logs, report) for inspection; the Gateway is always stopped.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entry = resolve(process.env.OPENCLAW_ENTRY ?? join(root, "node_modules", "openclaw", "openclaw.mjs"));
const port = Number(process.env.SMOKE_PORT ?? 19500);
const dir = mkdtempSync(join(process.env.SMOKE_TMPDIR ?? "/tmp", "project-sidebar-smoke-"));
const token = randomBytes(24).toString("hex");
const tokenFile = join(dir, "token");
writeFileSync(tokenFile, token, { mode: 0o600 });
for (const sub of ["home", "state", "projects"]) mkdirSync(join(dir, sub));
writeFileSync(join(dir, "openclaw.json"), JSON.stringify({ gateway: { mode: "local", bind: "loopback", port, auth: { mode: "token", token },
  // 2026.10.5 ships native UI from user-installed plugins off (Settings → Labs → Custom plugin UI); newer builds default it on.
  controlUi: { experimental: { customPlugins: true } } } }), { mode: 0o600 });
const env = { PATH: process.env.PATH ?? "", HOME: join(dir, "home"), OPENCLAW_HOME: join(dir, "home"), OPENCLAW_STATE_DIR: join(dir, "state"), OPENCLAW_CONFIG_PATH: join(dir, "openclaw.json") };
const redact = text => String(text ?? "").split(token).join("<token>");
const log = message => console.error(`[smoke] ${redact(message)}`);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, env: { ...env, ...options.env }, encoding: "utf8", timeout: options.timeout ?? 180_000, maxBuffer: 16 << 20 });
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${[command, ...args].map(redact).join(" ")} exited ${result.status}: ${redact((result.stderr || result.stdout).slice(-1500))}`);
  }
  return result;
}
const openclaw = (args, options) => run(process.execPath, [entry, ...args], options);
// A fresh state directory makes the Gateway restart itself once after its first-boot migrations: retry transport
// errors (never request errors) for a bounded time.
async function call(method, params) {
  const until = Date.now() + 90_000;
  for (;;) {
    const result = openclaw(["gateway", "call", method, "--json", "--expect-url", `ws://127.0.0.1:${port}`, "--params", JSON.stringify(params)], { allowFailure: true });
    if (result.status === 0) return JSON.parse(result.stdout);
    const transport = /gateway_transport_error/.test(result.stdout);
    if (!transport || Date.now() > until) throw new Error(`${method} failed: ${redact(result.stdout.slice(-1000))}`);
    await new Promise(r => setTimeout(r, 2000));
  }
}

let gateway;
let exitCode = 1;
try {
  const version = openclaw(["--version"]).stdout.trim();
  log(`OpenClaw under test: ${version}`);
  const archive = join(dir, "project-sidebar.tgz");
  const packed = JSON.parse(run(process.execPath, [join(root, "node_modules", "openclaw", "openclaw.mjs"), "plugins", "pack", "--json", "--out", archive], { env: process.env }).stdout);
  log(`packed ${packed.pluginId} ${packed.sha256} (${packed.bytes} bytes)`);
  // --force: a local archive is outside ClawHub review (this is our own build); --accept-capabilities: required consent.
  openclaw(["plugins", "install", archive, "--force", "--accept-capabilities"]);

  gateway = spawn(process.execPath, [entry, "gateway", "run", "--port", String(port), "--bind", "loopback"], { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let gatewayLog = "";
  const keep = chunk => { gatewayLog = (gatewayLog + chunk).slice(-20_000); };
  gateway.stdout.on("data", keep); gateway.stderr.on("data", keep);
  process.on("exit", () => { if (process.env.SMOKE_KEEP === "1") try { writeFileSync(join(dir, "gateway.log"), redact(gatewayLog)); } catch { /* removed */ } });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (gateway.exitCode !== null) throw new Error(`Gateway exited ${gateway.exitCode}: ${redact(gatewayLog.slice(-1500))}`);
    try { if ((await fetch(base)).ok) break; } catch { /* not listening yet */ }
    if (Date.now() > deadline) throw new Error(`Gateway did not answer on ${base}: ${redact(gatewayLog.slice(-1500))}`);
    await new Promise(r => setTimeout(r, 1000));
  }
  log(`Gateway listening on ${base}`);

  // Fictional fixtures: two registered git checkouts, four project sessions and one loose session.
  for (const [id, name] of [["alpha-site", "Alpha Site"], ["beta-api", "Beta API"]]) {
    const path = join(dir, "projects", id);
    mkdirSync(path);
    run("git", ["-C", path, "init", "-q", "-b", "main"]);
    run("git", ["-C", path, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-q", "--allow-empty", "-m", "init"]);
    await call("projects.register", { path, name });
  }
  const sessions = [["Alpha task 1", "alpha-site"], ["Alpha task 2", "alpha-site"], ["Alpha task 3", "alpha-site"], ["Beta task", "beta-api"], ["Loose note"]];
  // No idempotencyKey: 2026.10.5 rejects it from a token-only CLI connection. A transport retry could at worst add a
  // duplicate fictional session; the smoke never asserts counts.
  for (const [displayName, projectId] of sessions) {
    await call("sessions.create", { agentId: "main", displayName, ...(projectId ? { projectId } : {}) });
  }
  const listed = await call("projects.list", {});
  log(`projects.list: ${listed.projects?.length ?? 0} projects`);
  log(`seeded 2 projects and ${sessions.length} sessions`);

  const smoke = run(process.execPath, [join(root, "scripts", "smoke-rail.mjs")], {
    env: { ...process.env, SMOKE_URL: base, SMOKE_TOKEN_FILE: tokenFile }, allowFailure: true, timeout: 300_000,
  });
  const report = redact(smoke.stdout);
  writeFileSync(join(dir, "report.json"), report);
  process.stdout.write(report);
  if (smoke.stderr) log(smoke.stderr.slice(-1500));
  exitCode = smoke.status ?? 1;
} catch (error) {
  log(error?.stack ?? error);
  exitCode = 1;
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
  if (process.env.SMOKE_KEEP === "1") log(`kept ${dir}`);
  else rmSync(dir, { recursive: true, force: true });
}
process.exit(exitCode);
