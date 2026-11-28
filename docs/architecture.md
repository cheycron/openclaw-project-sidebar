# Architecture

Project Sidebar adds a view for returning to work in progress with several agents, whether or not the work belongs to a codebase. When selected, it replaces only OpenClaw's `session-list` surface. A project card shows conversations with their agent names; delegated sessions expand under the conversation that spawned them. The separate **Agents** group holds agent workspaces, so a conversation does not need a registered project to stay reachable.

See [the workflow behind the plugin](../README.md#why-i-built-it) for its motivation and [decisions.md](decisions.md) for the trade-offs behind it.

## Two entry points

| Entry | File | Runs in | Purpose |
| --- | --- | --- | --- |
| Gateway entry | `src/index.ts` | the gateway | Declares the config schema and one read-only RPC, `project-sidebar.projectAliases`, which returns the validated `projectAliases` map from the plugin config. It registers no tools. |
| Control UI entry | `src/control-ui.ts` | the browser | Everything else: registers the replacement, the rail button and the data feed. |

The RPC exists only as a fallback source of project display names (see [ADR 4](decisions.md#4-retry-projectslist-and-keep-projectaliases-as-a-fallback)). It requires the `operator.read` scope and an authenticated profile, accepts no parameters and returns nothing but the validated alias map.

The SDK is pinned to the version in `package.json` (`openclaw.build.openclawVersion`); the declared minimum is the `peerDependencies.openclaw` range. The Control UI plugin API is experimental, so other versions need re-validation.

## Modules of `src/`

```
src/
  index.ts, project-aliases.ts   gateway entry, alias schema + validation
  control-ui.ts                  browser entry: wiring, lifecycle
  constants.ts, lifecycle.ts, preferences.ts, i18n.ts
  model/      pure grouping logic, no DOM
  data/       session feed and project catalog (host requests)
  actions/    mutations and the operation queue
  ui/         the view: DOM construction, context menus
  toggle/     the Projects button and the rail bridge
  styles/     CSS, imported in a fixed cascade order
```

### `model/`: grouping, no DOM

Pure functions over `ControlUiSession[]`. `grouping.ts` is the pipeline:

1. `session-index.ts` indexes delegation ancestry (parents, roots) so hidden rows can still give their children project context. It ignores the Gateway's navigation-only link from an operator-created root to the same agent's main session (see [ADR 7](decisions.md#7-keep-navigation-links-out-of-delegation-trees)).
2. `visibility.ts` drops archived and snoozed ("dormant") rows unless the filter or the open conversation keeps them.
3. `project-inference.ts` resolves the project in this order: explicit `projectId`, registered project by path, worktree `repoRoot`, repository URL, `workspaceDir`, then the agent or **General**. `project-paths.ts` holds the path helpers; `identity.ts` builds the `(agentId, key)` identity used everywhere.
4. `session-item.ts` builds one display item per session; `origin.ts` classifies direct, channel, cron, system and subagent sessions.
5. `project-tree.ts` buckets items into projects and links delegation trees (parent cycles are broken so no row is lost).
6. `filtering.ts` applies text, status and agent filters while keeping branch context; `sorting.ts` orders sessions and projects.

`types.ts` defines `ProjectNode`, `AgentNode`, `SessionItem` and the filter state. Grouping keys are namespaced (`project:`, `path:`, `git:`), and a display name is never an identity.

### `data/`: talking to the host

- `session-feed.ts` merges the host observer with `sessions.list` (details below).
- `catalog.ts` loads `projects.list` and the alias fallback, scoped to the connection authority.
- `session-query.ts` builds the one query shape used by both: `includeGlobal`, `includeUnknown`, derived titles, last message, `excludeDock: true`, and `archived: false | "all"`.
- `known-agents.ts` turns `host.agents.rows` into a lookup map; `errors.ts` normalises error messages.

### `actions/`: mutations

- `operations.ts` runs at most one mutation per target key, keeps failures visible until the next action and always refreshes afterwards, even after a partial success.
- `sidebar-options.ts` connects the view's explicit actions to the host: open or create a session (`sessions.create` with `displayName`, never `label`), rename, pin, colour, delete, clean up finished subagents, or change project registration. A confirmed delete requires `operator.admin` and sends `deleteTranscript` and `expectedSessionId`. Cleanup also re-reads each candidate with `sessions.list`, checks eligibility and sends `expectedSessionUpdatedAt` to guard against changes after that read.

### `ui/`: the view

`ui/sidebar.ts` (`ProjectSidebarView`) owns the DOM. It groups the current snapshot, renders it and reconciles the result into the live tree. Its helpers live in `ui/sidebar/`:

| Module | Role |
| --- | --- |
| `toolbar.ts`, `search.ts`, `footer.ts` | filters, search box (`/` shortcut), stats line and footer actions |
| `agent-rail.ts`, `rail-agents.ts`, `agent-picker.ts` | collapsible agents group, agent filter, floating "new session with agent" picker |
| `project-cards.ts`, `content.ts` | per-project card cache and the keyed reconciler that keeps unchanged branches (and their avatars) in the DOM |
| `selection.ts`, `selection-highlight.ts`, `reveal.ts`, `expansion.ts` | local selection protection, `is-selected` patching, auto-expand to the open session, persisted expand/collapse |
| `render-fingerprint.ts` | the projection of session fields that affect drawing; token and transport changes do not re-render |
| `project-modal-host.ts`, `../project-modal.ts` | register/edit project dialog |

Row-level pieces: `session-row.ts`, `session-tree.ts`, `headers.ts`, `avatar.ts`, `divider.ts`, `catalog-diagnostic.ts`, `icons.ts`, `clipboard.ts`.

### `context-menus/`

`ui/context-menus/` has the project, session and agent menus (`project.ts`, `session.ts`, `agent.ts`). `shared.ts` keeps a single active menu with one lifecycle (outside click, Escape, dispose).

### `styles/`

Plain CSS, concatenated by `styles/index.css` in a fixed order. `base.css` states the isolation contract and defines the custom properties on the plugin's own elements. Colours come from host variables (`--panel`, `--text`, `--accent`...) with fallbacks.

### `toggle/`: Projects button and rail bridge

- `view-toggle.ts` registers the permanent **Projects** navigation item and its bridge page, pins the item once per browser profile, and implements `showProjects()` / `showNative()`.
- `rail-bridge.ts` is the DOM bridge that makes the item behave like one more rail view (see below).
- `bridge-page.ts` renders the minimal text of the fallback page.

### Cross-cutting modules

- `preferences.ts`: browser-profile preferences in `localStorage` (is the project view active, show archived, was the button pinned) plus one-time migration of old keys.
- `i18n.ts`: English and Spanish messages. Counted messages have `.one` / `.other` variants chosen with `Intl.PluralRules`.
- `lifecycle.ts`: the two flags shared by every module (`disposed`, `active`).

## Data flow

```
host.sessions.observe ─┐
                       ├─► session-feed ─┐
sessions.list (RPC) ───┘                 │
                                         ├─► publish() ─► ProjectSidebarView.updateSnapshot
projects.list ─┐                         │                    │
               ├─► catalog ──────────────┘                    ├─ groupSessionsIntoProjects (model/)
projectAliases ┘                                              └─ reconcileContent → live DOM
```

1. **Observe.** While the view is active, `host.sessions.observe(query, callback)` streams live rows. Its updates are merged field by field into the current rows.
2. **Reconcile membership.** `sessions.list` is the source of truth for *which* rows exist; the observer store can be truncated and so cannot remove rows. This direct RPC requests `rowMode: "compact"` without conditional revisions. The feed re-fetches after a short delay only when the *set* of observed identities changes, and also on focus, visibility, manual refresh and a 20 s interval. Responses carry a generation number, so late answers from an old scope are dropped. The feed is also fenced by the connection authority (connected + permission flags): losing connection or read discards rows, tombstones, observer and pending answers; a change that keeps read re-reads but keeps the rows on screen. Rows deleted by the user are tombstoned until the RPC confirms they are gone.
3. **Catalog.** `catalog.ts` loads `projects.list` (only when connected with `canRead`) and, as a fallback for names, the alias map. Both are scoped to an "authority" derived from the connection flags; a reconnect or capability change throws away cached data and in-flight answers. `projects.list` errors are retried at most twice (250 ms, 750 ms, or the gateway's capped `retryAfterMs`) only when they are `UNAVAILABLE` (or carry no code) and either flagged `retryable` or match the two legacy transient messages. Any other gateway code (`FORBIDDEN`, `INVALID_REQUEST`, ...) is terminal even if flagged retryable: it is shown with its code and only a manual refresh or an authority change asks again.
4. **Publish.** `publish()` in `control-ui.ts` hands the view the rows, the selected key, known agents, catalog and aliases, plus busy keys, the catalog diagnostic and feedback text.
5. **Group.** The view calls `groupSessionsIntoProjects` with search text, status filter, agent filter and visibility options. A fingerprint of the drawn fields lets identical snapshots skip rendering.
6. **Render.** The view builds the new content and `reconcileContent` swaps in only the branches whose visible content changed. Unchanged project cards stay in the DOM, so avatars do not flicker. Selection is patched separately through an index.

Loading more history raises `limit` by 1000 and replaces the subscription; there is no virtualisation.

## Lifecycle

```
activate(host)                 registers the replacement, the Projects item and its page.
                               No RPC, observer, timer or listener of the list.
  mount(container, ctx)        creates a ProjectSidebarView.
    presented = true  ─►  startWork()   observe, fetch, host.subscribe, focus/visibility
                                        listeners, 20 s interval
    presented = false ─►  stopWork()    everything above is released
    update(ctx)                          re-applies presented
    abort / dispose                      stopWork(), save scroll, dispose the view
    fatal render error                   in mount/update: thrown to the host (partial mount undone);
                                         elsewhere: stopWork(), then ctx.reportError (host disposes, offers Retry)
dispose (activation ends)      stopWork(), unregister everything, dispose the view
```

- **activate.** Registers `registerReplacement` for `session-list` always, and calls `selectReplacement` only if the saved preference says the project view is active. It also registers the permanent Projects navigation item, its bridge page and the rail bridge listener.
- **presented.** The host tells the plugin whether the mounted view is actually on screen. Background work exists only while it is mounted *and* presented. `presented: false` suspends: it closes menus, the picker and dialogs and detaches window listeners.
- **stopWork.** Disposes the observer, cancels the reconcile timer and retry waits, invalidates in-flight requests (generation / epoch counters), unsubscribes from the host and clears the interval and the focus/visibility listeners. `showNative()` also calls it before deselecting the replacement.
- **Fatal errors.** Only unexpected mount/update/render failures count; RPC failures stay feedback/diagnostics. The host already catches a throw from `mount`/`update`, so those are rethrown (calling `reportError` too would run its recovery twice); a throwing `mount` first undoes its partial work, because the host never calls `dispose` for it. A render failure outside host calls uses the optional `reportError`; without it (older hosts) the error is rethrown as before. Only the re-render `subscribe` uses the view's `ctx.host`; feed, catalog and operations keep the activation host because their lifetime spans remounts.
- **dispose.** Each `mount` creates its own view instance and `dispose` destroys it; only the scroll offset is kept for the next mount. When the activation ends the plugin stops work, marks the lifecycle disposed (late callbacks become no-ops), unregisters its registrations and disposes the view. The saved pin of the Projects item is deliberately kept.

## Isolation from the native view

The plugin is built so that the native session list is untouched unless the user chose the project view.

- **Native first.** On activation the default is the host's own list; the plugin only restores its replacement if the browser profile previously enabled the project view. OpenClaw's **Customize UI** can switch the active view without uninstalling the plugin.
- **Nothing runs while idle.** With the project view not mounted and presented there is no plugin DOM in the list, no stylesheet effect, no request, no observer, no timer and no list listener. The only things alive are the navigation item, its page and one delegated `click` listener for the rail bridge.
- **CSS cannot leak.** Every selector that could match a host element carries `:has(.oc-project-sidebar[data-presented="true"])`. Custom properties are defined on the plugin's own elements, never on `:root`. `test/css-isolation.test.ts` checks every selector of the stylesheet.
- **No host mutation.** The plugin never adds classes or inline styles to host elements, with one reversible exception in the rail bridge (below).
- **Read-only by default.** Reads use public host APIs; mutations are explicit user actions, one at a time per target, with visible failures. Deleting requires `canAdmin` and a confirmation, and rejected deletes are never turned into archives.

## The rail bridge

**Problem.** Switching between project work and the native list should feel like switching rail views. The SDK exposes neither the sidebar's open/closed state nor a way to toggle it, and a navigation item can only navigate to a page.

**Mechanism** (`toggle/rail-bridge.ts`). One capture-phase `click` listener on `document`:

- It reads the host's own rail markup. `[data-navigation-view="sessions"]` with `aria-pressed="true"` means "sidebar open on the Sessions view".
- A plain click on the plugin's pinned item (`[data-sidebar-entry="plugin:project-sidebar/project-view-reentry"]`) is handled by clicking the host's own Sessions button, which the host interprets as open / switch / close. The listener stops the original click, so the item never navigates.
- A plain click on the native Sessions button while the project view is chosen switches back to the native list and, if the sidebar was open, stops the click so the host does not close it.
- On mobile (`.shell--mobile-nav`) the rail does not toggle the drawer, so the bridge uses the host's nav-toggle buttons (never the `.topbar-back` back button).
- Hosts whose repeated Sessions click keeps an open section open (2026.12.1-beta.1) cannot be closed this way: when `aria-pressed` stays `true` after a close request the bridge stops asking and keeps the project view open. It never synthesizes shortcuts or calls private toggles.
- Clicks the bridge generates itself are flagged and not intercepted again. Clicks with a modifier key or a non-primary button are left alone.
- While the project view is chosen, the item looks active through host classes (`nav-item--active`, `aria-current`) and the Sessions button is muted with a reversible inline style. A `MutationObserver` exists only in this state and is disconnected otherwise. Everything is undone on dispose.

| Sidebar | Showing | Click Projects | Click Sessions |
| --- | --- | --- | --- |
| closed | any | opens on the project view | opens on the native list (host) |
| open | native list | switches to the project view | closes (host) |
| open | project view | closes (host, via Sessions) | switches to the native list, stays open |

**Degradation.** The bridge only trusts what it can find. If the Sessions rail button is missing, or on mobile the nav toggle is missing, it warns once on the console and declines the click. The click then follows the ordinary path: the host opens the plugin's **bridge page**, which toggles the view once and goes back (`history.back()`, or the app root when there is no history). The bridge page claims its history entry with a marker in `history.state`, so back/forward or a reload of that entry shows a message and a "Go back" button instead of toggling again. The bridge page is also what handles modified clicks and the host's Pages view. The context-menu action of the item toggles the view without any page.

**Known limits.** The rail markup is not public API and may change in any host release. The host does not report when the user picks *Built-in* in Customize UI, so the saved preference can say "project view" until the next click on Projects.
