import test from "node:test";
import assert from "node:assert/strict";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { groupSessionsIntoProjects } from "../src/model/grouping.ts";
import type { RegisteredProject } from "../src/model/types.ts";

test("groupSessionsIntoProjects grouping, sorting (direct on top), and filtering", () => {
  const mockSessions: ControlUiSession[] = [
    {
      key: "s-subagent",
      agentId: "gendry",
      label: "Subagente worker",
      spawnedBy: "erin",
      status: "running",
      hasActiveRun: true,
      repository: { url: "git@github.com:acme/acme.git", branch: "main" },
      lastActivityAt: 2000,
    } as unknown as ControlUiSession,
    {
      key: "s-direct",
      agentId: "gendry",
      label: "Chat directo con el usuario",
      createdVia: "operator",
      status: "done",
      repository: { url: "git@github.com:acme/acme.git", branch: "main" },
      lastActivityAt: 1000,
    } as unknown as ControlUiSession,
    {
      key: "s-cron",
      agentId: "gendry",
      label: "Cron job nightly",
      createdVia: "cron",
      status: "done",
      repository: { url: "git@github.com:acme/acme.git", branch: "main" },
      lastActivityAt: 500,
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(mockSessions);
  assert.equal(projects.length, 1);
  const gendry = projects[0].agents.get("gendry");
  assert.ok(gendry);

  // Direct session should be sorted FIRST, even if subagent has newer activity or is running!
  assert.equal(gendry.sessions[0].key, "s-direct");
  assert.equal(gendry.sessions[0].isDirect, true);

  // Internal sessions follow below
  assert.equal(gendry.sessions[1].key, "s-subagent");
  assert.equal(gendry.sessions[1].isDirect, false);
  assert.equal(gendry.sessions[2].key, "s-cron");
  assert.equal(gendry.sessions[2].isDirect, false);

  // Filter test: direct only
  const directOnly = groupSessionsIntoProjects(mockSessions, undefined, undefined, "direct");
  assert.equal(directOnly[0].agents.get("gendry")?.sessions.length, 1);
  assert.equal(directOnly[0].agents.get("gendry")?.sessions[0].key, "s-direct");

  // Filter test: internal only
  const internalOnly = groupSessionsIntoProjects(mockSessions, undefined, undefined, "internal");
  assert.equal(internalOnly[0].agents.get("gendry")?.sessions.length, 2);
});

test("groupSessionsIntoProjects separates user projects on top and agent workspaces below", () => {
  const sessions: ControlUiSession[] = [
    {
      key: "s-bob-workspace",
      agentId: "bob",
      label: "Bob chat",
      workspaceDir: "/home/user/.openclaw/workspaces/bob",
    } as unknown as ControlUiSession,
    {
      key: "s-project-sidebar",
      agentId: "alice",
      label: "Development session",
      worktree: { repoRoot: "/srv/projects/65-sample-plugin" },
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(sessions);
  assert.equal(projects.length, 2);

  // User configured project should be first
  assert.equal(projects[0].name, "sample-plugin");
  assert.equal(projects[0].isAgentWorkspace, false);

  // Agent workspace should be second
  assert.equal(projects[1].name, "Bob");
  assert.equal(projects[1].isAgentWorkspace, true);
});

test("groupSessionsIntoProjects populates flat project.sessions with agentName", () => {
  const sessions: ControlUiSession[] = [
    {
      key: "s-1",
      agentId: "alice",
      label: "Fix database",
      projectId: "Core",
    } as unknown as ControlUiSession,
    {
      key: "s-2",
      agentId: "bob",
      label: "Sprint tasks",
      projectId: "Core",
      spawnedBy: "alice",
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(sessions);
  assert.equal(projects.length, 1);
  const acme = projects[0];
  assert.equal(acme.sessions.length, 2);

  // Direct chat first
  assert.equal(acme.sessions[0].key, "s-1");
  assert.equal(acme.sessions[0].agentName, "Alice");
  assert.equal(acme.sessions[0].isDirect, true);

  // System/delegated below
  assert.equal(acme.sessions[1].key, "s-2");
  assert.equal(acme.sessions[1].agentName, "Bob");
  assert.equal(acme.sessions[1].isDirect, false);
});

test("unifies direct sessions and delegated subagents via registeredProjects filesystem matching", () => {
  const mockRegistered: RegisteredProject[] = [
    {
      id: "acme-acmecore",
      displayName: "Acme: CoreLib",
      repoRoot: "/srv/projects/27-AcmeCore/01-CoreLib",
    },
    {
      id: "acme-acmeos",
      displayName: "Acme: CoreApp",
      repoRoot: "/srv/projects/27-AcmeCore/02-CoreApp",
    },
  ];

  // Direct user chat in CoreLib (explicit projectId)
  const directCoreLib = {
    key: "s-direct-alice",
    agentId: "alice",
    label: "Refactor arquitectura",
    projectId: "acme-acmecore",
    createdVia: "operator",
    lastActivityAt: 2000,
  } as unknown as ControlUiSession;

  // Subagent spawned by Erin in CoreLib (NO projectId, but worktree repoRoot)
  const subagentJudyCoreLib = {
    key: "s-subagent-judy",
    agentId: "judy",
    label: "Migración SQL",
    spawnedBy: "erin",
    worktree: { repoRoot: "/srv/projects/27-AcmeCore/01-CoreLib" },
    lastActivityAt: 1000,
  } as unknown as ControlUiSession;

  // Cross-project delegation: Subagent spawned in CoreApp repo!
  const subagentCarolCoreApp = {
    key: "s-subagent-carol",
    agentId: "carol",
    label: "Kernel fix",
    spawnedBy: "erin",
    worktree: { repoRoot: "/srv/projects/27-AcmeCore/02-CoreApp" },
    lastActivityAt: 1500,
  } as unknown as ControlUiSession;

  const projects = groupSessionsIntoProjects(
    [directCoreLib, subagentJudyCoreLib, subagentCarolCoreApp],
    undefined,
    undefined,
    "all",
    mockRegistered
  );

  // Must have exactly 2 projects: CoreLib and CoreApp (no duplicate CoreLib vs acme-acmecore!)
  assert.equal(projects.length, 2);

  const acmeCoreProj = projects.find((p) => p.id === "project:acme-acmecore");
  const acmeOSProj = projects.find((p) => p.id === "project:acme-acmeos");

  assert.ok(acmeCoreProj);
  assert.equal(acmeCoreProj.name, "Acme: CoreLib");
  assert.equal(acmeCoreProj.sessions.length, 2);
  // Direct chat on top
  assert.equal(acmeCoreProj.sessions[0].key, "s-direct-alice");
  assert.equal(acmeCoreProj.sessions[0].isDirect, true);
  // Subagent task below
  assert.equal(acmeCoreProj.sessions[1].key, "s-subagent-judy");
  assert.equal(acmeCoreProj.sessions[1].isDirect, false);

  assert.ok(acmeOSProj);
  assert.equal(acmeOSProj.name, "Acme: CoreApp");
  assert.equal(acmeOSProj.sessions.length, 1);
  assert.equal(acmeOSProj.sessions[0].key, "s-subagent-carol");
});

test("groupSessionsIntoProjects matches sessions by lastMessage content and returns snippet", () => {
  const s1 = {
    key: "s1",
    label: "Normal Chat",
    lastMessage: { text: "Error in production server 500 internal" },
    workspaceDir: "workspace-alpha",
  } as unknown as ControlUiSession;

  const s2 = {
    key: "s2",
    label: "Another Chat",
    lastMessage: { text: "All tests are passing cleanly" },
    workspaceDir: "workspace-alpha",
  } as unknown as ControlUiSession;

  const projects = groupSessionsIntoProjects([s1, s2], "production server");
  assert.equal(projects.length, 1);
  assert.equal(projects[0].sessions.length, 1);
  assert.equal(projects[0].sessions[0].key, "s1");
  assert.ok(projects[0].sessions[0].lastMessageSnippet);
  assert.ok(projects[0].sessions[0].lastMessageSnippet.includes("production server"));
});

test("groupSessionsIntoProjects sorts pinned sessions first", () => {
  const s1 = {
    key: "s1",
    label: "Recent Unpinned",
    pinned: false,
    lastActivityAt: 5000,
    workspaceDir: "workspace-alpha",
  } as unknown as ControlUiSession;

  const s2 = {
    key: "s2",
    label: "Older Pinned",
    pinned: true,
    lastActivityAt: 1000,
    workspaceDir: "workspace-alpha",
  } as unknown as ControlUiSession;

  const projects = groupSessionsIntoProjects([s1, s2]);
  assert.equal(projects[0].sessions[0].key, "s2");
  assert.equal(projects[0].sessions[1].key, "s1");
});

test("normalizes seconds and milliseconds before sorting and searches official preview", () => {
  const rows = [
    { key: "old", projectId: "p", lastActivityAt: 1700000000000 },
    { key: "new", projectId: "p", lastActivityAt: 1800000000, lastMessagePreview: "needle official preview" },
  ] as ControlUiSession[];
  assert.equal(groupSessionsIntoProjects(rows)[0].sessions[0].key, "new");
  assert.equal(groupSessionsIntoProjects(rows, "needle")[0].sessions[0].key, "new");
});

test("groupSessionsIntoProjects filters by agentFilter", () => {
  const sessions = [
    { key: "s1", projectId: "p1", agentId: "agent-a" },
    { key: "s2", projectId: "p1", agentId: "agent-b" },
    { key: "s3", projectId: "p2", agentId: "agent-a" },
    { key: "s4", projectId: "p2" }, // default agent
  ] as ControlUiSession[];

  // No filter -> all 4 sessions included across p1 and p2
  const allProjects = groupSessionsIntoProjects(sessions);
  const totalAll = allProjects.reduce((sum, p) => sum + p.sessions.length, 0);
  assert.equal(totalAll, 4);

  // Filter agent-a -> only s1 and s3
  const filteredA = groupSessionsIntoProjects(sessions, undefined, undefined, "all", undefined, "agent-a");
  const totalA = filteredA.reduce((sum, p) => sum + p.sessions.length, 0);
  assert.equal(totalA, 2);
  assert.equal(filteredA[0].sessions[0].agentId, "agent-a");

  // Filter default agent -> only s4
  const filteredDefault = groupSessionsIntoProjects(sessions, undefined, undefined, "all", undefined, "default");
  const totalDefault = filteredDefault.reduce((sum, p) => sum + p.sessions.length, 0);
  assert.equal(totalDefault, 1);
  assert.equal(filteredDefault[0].sessions[0].key, "s4");
});

test("projects are sorted alphabetically A to Z, with user projects first and agent workspaces below", () => {
  const sessions: ControlUiSession[] = [
    {
      key: "s-zulu",
      agentId: "alice",
      label: "Zulu repo",
      worktree: { repoRoot: "/srv/projects/zulu-app" },
    } as unknown as ControlUiSession,
    {
      key: "s-alpha",
      agentId: "alice",
      label: "Alpha repo",
      worktree: { repoRoot: "/srv/projects/alpha-app" },
    } as unknown as ControlUiSession,
    {
      key: "s-bravo",
      agentId: "alice",
      label: "Bravo repo",
      worktree: { repoRoot: "/srv/projects/bravo-app" },
    } as unknown as ControlUiSession,
    // Agent workspaces
    {
      key: "s-torvals",
      agentId: "torvals",
      label: "Torvals chat",
    } as unknown as ControlUiSession,
    {
      key: "s-erin",
      agentId: "erin",
      label: "Erin chat",
    } as unknown as ControlUiSession,
  ];

  const projects = groupSessionsIntoProjects(sessions);
  assert.equal(projects.length, 5);

  // User projects first, alphabetically A-Z
  assert.equal(projects[0].name, "alpha-app");
  assert.equal(projects[0].isAgentWorkspace, false);
  assert.equal(projects[1].name, "bravo-app");
  assert.equal(projects[1].isAgentWorkspace, false);
  assert.equal(projects[2].name, "zulu-app");
  assert.equal(projects[2].isAgentWorkspace, false);

  // Agent workspaces below, alphabetically A-Z
  assert.equal(projects[3].name, "Erin");
  assert.equal(projects[3].isAgentWorkspace, true);
  assert.equal(projects[4].name, "Torvals");
  assert.equal(projects[4].isAgentWorkspace, true);
});
