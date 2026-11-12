import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { parseProjectAliases, PLUGIN_CONFIG_SCHEMA, PROJECT_ALIASES_METHOD } from "../src/project-aliases.ts";
import { inferProjectName, groupSessionsIntoProjects } from "./helpers/loose.ts";
const bundled = await build({ entryPoints: ["src/index.ts"], bundle: true, write: false, platform: "node", format: "esm", packages: "external" });
// A local temporary module is unnecessary: public entry SDK is resolved relative to this test.
const source = bundled.outputFiles[0].text
  .replaceAll('"openclaw/plugin-sdk/plugin-entry"', JSON.stringify(import.meta.resolve("openclaw/plugin-sdk/plugin-entry")))
  .replaceAll('"openclaw/plugin-sdk/tool-plugin"', JSON.stringify(import.meta.resolve("openclaw/plugin-sdk/tool-plugin")));
const { default: plugin } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

test("bounded config rejects malformed maps and manifest preserves the public schema", async () => {
  const schema = typeof plugin.configSchema === "function" ? plugin.configSchema() : plugin.configSchema;
  const invalid: unknown[] = [null, [], "labels", { "/private/root": "Name" }, { ["a".repeat(129)]: "Name" },
    { p: "" }, { p: "  " }, { p: "x\nY" }, { p: 42 }, { p: "a".repeat(161) }, { constructor: "x" },
    Object.fromEntries(Array.from({ length: 257 }, (_, i) => [`p${i}`, "Name"]))];
  for (const value of invalid) {
    assert.throws(() => parseProjectAliases(value));
    assert.equal(schema.safeParse({ projectAliases: value }).success, false);
  }
  assert.equal(schema.safeParse({ projectAliases: { stable: "Approved name" } }).success, true);
  assert.equal(schema.safeParse({ roots: {} }).success, false);
  const manifest = JSON.parse(await readFile("openclaw.plugin.json", "utf8"));
  assert.deepEqual(manifest.configSchema.properties.projectAliases.patternProperties, PLUGIN_CONFIG_SCHEMA.properties.projectAliases.patternProperties);
  assert.equal(schema.jsonSchema.properties.projectAliases.additionalProperties, false);
});

test("RPC uses public scoped/profile-required registrar, current config, and returns labels only", () => {
  let registered: any; let reads = 0;
  let current: any = { plugins: { entries: { "project-sidebar": { config: { projectAliases: { stable: "Approved" }, root: "/DO_NOT_RETURN" } } } }, secret: "DO_NOT_RETURN" };
  plugin.register({ id: "project-sidebar", runtime: { config: { current() { reads++; return current; } } },
    registerGatewayMethod(...args: any[]) { registered = args; } });
  const [method, handler, options] = registered;
  assert.equal(method, PROJECT_ALIASES_METHOD);
  // Gateway dispatch owns scope enforcement; the handler also requires its attested profile.
  assert.deepEqual(options, { scope: "operator.read", profileAccess: "required" });
  const responses: any[] = [];
  const client = { authenticatedUserProfile: { profileId: "test-operator" }, connect: { scopes: ["operator.read"] } };
  const invoke = (params = {}) => handler({ params, client, respond: (...args: any[]) => responses.push(args) });
  invoke();
  assert.equal(responses[0][0], true);
  assert.deepEqual(JSON.parse(JSON.stringify(responses[0][1])), { projectAliases: { stable: "Approved" } });
  current = { plugins: { entries: { "project-sidebar": { config: { projectAliases: { stable: "Updated" } } } } } };
  invoke(); assert.equal(responses[1][1].projectAliases.stable, "Updated"); assert.equal(reads, 2);
  invoke({ roots: true }); assert.equal(responses[2][2].code, "INVALID_REQUEST"); assert.equal(reads, 2);
  current.plugins.entries["project-sidebar"].config.projectAliases = { p: "\nPRIVATE" };
  invoke(); assert.equal(responses[3][2].code, "UNAVAILABLE");
  assert.doesNotMatch(JSON.stringify(responses), /DO_NOT_RETURN|PRIVATE/);
});

test("RPC rejects missing or invalid attested profiles before any config read", () => {
  let handler: any; let reads = 0;
  plugin.register({ id: "project-sidebar", runtime: { config: { current() { reads++; throw new Error("Config must not be read"); } } },
    registerGatewayMethod(_method: string, registered: any) { handler = registered; } });
  const clients = [undefined, null, {}, { authenticatedUserProfile: null }, { authenticatedUserProfile: {} },
    ...[null, 42, false, {}, [], "", " ", "\t\n"].map(profileId => ({ authenticatedUserProfile: { profileId } })),
    { authenticatedUserId: "not-a-profile", connect: { scopes: ["operator.read", "operator.admin"] } }];
  for (const client of clients) {
    const responses: any[] = [];
    // Caller-controlled params cannot supply the missing transport-attested profile.
    handler({ client, params: { authenticatedUserProfile: { profileId: "forged" } }, respond: (...args: any[]) => responses.push(args) });
    assert.deepEqual(responses, [[false, undefined, { code: "FORBIDDEN", message: "Authenticated profile required." }]]);
    assert.equal(reads, 0);
    handler({ client, params: {}, respond: (...args: any[]) => responses.push(args) });
    assert.equal((responses[1][2] as any).code, "FORBIDDEN");
    assert.equal(reads, 0);
  }
});

test("aliases preserve native precedence, group identity and do not synthesize registrations or path matches", () => {
  const aliases = parseProjectAliases({ stable: "Temporary", same: "Temporary", hidden: "Invisible", worker: "Not agent" });
  const rows = [{ key: "one", projectId: "stable", agentId: "worker" }, { key: "two", projectId: "same" }];
  const native = [{ id: "stable", displayName: "Native" }];
  assert.equal(inferProjectName(rows[0], undefined, native, aliases).name, "Native");
  assert.equal(inferProjectName(rows[0], undefined, [{ id: "stable", displayName: "  " }], aliases).name, "Temporary");
  const before = groupSessionsIntoProjects(rows);
  const after = groupSessionsIntoProjects(rows, "", undefined, "all", [], null, false, aliases);
  assert.deepEqual(after.map(p => p.id).sort(), before.map(p => p.id).sort());
  assert.equal(after.length, 2); assert.ok(after.every(p => p.registeredProjectId === undefined));
  assert.ok(after.every(p => p.name === "Temporary"));
  const parent = { key: "parent", agentId: "worker", projectId: "stable" };
  const child = { key: "child", agentId: "worker", projectId: "same", parentSessionKey: "parent", createdVia: "spawn" as const };
  const tree = groupSessionsIntoProjects([parent, child], "", undefined, "all", [], null, false, aliases);
  assert.equal(tree.length, 1); assert.equal(tree[0].id, "project:stable");
  assert.equal(tree[0].sessions[0].children[0].key, "child");
  const path = { key: "path", workspaceDir: "/srv/projects/10-demo-alpha" };
  assert.equal(inferProjectName(path, undefined, [], aliases).name, "Demo-alpha");
  assert.equal(inferProjectName({ ...path, workspaceDir: path.workspaceDir + "/01-AcmeCore" }, undefined, [], aliases).name, "AcmeCore");
  assert.equal(inferProjectName({ key: "unmapped", projectId: "other" }, undefined, [], aliases).name, "other");
  assert.equal(inferProjectName({ key: "agent", projectId: "worker", agentId: "worker" }, new Map([["worker", { id: "worker", name: "Worker" }]]), [], aliases).name, "Worker");
});
