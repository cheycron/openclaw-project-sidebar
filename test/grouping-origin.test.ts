import test from "node:test";
import assert from "node:assert/strict";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { detectSessionOrigin } from "../src/model/origin.ts";
import { createSessionIndex } from "../src/model/session-index.ts";
import { isPrunableSession } from "../src/model/visibility.ts";

test("detectSessionOrigin categorization", () => {
  // Direct human operator chat
  const direct = {
    key: "s-direct",
    createdVia: "operator",
  } as unknown as ControlUiSession;
  const o1 = detectSessionOrigin(direct);
  assert.equal(o1.isDirect, true);
  assert.equal(o1.kind, "direct");

  // Channel chat (e.g. WhatsApp)
  const channel = {
    key: "s-channel",
    createdVia: "channel",
  } as unknown as ControlUiSession;
  const o2 = detectSessionOrigin(channel);
  assert.equal(o2.isDirect, true);
  assert.equal(o2.kind, "channel");

  // Subagent delegated session
  const subagent = {
    key: "s-sub",
    spawnedBy: "alice",
    parentSessionKey: "s-direct",
  } as unknown as ControlUiSession;
  const o3 = detectSessionOrigin(subagent);
  assert.equal(o3.isDirect, false);
  assert.equal(o3.kind, "subagent");

  // Cron session
  const cron = {
    key: "s-cron",
    createdVia: "cron",
  } as unknown as ControlUiSession;
  const o4 = detectSessionOrigin(cron);
  assert.equal(o4.isDirect, false);
  assert.equal(o4.kind, "cron");

  // Internal system run
  const sys = {
    key: "s-sys",
    createdVia: "internal",
    isBackground: true,
  } as unknown as ControlUiSession;
  const o5 = detectSessionOrigin(sys);
  assert.equal(o5.isDirect, false);
  assert.equal(o5.kind, "system");
});

test("explicit cron and system provenance stays excluded despite parent metadata", () => {
  assert.equal(detectSessionOrigin({ key: "cron", createdVia: "cron", spawnedBy: "parent" } as ControlUiSession).kind, "cron");
  assert.equal(detectSessionOrigin({ key: "system", createdVia: "internal", parentSessionKey: "parent" } as ControlUiSession).kind, "system");
});

test("an operator root linked to its same-agent main for navigation is neither nested nor prunable", () => {
  const main: ControlUiSession = { key: "agent:nova:main", agentId: "nova", kind: "direct" };
  const root: ControlUiSession = {
    key: "agent:nova:dashboard:project", agentId: "nova", kind: "direct", status: "done",
    parentSessionKey: main.key, spawnDepth: 0, createdVia: "operator",
    createdActor: { type: "human", id: "fictional-owner", identity: { type: "profile", id: "fictional-owner" } },
  };
  const child = { ...root, key: "agent:pixel:dashboard:delegate", agentId: "pixel", parentSessionKey: root.key, spawnDepth: 1 } as ControlUiSession;
  const spawned = { ...root, key: "agent:nova:subagent:task", createdVia: "spawn" } as ControlUiSession;
  const nested = { ...root, key: "agent:nova:dashboard:child", spawnDepth: 1 } as ControlUiSession;
  const otherParent = { ...root, key: "agent:nova:dashboard:linked", parentSessionKey: root.key } as ControlUiSession;
  const index = createSessionIndex([main, root, child, spawned, nested, otherParent]);

  assert.equal(detectSessionOrigin(root).kind, "direct");
  assert.equal(index.resolveParent(root), undefined);
  assert.equal(isPrunableSession({ ...root, originKind: detectSessionOrigin(root).kind }), false);
  assert.equal(index.resolveRootSession(child), root);
  assert.equal(index.resolveParent(spawned), main);
  for (const row of [child, spawned, nested, otherParent]) {
    assert.equal(detectSessionOrigin(row).kind, "subagent");
    assert.equal(isPrunableSession({ ...row, originKind: detectSessionOrigin(row).kind }), true);
  }
});
