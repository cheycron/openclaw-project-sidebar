# Project Sidebar for OpenClaw

A project-first session sidebar for the OpenClaw Control UI: your sessions grouped by project, with the agent, activity and subagents visible at a glance.

![Project Sidebar: sessions grouped by project in the OpenClaw Control UI](docs/images/overview.png)

*Captured in the real OpenClaw Control UI (2026.11.10), with fictional projects, agents and sessions.*

## Why

OpenClaw's native session list is organised by session. Once several agents work on several codebases, the question you actually ask is "what is going on in project X?". This plugin replaces the `session-list` surface with a view organised by **project → sessions**, so a project's conversations, running agents and delegated subagents sit together. Chat, composer and transcript stay native.

## Features

- **Projects first.** Sessions are grouped by registered project, repository, worktree or workspace. Identity comes from the explicit `projectId`, then the project registry, then paths, so two projects with the same name never merge.
- **Live activity.** Running sessions, unread markers and per-project counters update from the host's own session feed.
- **Delegation trees.** Subagents nest under the session that spawned them and can be collapsed.
- **Search and filters.** Search titles, agents and last-message text; filter by active, older, unread or internal tasks; filter by agent from the agent rail.
- **Archived and snoozed sessions** are hidden by default, as in the native list, and can be shown dimmed with one toggle. They never count as active or unread.
- **Actions.** Create a session in a project with a chosen agent, rename, pin, colour, copy IDs and delete the session and its transcript (with confirmation and `operator.admin`). *Clean up* removes finished subagent sessions, re-checking each one before deleting.
- **Project registry.** Register and unregister projects from the footer or a project's menu.
- **English and Spanish** UI (follows the host locale).
- **Isolated.** While the project view is not on screen the plugin adds no DOM, styles, requests, timers or listeners to the native list.

| Search in Projects | Session actions |
| --- | --- |
| ![Search filtering the project sidebar](docs/images/search.png) | ![Session actions in the project sidebar](docs/images/session-menu.png) |

## The Projects button

OpenClaw starts with its **native list**. The plugin never replaces it on its own; it adds a pinned **Projects** item to the sidebar rail (once per browser profile; if you unpin it, it stays unpinned). The button toggles between the native list and the project view, and respects whether the sidebar is open or closed:

| Sidebar | Showing | Click **Projects** | Click **Sessions** |
| --- | --- | --- | --- |
| closed | any | opens on the project view | opens on the native list |
| open | native list | switches to the project view | closes (host behaviour, untouched) |
| open | project view | closes | switches to the native list, stays open |

The choice is remembered in the browser. On mobile (drawer layout) Projects switches to the project view and closes the drawer when it is already showing.

OpenClaw 2026.12.1-beta.1 changes the host's behaviour: a repeated Sessions click keeps an open sidebar open. The plugin detects this after the first click (the Sessions button stays `aria-pressed`), notes it once in the browser console and from then on keeps the project view open instead of closing it. It never sends keyboard shortcuts or calls private host toggles.

If the host's rail markup cannot be found, the button falls back to a small bridge page that toggles the view and goes back (see [limitations](#honest-limitations)). You can also pick the view under **Plugins → Customize UI**.

## Requirements and compatibility

- OpenClaw **>= 2026.10.5** (the first release whose SDK exposes `excludeDock` and `displayName` for `sessions.create`).
- **Built against 2026.11.10** and smoke-tested in a real, disposable Control UI (desktop and mobile layouts) on:
  - **2026.11.10** (stable): the matrix above.
  - **2026.12.1-beta.1**: the keep-open behaviour described above.
  - **2026.10.5** (the floor): this release has no Sessions rail, so Projects uses the bridge page. Native UI from user-installed plugins is off by default there: enable **Settings → Labs → Custom plugin UI** (`gateway.controlUi.experimental.customPlugins: true`).
- Node.js >= 22.18 to run the unit tests. Building, validating and the smoke tests run the `openclaw` CLI, which needs Node.js >= 24.16.

The Control UI plugin APIs are experimental: other versions need re-validation.

## Installation

Build it locally, then install from the folder or from a packed artifact. The commands below are the real `openclaw plugins` subcommands (`openclaw plugins --help`).

