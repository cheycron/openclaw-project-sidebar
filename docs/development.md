# Development

How to build, test and try the plugin on a disposable or separate Gateway. The fixtures model [the workflow described in the README](../README.md#why-i-built-it), not the author's real projects or agent roster. See [architecture.md](architecture.md) for the implementation.

## Setup

For the full setup, use **Node.js 24.16 or later on the 24.x line** and npm, as in CI. The pinned OpenClaw CLI requires `>=24.16.0 <25 || >=26.1.0`. The unit tests use Node's built-in TypeScript stripping, enabled by default from 22.18.

```bash
git clone https://github.com/cheycron/openclaw-project-sidebar.git project-sidebar
cd project-sidebar
npm ci --include=dev
```

The pinned `openclaw` dev dependency provides both the SDK and CLI. The `npm run` scripts use its local binary, which may differ from a globally installed `openclaw`.

## Scripts

All of these are in `package.json`:

| Script | Command | What it does |
| --- | --- | --- |
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.test.json` | Type-checks `src/`, then `src/` and `test/` together (`tsconfig.test.json`, no emit). |
| `npm test` | `node --test test/*.test.ts` | Runs every test file with the Node test runner. |
| `npm run build` | removes `dist/`, then `tsc -p tsconfig.json && openclaw plugins build` | Compiles the gateway entry and builds the native Control UI bundle and its stylesheet. It also rewrites `openclaw.plugin.json` (the hashed `controlUi.entry` / `styles` paths); commit that file together with the code change that caused it. |
| `npm run validate` | `openclaw plugins validate --json` | Checks the manifest and the built assets. Run it after `build`. |
| `npm run pack` | `openclaw plugins pack --json` | Bundles the built plugin into an exact `.tgz` artifact. Pass `-- --out file.tgz` to choose the path (it must not exist). |
| `npm run screenshots` | `node scripts/screenshots.mjs` | Regenerates `docs/images/*.png` from a local build or the archive in `SCREENSHOT_ARCHIVE`. |

The usual pre-commit gate is `npm run typecheck && npm test && npm run build && npm run validate`.

There is also `node scripts/benchmark.mjs`, a synthetic benchmark of grouping, metadata updates and selection (Node + linkedom, medians). It does not measure a real browser; run before and after under comparable conditions.

## Tests

`test/*.test.ts`, one file per area:

| Area | Files |
| --- | --- |
| Grouping and model | `grouping-projects`, `grouping-delegation-tree`, `grouping-origin`, `grouping-path-inference`, `grouping-visibility`, `path-labels` |
| View (DOM) | `ui-project-cards`, `ui-session-row`, `ui-agent-rail`, `ui-selection-render`, `ui-toolbar-footer`, `ui-project-modal` |
| Host integration | `ui-host-sync`, `ui-authority` (observer + RPC, permissions, mutations), `ui-catalog`, `catalog-retry` (project registry and retry policy), `view-failure` (host recovery) |
| Native-first and rail | `native-toggle`, `native-reentry`, `native-rail` (preference, Projects item, pin, bridge page, the open/closed matrix, idle cleanliness) |
| Isolation | `css-isolation` (every selector is gated on the presented view) |
| Other | `project-aliases` (schema and RPC), `i18n-plurals` |

The unit tests use [linkedom](https://github.com/WebReflection/linkedom) and simulated hosts. They do not run a real Gateway or browser; use the [browser smoke](#browser-smoke-disposable-gateway) for that.

### `test/helpers/`

| Helper | Purpose |
| --- | --- |
| `bundle.ts` | Bundles a `src/` module with esbuild for a browser-like environment (SDK entry stubbed, CSS ignored) and imports it. Tests exercise the bundled code, not the sources directly. |
| `dom.ts` | Installs a fresh linkedom document and an in-memory `localStorage` as globals. Exports `dom()`, `makeView()` (a mounted `ProjectSidebarView`), `row()` and `agents` fixtures, `tick()` and `afterRetries()`. |
| `fake-host.ts` | A simulated `ControlUiHost` for `ui-host-sync` and `ui-catalog`: observers, request log, overridable responses. |
| `native-host.ts` | A richer host for the native-first tests: navigation items, pages, pins, selections, a fake history, and `env()`, which tracks every interval, timeout and `window`/`document` listener so tests can assert that nothing is left alive. |
| `loose.ts` | Typed wrappers that accept partial session fixtures in grouping and inference calls. |

Fixtures use fictional names only. Keep it that way: no real project names or paths in tests, docs or screenshots.

## Screenshots

`scripts/screenshots.mjs` installs the plugin in a disposable, loopback-only Gateway and captures the **real OpenClaw Control UI** at 2× using Chromium. It seeds fictional projects, agents and sessions, including a delegated task and a scripted conversation. It uses its own state and token; it does not use an existing Gateway or any real workspace data.

The overview is meant to show how someone returns to a project: direct conversations at the project root, each with its agent, and a delegated session expanded under its parent. The script checks that hierarchy before it writes the capture.

```bash
npm run build
npm run screenshots

# Or capture an existing archive without rebuilding:
SCREENSHOT_ARCHIVE=./project-sidebar.tgz npm run screenshots
```

The script uses the OpenClaw devDependency by default; override it with `OPENCLAW_ENTRY` if needed. It uses Playwright's Chromium or a system Chromium; set `CHROME_PATH` to pick one explicitly. By default, screenshots are written to `docs/images/`; set `SCREENSHOT_OUT_DIR` to review generated files elsewhere before replacing them.

Review each image before committing. Do not use captures from a Gateway with real accounts, projects or conversations.

## Browser smoke (disposable Gateway)

`scripts/smoke-gateway.mjs` packs the built plugin, installs it into a throwaway state directory under `/tmp`, starts a loopback-only Gateway with a random token, seeds two fictional git projects and five sessions, runs `scripts/smoke-rail.mjs` in headless Chromium (desktop 1280×860 and a phone viewport) and stops everything it started. It never reads `~/.openclaw` or touches a running Gateway.

```bash
npm run build
node scripts/smoke-gateway.mjs > smoke.json                 # devDependency OpenClaw, SMOKE_EXPECT=auto

# Canary or floor: install that OpenClaw into a scratch directory and point the smoke at it.
mkdir -p /tmp/oc-canary && cd /tmp/oc-canary && echo '{"private":true}' > package.json
npm install openclaw@2026.12.1-beta.1 --omit=dev && cd -
OPENCLAW_ENTRY=/tmp/oc-canary/node_modules/openclaw/openclaw.mjs SMOKE_EXPECT=keep-open node scripts/smoke-gateway.mjs
```

| Variable | Meaning |
| --- | --- |
| `OPENCLAW_ENTRY` | `openclaw.mjs` of the OpenClaw under test (default: the devDependency). |
| `SMOKE_EXPECT` | `collapse` (2026.11.x), `keep-open` (2026.12.1-beta.1), `bridge-page` (2026.10.5, no rail) or `auto`. |
| `SMOKE_PORT` | loopback port, default `19500`. |
| `SMOKE_TMPDIR` / `SMOKE_KEEP=1` | parent of the throwaway directory / keep it (logs, report) after the run. |
| `CHROME_PATH` | Chromium binary; otherwise a Playwright-managed browser or `google-chrome`. |

The JSON report on stdout lists every check, the observed `mode` and any `[project-sidebar]` console notes; the exit code is non-zero on any failure. `scripts/smoke-rail.mjs` alone runs the browser part against a Gateway you already started (`SMOKE_URL`, `SMOKE_TOKEN_FILE`). Logs are redacted; the token is only written to the throwaway directory.

## Trying it on a local gateway

Prefer the disposable smoke test above. For manual checks, use a separate Gateway you can reload, not the one running your day-to-day sessions. A linked install uses this checkout's build in that Gateway.

```bash
npm run build
npm run validate
openclaw plugins install --link .      # link this folder instead of copying it
openclaw plugins enable project-sidebar
openclaw plugins reload project-sidebar
```

`install` may ask you to accept the plugin's declared capabilities (`--accept-capabilities`). To test an exact artifact instead, run `npm run pack -- --out project-sidebar.tgz` and `openclaw plugins install ./project-sidebar.tgz`.

After each rebuild, open the Control UI and use **Plugins → Customize UI → Reload plugin UI** (or reload the page) so the browser picks up the new UI bundle. The gateway entry (`src/index.ts`) is only reloaded by `openclaw plugins reload project-sidebar`.

A quick manual check:

1. With a fresh browser profile the native session list is shown, with a **Projects** item pinned in the rail.
2. Click **Projects**: the project view replaces the list. Expand a conversation with a delegated session, if your fixtures include one. On 2026.11.10 desktop, clicking **Projects** again closes the sidebar; the other tested versions behave as described in the [compatibility notes](../README.md#requirements-and-compatibility).
3. Reopen **Projects** and click **Sessions** to return to the native list. Reload the page to check that the last selection is remembered.
4. With the native list shown, the page has no `.oc-project-sidebar` element. Plugin preferences may remain in `localStorage` under `oc_project_sidebar_*`; OpenClaw's own keys are unrelated.
