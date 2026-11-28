import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { sessionIdentity } from "./identity.ts";
import { hasOperatorNavigationParent } from "./origin.ts";

/** Parent and root resolution over a snapshot of sessions (hidden rows stay indexed). */
export interface SessionIndex {
  resolveParent(session: ControlUiSession): ControlUiSession | undefined;
  resolveRootSession(start: ControlUiSession): ControlUiSession;
}

export function createSessionIndex(sessions: readonly ControlUiSession[]): SessionIndex {
  const byIdentity = new Map<string, ControlUiSession>();
  const byId = new Map<string, ControlUiSession>();
  const ambiguousIds = new Set<string>();
  const byRawKey = new Map<string, ControlUiSession[]>();

  const indexId = (id: string, session: ControlUiSession) => {
    if (ambiguousIds.has(id)) return;
    const existing = byId.get(id);
    if (existing && sessionIdentity(existing) !== sessionIdentity(session)) {
      byId.delete(id);
      ambiguousIds.add(id);
    } else byId.set(id, session);
  };

  for (const session of sessions) {
    byIdentity.set(sessionIdentity(session), session);
    const matches = byRawKey.get(session.key) || [];
    matches.push(session);
    byRawKey.set(session.key, matches);
    const loose = session as any;
    if (loose.id) indexId(String(loose.id), session);
    if (loose.sessionId) indexId(String(loose.sessionId), session);
  }

  // Same-agent raw keys are scoped; cross-agent references resolve only if unambiguous.
  function resolveParent(session: ControlUiSession): ControlUiSession | undefined {
    if (hasOperatorNavigationParent(session)) return undefined;
    for (const ref of [session.parentSessionKey, session.parentSessionId, session.spawnedBy]) {
      if (!ref) continue;
      const matchById = byId.get(ref);
      const scoped = byIdentity.get(sessionIdentity({ key: ref, agentId: session.agentId }));
      const matches = byRawKey.get(ref) || [];
      const parent = matchById || scoped || (matches.length === 1 ? matches[0] : undefined);
      if (parent && sessionIdentity(parent) !== sessionIdentity(session)) return parent;
    }
    return undefined;
  }

  // Resolve ancestry once, iteratively. Cycles preserve the original start node
  // semantics; acyclic descendants share their memoized root.
  const rootCache = new Map<string, ControlUiSession>();
  function resolveRootSession(start: ControlUiSession): ControlUiSession {
    const path: ControlUiSession[] = [];
    const seen = new Set<string>();
    let current = start;
    while (true) {
      const id = sessionIdentity(current);
      const cached = rootCache.get(id);
      if (cached) {
        for (const node of path) rootCache.set(sessionIdentity(node), cached);
        return cached;
      }
      if (seen.has(id)) return current;
      seen.add(id);
      path.push(current);
      const parent = resolveParent(current);
      if (!parent) {
        for (const node of path) rootCache.set(sessionIdentity(node), current);
        return current;
      }
      current = parent;
    }
  }

  return { resolveParent, resolveRootSession };
}