```bash
git clone https://github.com/cheycron/openclaw-project-sidebar.git
cd openclaw-project-sidebar
npm ci --include=dev
npm run build                      # type-checks, then runs `openclaw plugins build`
openclaw plugins validate --json   # optional sanity check

# Option A: install from this folder (use --link to keep using your working copy)
openclaw plugins install .
# Option B: pack an exact artifact, then install it
npm pack --ignore-scripts
openclaw plugins install ./openclaw-plugin-project-sidebar-0.1.0-rc.1.tgz

openclaw plugins enable project-sidebar     # if it is not enabled yet
openclaw plugins reload project-sidebar     # on a running gateway
```

`install` may ask you to accept the plugin's declared capabilities (`--accept-capabilities`). After updating the plugin, use **Plugins → Customize UI → Reload plugin UI** (or reload the page) to pick up the new UI bundle.

To return to the original list, choose **Plugins → Customize UI → Built-in**. To remove the plugin, run `openclaw plugins uninstall project-sidebar`.

## Configuration

There is one optional setting, `projectAliases`: display names for projects, keyed by project ID, used only when the gateway's `projects.list` fails and the plugin cannot read the registry's names.

```json
{
  "plugins": {
    "entries": {
      "project-sidebar": {
        "config": {
          "projectAliases": {
            "acme-web": "Acme: Website",
            "data-pipeline": "Data Pipeline"
          }
        }
      }
    }
  }
}
```

Rules: up to 256 entries; IDs are 1–128 ASCII letters, digits or `._-` (starting with a letter or digit); labels are 1–160 characters without control characters. A name from the registry always wins, and an alias never creates, registers or merges a project. The labels are readable by any authenticated `operator.read` client, so do not put secrets in them.

## Honest limitations

This is a personal plugin that works for me. It is not perfect and it comes with **no support guarantee**.

- **Experimental APIs.** The Control UI plugin API is experimental. A new OpenClaw release can break the plugin or change how it looks.
- **The rail button uses a DOM bridge.** The public SDK exposes neither the sidebar's open/closed state nor a way to toggle it, so the Projects button reads the host's rail markup (`[data-navigation-view]`, `aria-pressed`) and clicks the host's own Sessions button. That markup is not public and may change with any update. When it is not found the plugin warns once and degrades to the bridge page: clicking Projects navigates to a tiny page that toggles the view and goes back.
- **Customize UI → Built-in.** The host does not tell the plugin when you choose *Built-in* there, so the saved preference can say "project view" until you next use the Projects button.
- **One setup.** It has only been tried on one machine and one gateway, with a modest number of sessions. Real-gateway behaviour with other permission setups, avatars and heavy concurrency is unverified.
- **Mobile is barely tested.** The drawer layout is checked in a headless browser at phone size, but has had little real-device use.
- **Permission changes with the same flags.** The session list is cleared and re-read whenever the connection or its public permission flags (`canRead`, `canWrite`, `canGrant`, `canAdmin`) change. The SDK exposes no connection identity, so a switch to another login with exactly the same flags cannot be noticed; reload the page after switching accounts. Without `operator.read` the list stays empty and says so.
- **Transient errors.** The project catalogue retries transient Gateway errors twice (honouring `retryAfterMs` up to 5 s). Permanent errors are shown in the toolbar and not retried until you press refresh or the connection changes.
- **Large histories.** There is no virtualisation. *Load more* re-queries the whole loaded prefix in blocks of 1000.
- **Support.** Issues and ideas are welcome, but there is no promise of fixes or timelines.

## Documentation

- [Architecture](docs/architecture.md): modules, data flow, lifecycle, isolation from the native view and the rail bridge.
- [Decisions](docs/decisions.md): short records of the main design choices.
- [Development](docs/development.md): setup, scripts, tests, screenshots and trying it on a local gateway.
- [Changelog](CHANGELOG.md)

## Development

```bash
npm ci --include=dev
npm run typecheck                   # source and test typecheck
npm test                            # unit tests
npm run build
npm run screenshots                  # regenerate docs/images in a disposable Control UI
node scripts/smoke-gateway.mjs      # browser smoke against a throwaway loopback Gateway
```

To capture an existing package without building, set `SCREENSHOT_ARCHIVE` to its tarball. See [docs/development.md](docs/development.md#screenshots) for browser setup and output options.

## License

MIT, see [LICENSE](LICENSE).
