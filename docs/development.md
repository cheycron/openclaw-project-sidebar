# Development

How to build, test and try the plugin. For how it works inside see [architecture.md](architecture.md).

## Setup

You need **Node.js >= 22.18** (the tests run TypeScript files directly with Node's built-in type stripping, which is on by default from 22.18) and npm.

```bash
git clone https://github.com/cheycron/openclaw-project-sidebar.git project-sidebar
cd project-sidebar
npm ci
```

`npm ci` installs the pinned `openclaw` SDK/CLI as a dev dependency. Its `openclaw` binary is on the `PATH` inside `npm run` scripts, so the scripts use the CLI version the package was built against, which may differ from a globally installed `openclaw`.

## Scripts

All of these are in `package.json`:

| Script | Command | What it does |
| --- | --- | --- |
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit && tsc -p tsconfig.test.json` | Type-checks `src/`, then `src/` and `test/` together (`tsconfig.test.json`, no emit). |
| `npm test` | `node --test test/*.test.ts` | Runs every test file with the Node test runner. |
| `npm run build` | removes `dist/`, then `tsc -p tsconfig.json && openclaw plugins build` | Compiles the gateway entry and builds the native Control UI bundle and its stylesheet. It also rewrites `openclaw.plugin.json` (the hashed `controlUi.entry` / `styles` paths); commit that file together with the code change that caused it. |
| `npm run validate` | `openclaw plugins validate --json` | Checks the manifest and the built assets. Run it after `build`. |
| `npm run pack` | `openclaw plugins pack --json` | Bundles the built plugin into an exact `.tgz` artifact. Pass `-- --out file.tgz` to choose the path (it must not exist). |
| `npm run screenshots` | `node scripts/screenshots.mjs` | Regenerates `docs/images/*.png` (see below). Needs a prior `npm run build`. |

The usual pre-commit gate is `npm run typecheck && npm test && npm run build && npm run validate`.

There is also `node scripts/benchmark.mjs`, a synthetic benchmark of grouping, metadata updates and selection (Node + linkedom, medians). It does not measure a real browser; run before and after under comparable conditions.

## Tests

`test/*.test.ts`, one file per area:

| Area | Files |
| --- | --- |
| Grouping and model | `grouping-projects`, `grouping-delegation-tree`, `grouping-origin`, `grouping-path-inference`, `grouping-visibility`, `path-labels` |
| View (DOM) | `ui-project-cards`, `ui-session-row`, `ui-agent-rail`, `ui-selection-render`, `ui-toolbar-footer`, `ui-project-modal` |
| Host integration | `ui-host-sync` (observer + RPC, pagination, mutations), `ui-catalog` (`projects.list`, retries, aliases, authority changes) |
| Native-first and rail | `native-toggle`, `native-reentry`, `native-rail` (preference, Projects item, pin, bridge page, the open/closed matrix, idle cleanliness) |
| Isolation | `css-isolation` (every selector is gated on the presented view) |
| Other | `project-aliases` (schema and RPC), `i18n-plurals` |

There is no real gateway and no real browser. The view runs in [linkedom](https://github.com/WebReflection/linkedom) against simulated hosts.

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

`scripts/screenshots.mjs` bundles the **real** plugin and its **built** stylesheet, mounts them in a simulated Control UI page (dark theme stand-in, rail with the Projects item) and captures `docs/images/*.png` at 2x with headless Chromium. The data is fictional (`scripts/screenshots/demo-data.mjs`).

```bash
npm run build
npm run screenshots
```

Requirements:

- `playwright-core` (a dev dependency) and a Chromium. The script uses `CHROME_PATH` if set, otherwise the newest Playwright-managed `chromium-*` in `~/.cache/ms-playwright`, otherwise `/usr/local/bin/google-chrome`, `/usr/bin/google-chrome` or `/usr/bin/chromium`.
- A colour emoji font. The view uses a few emoji (unread 💬, archived 🗄), and headless Chromium on a server often has none, which renders empty boxes. Set `EMOJI_FONT` to the path of a colour emoji font file (for example Twemoji Mozilla's `TwemojiMozilla.ttf`) and it is embedded in the demo page:

  ```bash
  EMOJI_FONT=/path/to/TwemojiMozilla.ttf npm run screenshots
  ```

  Without it the script warns (`No colour-emoji font found`) and falls back to the Twemoji font of a Playwright-managed Firefox if it finds one.

Always look at the generated images before committing them.

## Trying it on a local gateway

Use a gateway you can restart or reload and that you do not mind experimenting on.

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
2. Click **Projects**: the project view replaces the list. Click it again: the sidebar closes. Click **Sessions**: the native list is back.
3. Reload the page: the last choice is remembered.
4. In the browser console, with the native list shown, `localStorage` holds only the plugin's `oc_project_sidebar_*` keys and the page has no `.oc-project-sidebar` element.
