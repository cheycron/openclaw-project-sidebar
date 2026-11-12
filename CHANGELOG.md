# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-11-12

First public release.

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
