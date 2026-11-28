# Decisions

These decisions explain which parts of [the original workflow](../README.md#why-i-built-it) the plugin supports and which parts it leaves to OpenClaw. The implementation is described in [architecture.md](architecture.md).

## 1. Native first

**Context.** The project view is useful when returning to work with several agents. The native list is still useful when finding a recent session across all projects. Neither should get in the way of the other.

**Decision.** OpenClaw's own list is the default. The project view is an explicit choice, remembered per browser profile (`oc_project_sidebar_projects_active`, default `false`). `registerReplacement` is always called, but `selectReplacement` only runs when that preference is `true`, so a choice made in the host (for example in Customize UI) is never overridden. A permanent **Projects** item in the sidebar rail switches between the two. While the project view is not on screen the plugin adds no DOM, styles, requests, timers or list listeners.

**Consequences.** Using Projects is optional; it is not a migration away from the native list. The host does not report when the user picks *Built-in* in Customize UI, so the saved preference can lag behind until the next click on Projects.

## 2. A DOM bridge for the rail button

**Context.** The Projects button should act like a rail view and respect whether the sidebar is open or closed. The public SDK does not expose the collapsed state or a way to toggle it, and a navigation item can only open a page.

**Decision.** `toggle/rail-bridge.ts` reads the host's rail markup (`[data-navigation-view]`, `aria-pressed`) and drives the host's own Sessions button from one delegated capture-phase click listener. It never touches private state. If the markup is not found it warns once and degrades to a small bridge page that toggles the view and goes back.

**Consequences.** The button depends on markup that is not public API, so a host update can break the nice path; the fallback keeps the feature working with a visible page transition. Every use of host classes or inline styles is reversible and removed on dispose. Replace the bridge with SDK support as soon as the SDK offers it.

## 3. Use compact rows for feed reconciliation, without `ifRowsRevision`

**Context.** Grouping needs `projectId`, `workspaceDir` and `sessionRoot`, which `rowMode: "sidebar"` omits. Plain `rowMode: "compact"` preserves them and works on both the minimum Gateway (2026.10.5) and 2026.11.10. The minimum rejects `ifRowsRevision` with `INVALID_REQUEST`.

**Decision.** Use plain compact rows only for the feed's direct membership RPC. Keep the SDK observer and mutation safeguards unchanged. Do not request conditional revisions, shared-fact encoding or deltas; the render fingerprint still avoids unnecessary renders.

**Evidence.** On disposable Gateways with 19 synthetic rows (registered projects, workspace and unassigned rows, nested sessions), compact and full produced identical grouping in 24 comparisons per version: all sessions or one agent, four filters and three search terms. JSON payloads, excluding transport framing and compression: 31,465 → 24,188 bytes on 2026.10.5 (−23.1%); 41,816 → 34,539 bytes on 2026.11.10 (−17.4%). The 2026.11.10 conditional probe returned 10,731 bytes initially and 1,011 bytes with no changed rows, but adopting it would require version gating and cache/decoding scoped to each query and connection.

## 4. Retry `projects.list` and keep `projectAliases` as a fallback

**Context.** On gateways 2026.10.5 and 2026.11.2, `projects.list` can fail intermittently for authenticated profiles with `Session projection changed while preparing the listing` or `Project access changed while preparing the listing` (both marked "Retry the request"). Without the registry, projects lose their display names.

**Decision.** Two small, temporary measures:

- `projects.list` retries at most twice (250 ms, then 750 ms or the capped `retryAfterMs`), cancelled on unmount or authority change. Since 2026.11.10 structured metadata decides (`UNAVAILABLE` + `retryable`); the two messages are still accepted for unflagged `UNAVAILABLE` or code-less errors. Every other code is terminal, even if flagged retryable.
- An optional `projectAliases` setting maps project IDs to labels, served by a read-only RPC (`project-sidebar.projectAliases`, `operator.read` scope, authenticated profile required, no parameters). It supplies *names only*: it never creates, registers or merges a project, and a registry name always wins.

**Consequences.** Alias labels are readable by every `operator.read` client, so they are not a place for secrets. The failure and the fallback state are shown through a small info icon in the toolbar instead of a banner. Both measures should be removed once `projects.list` is stable upstream.

## 5. Archived sessions hidden by default

**Context.** The native list hides archived and snoozed sessions. Showing them by default would make the project view noisier than the list it replaces, and the gateway never clears an expired `snoozedUntil`.

**Decision.** Archived and snoozed ("dormant") sessions are hidden unless the user turns on the toolbar toggle, which also adds `archived: "all"` to the queries. The open conversation keeps its row. When shown, dormant rows are dimmed with an indicator, and their status, active-run and unread flags are ignored, so they never count as active, unread or needing attention. Expiry of a snooze is evaluated on every render against one clock reading.

**Consequences.** Behaviour matches the native list. Changing the toggle restarts the observer and the RPC while keeping the current rows on screen until the answer arrives.

## 6. No fixed catalog of agent roles

**Context.** The plugin grew out of one person's setup, but the view does not need that person's agents, roles or avatars to be useful elsewhere. Software development is one use case, not an assumed role catalog.

**Decision.** Agents come from `host.agents.rows` and from what each session carries. Role and specialty text is parsed from the agent's own description when present (`agent-descriptions.ts`); avatars and colours come from the host. Sessions of agents the host does not list still render, with a name derived from the agent ID. The plugin ships no roster of named agents or declared roles.

**Consequences.** The view does not require its own agent configuration. Agents without a description simply show no role.

## 7. Keep navigation links out of delegation trees

**Context.** A project card should show the conversations the operator can return to, with delegated work under the conversation that started it. On 2026.11.10, `sessions.list` can report the same agent's main session as the navigation parent of a human-created conversation (`spawnDepth: 0`). A parent key alone made these conversations look like tasks.

**Decision.** Ignore that navigation link for ancestry and origin classification when the row has operator/human provenance and no other delegation markers. Real delegations still nest under their parent; the **Tasks** divider is reserved for internal roots that the view cannot show under a direct conversation.

**Consequences.** Direct conversations remain project roots and are not eligible for subagent cleanup. If the identifying metadata is absent, the exception does not apply. The regression test and screenshot harness cover the observed row shape and its visible result.
