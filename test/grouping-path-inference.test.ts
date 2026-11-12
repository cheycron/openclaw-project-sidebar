import test from "node:test";
import assert from "node:assert/strict";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { extractProjectFromRepoRoot, extractProjectFromGitUrl, extractProjectFromWorkspaceDir, findProjectByPath } from "../src/model/project-paths.ts";
import { inferProjectName } from "../src/model/project-inference.ts";
import { groupSessionsIntoProjects } from "../src/model/grouping.ts";
import type { RegisteredProject } from "../src/model/types.ts";

test("extractProjectFromRepoRoot", () => {
  assert.equal(
    extractProjectFromRepoRoot("/home/user/Development/27-AcmeCore"),
    "AcmeCore"
  );
  assert.equal(
    extractProjectFromRepoRoot("/var/www/my-cool-project/"),
    "my-cool-project"
  );
});

test("extractProjectFromGitUrl", () => {
  assert.equal(
    extractProjectFromGitUrl("git@github.com:acme/acme.git"),
    "acme"
  );
  assert.equal(
    extractProjectFromGitUrl("https://github.com/org/repo-name.git/"),
    "repo-name"
  );
});

test("extractProjectFromWorkspaceDir", () => {
  assert.equal(
    extractProjectFromWorkspaceDir("workspace-opencode"),
    "Opencode"
  );
  assert.equal(
    extractProjectFromWorkspaceDir("/tmp/project-analytics/"),
    "Analytics"
  );
});

test("inferProjectName heuristics hierarchy", () => {
  // 1. projectId takes priority
  const s1 = {
    key: "s1",
    projectId: "CustomProject",
    worktree: { id: "w1", branch: "main", repoRoot: "/Development/27-Orbit" },
    repository: { url: "git@github.com:acme/acme.git", branch: "main" },
    workspaceDir: "workspace-ignore",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(s1).name, "CustomProject");

  // 2. worktree.repoRoot takes 2nd priority
  const s2 = {
    key: "s2",
    worktree: { id: "w1", branch: "main", repoRoot: "/Development/27-AcmeCore" },
    repository: { url: "git@github.com:acme/acme.git", branch: "main" },
    workspaceDir: "workspace-ignore",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(s2).name, "AcmeCore");

  // 3. repository.url takes 3rd priority
  const s3 = {
    key: "s3",
    repository: { url: "git@github.com:acme/acme.git", branch: "main" },
    workspaceDir: "workspace-ignore",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(s3).name, "acme");

  // 4. workspaceDir takes 4th priority
  const s4 = {
    key: "s4",
    workspaceDir: "workspace-opencode",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(s4).name, "Opencode");
  assert.equal(inferProjectName(s4).isAgentWorkspace, false);

  // 4b. User home directory should NOT be marked as agent workspace even if an agent has the same name
  const knownAgentsMap = new Map([["alice", { id: "alice", name: "Alice" }]]);
  const sUserHome = {
    key: "sUserHome",
    workspaceDir: "/home/demo-user",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(sUserHome, knownAgentsMap as any).name, "Demo-user");
  assert.equal(inferProjectName(sUserHome, knownAgentsMap as any).isAgentWorkspace, false);

  // 5. Agent workspace directory
  const sAgent = {
    key: "sAgent",
    workspaceDir: "/home/user/.openclaw/workspaces/bob",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(sAgent).name, "Bob");
  assert.equal(inferProjectName(sAgent).isAgentWorkspace, true);

  // 6. Fallback
  const s5 = {
    key: "s5",
  } as unknown as ControlUiSession;
  assert.equal(inferProjectName(s5).name, "General");
  assert.equal(inferProjectName(s5).isAgentWorkspace, true);
});

test("findProjectByPath matches exact repoRoot and child directories", () => {
  const registered: RegisteredProject[] = [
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

  assert.equal(
    findProjectByPath("/srv/projects/27-AcmeCore/01-CoreLib", registered)?.id,
    "acme-acmecore"
  );
  assert.equal(
    findProjectByPath("/srv/projects/27-AcmeCore/01-CoreLib/src/subfolder", registered)?.id,
    "acme-acmecore"
  );
  assert.equal(
    findProjectByPath("/srv/projects/27-AcmeCore/02-CoreApp/", registered)?.id,
    "acme-acmeos"
  );
  assert.equal(
    findProjectByPath("/srv/projects/47-TUI-Dashboard", registered),
    undefined
  );
});

test("project identities retain full paths, case, punctuation and explicit precedence", () => {
  const sessions = [
    { key: "a", worktree: { repoRoot: "/team-a/api" } },
    { key: "b", worktree: { repoRoot: "/team-b/api" } },
    { key: "c", projectId: "A/B" }, { key: "d", projectId: "A:B" },
    { key: "e", projectId: "a:b" }, { key: "f", projectId: "general" }, { key: "g" },
  ] as ControlUiSession[];
  assert.equal(groupSessionsIntoProjects(sessions).length, 7);
  const registry = [{ id: "explicit", displayName: "Explicit" }, { id: "path", displayName: "Path", repoRoot: "/repo" }];
  const inferred = inferProjectName({ key: "x", projectId: "explicit", workspaceDir: "/repo" } as ControlUiSession, undefined, registry);
  assert.equal(inferred.registeredProjectId, "explicit");
  assert.equal(inferProjectName({ key: "x", workspaceDir: "/other" } as ControlUiSession).registeredProjectId, undefined);
});
