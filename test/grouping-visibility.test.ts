import test from "node:test";
import assert from "node:assert/strict";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { groupSessionsIntoProjects } from "../src/model/grouping.ts";
import { isSessionOlder } from "../src/model/visibility.ts";

test("isSessionOlder and statusFilter=older correctly filters inactive or older sessions", () => {
  const now = Date.now();
  const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
  const fiveMinAgo = now - 5 * 60 * 1000;

  const sessions: ControlUiSession[] = [
    // 1. Sesión activa corriendo ahora mismo -> NO debe entrar en older
    {
      key: "s-active",
      agentId: "erin",
      label: "Active run right now",
      hasActiveRun: true,
      lastActivityAt: fiveMinAgo,
    } as unknown as ControlUiSession,
    // 2. Sesión reciente de hoy (5 min atrás, terminada ok) -> NO entra en older
    {
      key: "s-recent",
      agentId: "erin",
      label: "Recent session today",
      hasActiveRun: false,
      status: "done",
      lastActivityAt: fiveMinAgo,
    } as unknown as ControlUiSession,
    // 3. Sesión vieja de hace dos días (ej: pausada por falta de cuota) -> DEBE entrar en older
    {
      key: "s-two-days-old",
      agentId: "erin",
      label: "Sesion de Claude pausada hace 2 dias",
      hasActiveRun: false,
      status: "done",
      lastActivityAt: twoDaysAgo,
    } as unknown as ControlUiSession,
    // 4. Sesión fallida por error/quota hoy -> DEBE entrar en older para retomar
    {
      key: "s-quota-exceeded",
      agentId: "erin",
      label: "Claude quota exceeded",
      hasActiveRun: false,
      status: "failed",
      lastActivityAt: fiveMinAgo,
    } as unknown as ControlUiSession,
  ];

  // Test standalone isSessionOlder
  assert.equal(isSessionOlder(sessions[0], now), false);
  assert.equal(isSessionOlder(sessions[1], now), false);
  assert.equal(isSessionOlder(sessions[2], now), true);
  assert.equal(isSessionOlder(sessions[3], now), true);

  // Test filtering in groupSessionsIntoProjects
  const projectsAll = groupSessionsIntoProjects(sessions, undefined, undefined, "all");
  const totalAll = projectsAll.reduce((sum, p) => sum + p.sessions.length, 0);
  assert.equal(totalAll, 4);

  const projectsOlder = groupSessionsIntoProjects(sessions, undefined, undefined, "older");
  const totalOlder = projectsOlder.reduce((sum, p) => sum + p.sessions.length, 0);
  assert.equal(totalOlder, 2);

  const olderKeys = projectsOlder.flatMap(p => p.sessions.map(s => s.key));
  assert.ok(olderKeys.includes("s-two-days-old"));
  assert.ok(olderKeys.includes("s-quota-exceeded"));
  assert.ok(!olderKeys.includes("s-active"));
  assert.ok(!olderKeys.includes("s-recent"));
});

test("compact agent view hides automatic trees and counts, preserves real projects and explicit task access", () => {
  const sessions = [
    { key: "agent:bob:main", agentId: "bob" },
    { key: "cron", agentId: "bob", createdVia: "cron", hasActiveRun: true },
    { key: "cron-child", agentId: "bob", parentSessionKey: "cron", createdVia: "spawn" },
    { key: "system", agentId: "bob", createdVia: "internal" },
    { key: "project-cron", agentId: "bob", projectId: "code", createdVia: "cron" },
  ] as ControlUiSession[];
  const compact = groupSessionsIntoProjects(sessions, "", undefined, "all", undefined, undefined, true);
  const bob = compact.find(p => p.agentId === "bob")!;
  assert.equal(bob.totalSessions, 1);
  assert.equal(bob.activeSessions, 0);
  assert.deepEqual(bob.allSessions.map(s => s.key), ["agent:bob:main"]);
  assert.equal(compact.find(p => p.id === "project:code")!.totalSessions, 1);
  const tasks = groupSessionsIntoProjects(sessions, "", undefined, "internal", undefined, undefined, true);
  assert.ok(tasks.find(p => p.agentId === "bob")!.sessions.some(s => s.key === "cron"));
  assert.equal(groupSessionsIntoProjects(sessions).find(p => p.agentId === "bob")!.totalSessions, 4,
    "operational callers retain the full model by default");
  assert.equal(groupSessionsIntoProjects(sessions, "cron", undefined, "all", undefined, undefined, true)
    .some(p => p.agentId === "bob"), false, "search does not restore hidden automation");
});

test("archived and snoozed sessions are hidden by default, revealed by the filter, and never count as active, unread or attention", () => {
  const now = 1_700_000_000_000;
  const base = { agentId: "a", projectId: "p", workspaceDir: "/w/p" };
  const sessions = [
    { ...base, key: "live", label: "live", hasActiveRun: true, unread: true },
    { ...base, key: "old", label: "old", archived: true, hasActiveRun: true, unread: true, status: "failed" },
    { ...base, key: "later", label: "later", snoozedUntil: now + 60_000, hasActiveRun: true, unread: true, status: "failed" },
    { ...base, key: "woken", label: "woken", snoozedUntil: now - 60_000, unread: true },
  ] as unknown as ControlUiSession[];
  const group = (visibility = {}) => groupSessionsIntoProjects(sessions, "", undefined, "all", undefined, null, false, undefined, { now, ...visibility });
  const keys = (visibility = {}) => group(visibility).flatMap(project => project.allSessions.map(session => session.key)).sort();
  assert.deepEqual(keys(), ["live", "woken"], "an expired snooze is no longer dormant; the gateway never clears the field");
  assert.deepEqual(keys({ showArchived: true }), ["later", "live", "old", "woken"]);
  const project = group({ showArchived: true })[0]!;
  assert.equal(project.activeSessions, 1);
  assert.equal(project.unreadSessions, 2, "live + woken only");
  const byKey = new Map(project.allSessions.map(session => [session.key, session]));
  for (const key of ["old", "later"]) {
    const item = byKey.get(key)!;
    assert.equal(item.hasActiveRun, false); assert.equal(item.unread, false); assert.equal(item.status, undefined);
  }
  assert.equal(byKey.get("old")!.archived, true);
  assert.equal(byKey.get("later")!.snoozedUntil, now + 60_000);
});

test("the open conversation keeps its row even when archived or snoozed", () => {
  const now = 1_700_000_000_000;
  const sessions = [
    { key: "open", agentId: "a", label: "open", archived: true },
    { key: "other", agentId: "a", label: "other", snoozedUntil: now + 1000 },
  ] as unknown as ControlUiSession[];
  const result = groupSessionsIntoProjects(sessions, "", undefined, "all", undefined, null, false, undefined, { now, selectedIdentity: JSON.stringify(["a", "open"]) });
  const keys = result.flatMap(project => project.allSessions.map(session => session.key));
  assert.deepEqual(keys, ["open"]);
});
