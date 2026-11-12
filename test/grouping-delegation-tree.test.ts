import test from "node:test";
import assert from "node:assert/strict";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { groupSessionsIntoProjects } from "../src/model/grouping.ts";

test("hierarchical delegation tree nests child sessions and propagates active status", () => {
  const sessions: ControlUiSession[] = [
    // Root direct chat in project Alpha
    {
      key: "alpha-root",
      projectId: "Alpha",
      agentId: "alice",
      label: "Main coordination chat",
      createdVia: "operator",
      status: "idle",
      hasActiveRun: false,
      lastActivityAt: 1000,
    } as unknown as ControlUiSession,
    // First-level subagent spawned under root
    {
      key: "subagent-1",
      parentSessionKey: "alpha-root",
      agentId: "erin",
      label: "Design architecture",
      spawnedBy: "alice",
      status: "idle",
      hasActiveRun: false,
      lastActivityAt: 1100,
    } as unknown as ControlUiSession,
    // Deeply nested subagent spawned under subagent-1 (currently RUNNING)
    {
      key: "subagent-2",
      parentSessionKey: "subagent-1",
      agentId: "gendry",
      label: "Run migrations",
      spawnedBy: "erin",
      status: "running",
      hasActiveRun: true,
      lastActivityAt: 1200,
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(sessions);
  assert.equal(projects.length, 1);
  const alpha = projects[0];
  assert.equal(alpha.name, "Alpha");

  // Only the root session should be in alpha.sessions
  assert.equal(alpha.sessions.length, 1);
  const root = alpha.sessions[0];
  assert.equal(root.key, "alpha-root");
  assert.equal(root.depth, 0);
  assert.equal(root.hasActiveChildRun, true); // Propagated from subagent-2!
  assert.equal(root.activeChildrenCount, 1);
  assert.equal(root.children.length, 1);

  // Level 1 child
  const child1 = root.children[0];
  assert.equal(child1.key, "subagent-1");
  assert.equal(child1.depth, 1);
  assert.equal(child1.hasActiveChildRun, true);
  assert.equal(child1.children.length, 1);

  // Level 2 child
  const child2 = child1.children[0];
  assert.equal(child2.key, "subagent-2");
  assert.equal(child2.depth, 2);
  assert.equal(child2.hasActiveRun, true);
  assert.equal(child2.children.length, 0);

  // Active filter preserves the ancestor chain down to the running subagent
  const activeOnly = groupSessionsIntoProjects(sessions, undefined, undefined, "active");
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].sessions.length, 1);
  assert.equal(activeOnly[0].sessions[0].key, "alpha-root");
  assert.equal(activeOnly[0].sessions[0].children.length, 1);
  assert.equal(activeOnly[0].sessions[0].children[0].key, "subagent-1");
  assert.equal(activeOnly[0].sessions[0].children[0].children.length, 1);
  assert.equal(activeOnly[0].sessions[0].children[0].children[0].key, "subagent-2");
});

test("cross-project delegation nests under root session project", () => {
  const sessions: ControlUiSession[] = [
    // Root in Project A
    {
      key: "root-project-a",
      projectId: "ProjectA",
      agentId: "alice",
      label: "Project A work",
      createdVia: "operator",
      lastActivityAt: 1000,
    } as unknown as ControlUiSession,
    // Delegated task in another repo/workspace, but parentSessionKey points to root-project-a
    {
      key: "delegated-worker",
      parentSessionKey: "root-project-a",
      agentId: "carol",
      label: "Worker task",
      spawnedBy: "alice",
      workspaceDir: "/home/user/.openclaw/workspaces/carol",
      lastActivityAt: 1200,
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(sessions);
  // Both must be grouped under ProjectA, not creating a separate "Carol" agent workspace!
  assert.equal(projects.length, 1);
  assert.equal(projects[0].name, "ProjectA");
  assert.equal(projects[0].sessions.length, 1);
  assert.equal(projects[0].sessions[0].children.length, 1);
  assert.equal(projects[0].sessions[0].children[0].key, "delegated-worker");
});

test("same raw keys retain agent-scoped project and parent identities", () => {
  const sessions = [
    { key: "global", agentId: "a", projectId: "pa" },
    { key: "global", agentId: "b", projectId: "pb" },
    { key: "child", agentId: "a", parentSessionKey: "global", createdVia: "spawn" },
    { key: "child", agentId: "b", parentSessionKey: "global", createdVia: "spawn" },
  ] as ControlUiSession[];
  const projects = groupSessionsIntoProjects(sessions);
  assert.equal(projects.length, 2);
  for (const agentId of ["a", "b"]) {
    const project = projects.find(p => p.id === `project:p${agentId}`)!;
    assert.deepEqual(project.allSessions.map(s => s.agentId), [agentId, agentId]);
    assert.equal(project.sessions.length, 1);
    assert.equal(project.sessions[0].children[0].agentId, agentId);
  }
});

test("cyclic parent metadata retains all rows as finite roots", () => {
  const projects = groupSessionsIntoProjects([
    { key: "a", agentId: "worker", projectId: "p", parentSessionKey: "b" },
    { key: "b", agentId: "worker", projectId: "p", parentSessionKey: "a" },
    { key: "self", agentId: "worker", projectId: "p", parentSessionKey: "self" },
  ] as ControlUiSession[]);
  assert.equal(projects[0].allSessions.length, 3);
  assert.equal(projects[0].sessions.length, 3);
  assert.ok(projects[0].sessions.every(row => row.children.length === 0));
});

test("deep acyclic delegation preserves a single root and active propagation", () => {
  const sessions = Array.from({ length: 1000 }, (_, i) => ({ key: `chain-${i}`, agentId: "worker", projectId: "deep",
    ...(i ? { parentSessionKey: `chain-${i - 1}`, createdVia: "spawn" } : {}), hasActiveRun: i === 999,
  })) as ControlUiSession[];
  const project = groupSessionsIntoProjects(sessions)[0];
  assert.equal(project.sessions.length, 1);
  assert.equal(project.allSessions.length, 1000);
  assert.equal(project.sessions[0].activeChildrenCount, 1);
  assert.equal(project.allSessions.at(-1)!.depth, 999);
});
