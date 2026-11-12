import test from "node:test";
import assert from "node:assert/strict";
import { inferProjectName } from "./helpers/loose.ts";

const paths = [
  ["/srv/projects/10-demo-alpha", "Demo-alpha"],
  ["/srv/projects/20-demo-portal", "Demo-portal"],
  ["/home/demo-user", "Demo-user"],
] as const;

test("path-inferred names derive from the directory name and never alter rows or identities", () => {
  for (const [path, name] of paths) {
    for (const variant of [path, `${path}///`, path.replaceAll("/", "\\")]) {
      for (const source of ["workspaceDir", "worktree"] as const) {
        const row = Object.freeze({
          key: "session", agentId: "worker",
          ...(source === "worktree"
            ? { worktree: Object.freeze({ id: "wt", branch: "main", repoRoot: variant }) }
            : { workspaceDir: variant }),
        });
        const before = JSON.stringify(row);
        const group = inferProjectName(row);
        assert.equal(group.name, source === "worktree" ? name.charAt(0).toLowerCase() + name.slice(1) : name);
        assert.equal(group.id, `path:${path}`);
        assert.equal(group.repoRoot, variant);
        assert.equal(group.isAgentWorkspace, false);
        assert.equal(group.registeredProjectId, undefined);
        assert.equal(JSON.stringify(row), before);
      }
    }
  }
});

test("explicit IDs and registered names take priority over inferred path names", () => {
  for (const [path] of paths) {
    const row = { key: "session", workspaceDir: path };
    const registry = [{ id: "official", displayName: "Registry Name", repoRoot: path }];
    assert.equal(inferProjectName({ ...row, projectId: "Explicit Name" }, undefined, registry).name, "Explicit Name");
    assert.equal(inferProjectName({ ...row, projectId: "official" }, undefined, registry).name, "Registry Name");
    const official = inferProjectName(row, undefined, registry);
    assert.equal(official.name, "Registry Name");
    assert.equal(official.id, "project:official");
    assert.equal(official.registeredProjectId, "official");
    assert.equal(inferProjectName({ ...row, workspaceDir: `${path}/child` }, undefined, registry).name, "Registry Name");
  }
  const gateway = { id: "mock-gateway-mcp", displayName: "Mock: Gateway MCP", repoRoot: "/srv/projects/66-gateway-mcp" };
  assert.equal(inferProjectName({ key: "gateway", workspaceDir: gateway.repoRoot }, undefined, [gateway]).name, gateway.displayName);
});

test("registered project paths do not match prefix siblings or other roots", () => {
  for (const [suffix, name] of [["01-AcmeCore", "AcmeCore"], ["02-AcmeOS", "AcmeOS"]]) {
    const path = `/srv/projects/10-demo-alpha/${suffix}`;
    assert.equal(inferProjectName({ key: "acme", workspaceDir: path }).name, name);
    const registry = [{ id: suffix, displayName: `Acme: ${name}`, repoRoot: path }];
    assert.equal(inferProjectName({ key: "acme", workspaceDir: path }, undefined, registry).name, `Acme: ${name}`);
    for (const other of [`${path}-copy`, `/other${path}`]) {
      assert.notEqual(inferProjectName({ key: "other", workspaceDir: other }, undefined, registry).name, `Acme: ${name}`);
    }
  }
  assert.equal(inferProjectName({ key: "agent", workspaceDir: "/home/user/.openclaw/workspaces/bob" }).id, "agent:bob");
});

test("fallback priority remains worktree, repository URL, workspace and general", () => {
  const workspaceDir = paths[0][0];
  const repository = { url: "https://github.com/org/remote.git" };
  assert.equal(inferProjectName({ key: "repo", workspaceDir, repository }).name, "remote");
  assert.equal(inferProjectName({ key: "wt", workspaceDir, repository, worktree: { repoRoot: paths[1][0] } }).name, "demo-portal");
  assert.equal(inferProjectName({ key: "fallback" }).name, "General");
  for (const name of ["Hassio", "SeelenUI"]) {
    assert.equal(inferProjectName({ key: name, workspaceDir: `/srv/projects/${name}` }).name, name);
  }
});
