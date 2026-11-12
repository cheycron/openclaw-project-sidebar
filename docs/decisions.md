# Decisions

Short architecture decision records. Each one states the context, the decision and what it costs. The architecture itself is in [architecture.md](architecture.md).

## 1. Native first

**Context.** A plugin that replaces a core surface can surprise users, and a broken replacement leaves them without a session list.

**Decision.** OpenClaw's own list is the default. The project view is an explicit choice, remembered per browser profile (`oc_project_sidebar_projects_active`, default `false`). `registerReplacement` is always called, but `selectReplacement` only runs when that preference is `true`, so a choice made in the host (for example in Customize UI) is never overridden. A permanent **Projects** item in the sidebar rail switches between the two. While the project view is not on screen the plugin adds no DOM, styles, requests, timers or list listeners.

**Consequences.** The plugin is opt-in and safe to leave installed. The host does not report when the user picks *Built-in* in Customize UI, so the saved preference can lag behind until the next click on Projects.

## 2. A DOM bridge for the rail button

**Context.** The Projects button should act like a rail view and respect whether the sidebar is open or closed. The public SDK does not expose the collapsed state or a way to toggle it, and a navigation item can only open a page.

**Decision.** `toggle/rail-bridge.ts` reads the host's rail markup (`[data-navigation-view]`, `aria-pressed`) and drives the host's own Sessions button from one delegated capture-phase click listener. It never touches private state. If the markup is not found it warns once and degrades to a small bridge page that toggles the view and goes back.

**Consequences.** The button depends on markup that is not public API, so a host update can break the nice path; the fallback keeps the feature working with a visible page transition. Every use of host classes or inline styles is reversible and removed on dispose. Replace the bridge with SDK support as soon as the SDK offers it.

## 3. No `ifRowsRevision` (`rowMode: "sidebar"` omits project data)

**Context.** `sessions.list` supports `ifRowsRevision`, which lets the gateway answer "rows unchanged" and share facts, but only together with `rowMode: "sidebar"`. That mode leaves out `projectId`, `workspaceDir` and `sessionRoot`.

**Decision.** Not adopted. Grouping needs exactly those fields, so the plugin keeps the full row mode and compares a projection of the drawn fields on the client (`render-fingerprint.ts`) to avoid pointless renders.

**Consequences.** Each reconcile transfers full rows. Revisit if the sidebar row mode gains the grouping fields or another source of them appears.

## 4. Retry `projects.list` and keep `projectAliases` as a fallback

**Context.** On gateways 2026.10.5 and 2026.11.2, `projects.list` can fail intermittently for authenticated profiles with `Session projection changed while preparing the listing` or `Project access changed while preparing the listing` (both marked "Retry the request"). Without the registry, projects lose their display names.

**Decision.** Two small, temporary measures:

- `projects.list` retries only those two messages, at most twice (250 ms, then 750 ms), cancelled on unmount or authority change.
- An optional `projectAliases` setting maps project IDs to labels, served by a read-only RPC (`project-sidebar.projectAliases`, `operator.read` scope, authenticated profile required, no parameters). It supplies *names only*: it never creates, registers or merges a project, and a registry name always wins.

**Consequences.** Alias labels are readable by every `operator.read` client, so they are not a place for secrets. The failure and the fallback state are shown through a small info icon in the toolbar instead of a banner. Both measures should be removed once `projects.list` is stable upstream.

## 5. Archived sessions hidden by default

**Context.** The native list hides archived and snoozed sessions. Showing them by default would make the project view noisier than the list it replaces, and the gateway never clears an expired `snoozedUntil`.

**Decision.** Archived and snoozed ("dormant") sessions are hidden unless the user turns on the toolbar toggle, which also adds `archived: "all"` to the queries. The open conversation keeps its row. When shown, dormant rows are dimmed with an indicator, and their status, active-run and unread flags are ignored, so they never count as active, unread or needing attention. Expiry of a snooze is evaluated on every render against one clock reading.

**Consequences.** Behaviour matches the native list. Changing the toggle restarts the observer and the RPC while keeping the current rows on screen until the answer arrives.

## 6. No fixed catalog of agent roles

**Context.** Agents differ between installations. A built-in list of roles, names or avatars would be wrong for most users, and would embed one setup into a public plugin.

**Decision.** Agents come from `host.agents.rows` and from what each session carries. Role and specialty text is parsed from the agent's own description when present (`agent-descriptions.ts`); avatars and colours come from the host. Sessions of agents the host does not list still render, with a name derived from the agent ID. Nothing is hardcoded, including origins and default agents.

**Consequences.** The view adapts to any set of agents with no configuration; agents without a description simply show no role.
