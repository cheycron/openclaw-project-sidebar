# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0-rc.1] - 2026-11-28

First release candidate. The plugin is not yet published on ClawHub.

### Fixed

- A human-created session linked to its agent's main session for navigation now stays a direct conversation. It no longer appears under Tasks or qualifies for subagent cleanup; real delegations still nest under their parent.
- Session deletion and cleanup require the session identity the operator confirmed. A missing or replaced target is not deleted.

### Changed

- Built and tested against OpenClaw 2026.11.10 (was 2026.11.3); the supported floor stays at 2026.10.5.
- The session list follows the connection's public authority: losing the connection or `operator.read` clears rows, deleted-row markers and in-flight answers, and regaining it starts a fresh read. A localized notice explains a missing `operator.read`.
- Project catalogue retries honour the Gateway's `retryable` and `retryAfterMs` (capped at 5 s); permanent errors stop automatic retries until refresh or a connection change, and the toolbar shows a localized message instead of the raw error.
- Projects rail item: detects hosts that keep an open sidebar open on a repeated Sessions click (2026.12.1-beta.1), keeps focus on Projects, and on mobile uses the rendered navigation toggle and never the back button.
- The documentation explains the personal workflow behind the plugin, and the README shows real Control UI captures with fictional data.

### Added

- `scripts/smoke-gateway.mjs` and `scripts/smoke-rail.mjs`: browser smoke against a throwaway loopback Gateway with fictional data, for the stable, beta and floor releases.
- GitHub Actions workflow running typecheck, tests, build, manifest check, validate and lint.

## Earlier development

Private development baseline, not a published release.

### Added

- Project-first replacement for the OpenClaw Control UI `session-list` surface: sessions grouped by registered project, repository, worktree or workspace, with identity taken from the explicit `projectId`, then the project registry, then paths.
- Live activity from the host's own session feed: running sessions, unread markers and per-project counters, reconciled with `sessions.list` so membership stays correct.
- Delegation trees: subagents nest under the session that spawned them and can be collapsed.
- Search (`/` shortcut) over titles, agents and last-message text; filters for active, older, unread and internal tasks; agent filter from a collapsible agent rail.
- Archived and snoozed sessions hidden by default, with one toggle to show them dimmed; they never count as active or unread.
- Session actions: create a session in a project with a chosen agent, rename, pin, colour, copy IDs, delete (with confirmation and `operator.admin`), and *Clean up* for finished subagent sessions with per-session re-verification.
- Project registry actions: register and unregister projects from the footer or a project's menu.
- Native-first behaviour: OpenClaw's own list stays the default, and a pinned **Projects** item in the sidebar rail switches between the native list and the project view, respecting whether the sidebar is open or closed (DOM bridge with a bridge-page fallback).
- English and Spanish UI, following the host locale.
- Optional `projectAliases` setting and read-only `project-sidebar.projectAliases` RPC as a temporary fallback for project names when `projects.list` fails; bounded retries for transient `projects.list` errors.
- Documentation (`docs/architecture.md`, `docs/decisions.md`, `docs/development.md`), a screenshot harness with fictional demo data and a test suite of more than 145 tests.

### Fixed

- Counts agree in number in English and Spanish ("1 project", "1 session", "Clean 1 closed task") using `Intl.PluralRules` instead of "1 projects".
