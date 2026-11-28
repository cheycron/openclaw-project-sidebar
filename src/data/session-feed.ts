import type { ControlUiHost, ControlUiSession, ControlUiSessionListSnapshot, ControlUiSessionListSubscription } from "openclaw/plugin-sdk/control-ui";
import { PAGE_SIZE } from "../constants.ts";
import { isDead, type Lifecycle } from "../lifecycle.ts";
import { sessionIdentity } from "../model/identity.ts";
import { errorMessage } from "./errors.ts";
import { sessionQuery } from "./session-query.ts";

/** Preferences that shape the session query; read at request time. */
export interface FeedPreferences {
  showArchived: boolean;
}

/**
 * The session rows shown by the view: the host observer for live fields, merged with sessions.list
 * for membership. Everything stops when the lifecycle is no longer active.
 */
export interface SessionFeed {
  readonly snapshot: ControlUiSessionListSnapshot;
  readonly agentFilter: string | null;
  /** (Re)starts observing and fetching for the current agent filter, keeping the rows on screen. */
  start(): void;
  stop(): void;
  setAgentFilter(agentId: string | null): void;
  fetch(agentId?: string | null, fresh?: boolean): Promise<void>;
  refreshSubscription(): Promise<void> | undefined;
  loadMore(): Promise<void>;
  forgetDeleted(row: { key: string; agentId?: string }): void;
  /**
   * Re-reads the public connection authority. A change discards every row, tombstone, observer and
   * in-flight answer of the previous authority; returns true when that happened.
   */
  syncAuthority(): boolean;
}

/** Authority fields actually exposed by the public SDK. It has no connection or scope identity. */
const authorityOf = (host: ControlUiHost) => {
  const c = host.connection;
  return JSON.stringify([c.connected, c.canRead, c.canWrite, c.canGrant, c.canAdmin]);
};

export function createSessionFeed(host: ControlUiHost, lifecycle: Lifecycle, prefs: FeedPreferences, publish: () => void,
  readRequiredMessage = "operator.read is required to list sessions."): SessionFeed {
  const dead = () => isDead(lifecycle);
  const readable = () => host.connection.connected && host.connection.canRead;
  let snapshot: ControlUiSessionListSnapshot = { result: null, loading: true, error: null };
  let subscription: ControlUiSessionListSubscription | null = null;
  let limit = PAGE_SIZE;
  let generation = 0;
  let currentAgentFilter: string | null = null;
  let fetchGeneration = 0;
  let observerRevision = 0;
  let rpcReady = false;
  let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
  const liveRows = new Map<string, { revision: number; row: ControlUiSession }>();
  const deletedRows = new Set<string>();
  let inFlight: { agentId: string | null; scope: number; promise: Promise<void> } | null = null;
  let lastObserverMembership = "";
  let authority = "";
  let wasReadable = false;

  /** Drops observer, timers and answers of the current scope; rows only when `keepRows` is false. */
  const invalidate = (keepRows: boolean) => {
    generation++;
    fetchGeneration++;
    inFlight = null;
    if (reconcileTimer) clearTimeout(reconcileTimer);
    reconcileTimer = null;
    subscription?.dispose();
    subscription = null;
    liveRows.clear();
    rpcReady = false;
    lastObserverMembership = "";
    if (!keepRows) deletedRows.clear();
  };

  // Fencing by the only authority the SDK exposes. Losing connection or read discards everything
  // (rows, tombstones, observer, pending answers) and blocks reads; regaining it starts a fresh scope.
  // A change that keeps read access (e.g. write/admin) re-reads but keeps the rows on screen. A reconnect
  // that never shows a different mask to the plugin cannot be detected here (no public identity/epoch).
  const syncAuthority = (): boolean => {
    if (dead()) return false;
    const next = authorityOf(host);
    if (next === authority) return false;
    const keep = wasReadable && readable();
    authority = next;
    wasReadable = readable();
    invalidate(keep);
    if (!readable()) {
      snapshot = { result: null, loading: !host.connection.connected, error: host.connection.connected ? readRequiredMessage : null };
      publish();
      return true;
    }
    observe(currentAgentFilter, keep);
    void fetchSessions(currentAgentFilter).catch(() => {});
    return true;
  };

  const fetchSessionsNow = async (agentId: string | null): Promise<void> => {
    const current = ++fetchGeneration;
    const scope = generation;
    const revision = observerRevision;
    try {
      const res = await host.request<{ sessions?: ControlUiSession[]; hasMore?: boolean; totalCount?: number }>(
        "sessions.list", { ...sessionQuery(limit, prefs.showArchived, agentId), rowMode: "compact" });
      syncAuthority();
      if (dead() || current !== fetchGeneration || scope !== generation) return;
      if (!res || !Array.isArray(res.sessions) || res.sessions.some(row => !row || !row.key)) {
        throw new Error("sessions.list: invalid response");
      }
      const rows = new Map(res.sessions.map(row => [sessionIdentity(row), row]));
      for (const [id, update] of liveRows) {
        if (update.revision > revision) rows.set(id, { ...rows.get(id), ...update.row });
        else liveRows.delete(id);
      }
      for (const id of deletedRows) {
        if (!rows.has(id)) deletedRows.delete(id);
        else rows.delete(id);
      }
      rpcReady = true;
      snapshot = { loading: false, error: null, result: {
        sessions: Array.from(rows.values()), hasMore: res.hasMore, totalCount: res.totalCount,
      } };
      publish();
    } catch (error) {
      syncAuthority();
      if (dead() || current !== fetchGeneration || scope !== generation) return;
      snapshot = { ...snapshot, loading: false, error: errorMessage(error) };
      publish();
      throw error;
    }
  };

  function fetchSessions(agentId: string | null = currentAgentFilter, fresh = false): Promise<void> {
    if (dead()) return Promise.resolve();
    syncAuthority();
    if (!readable()) return Promise.resolve();
    if (inFlight?.scope === generation && inFlight.agentId === agentId) {
      const pending = inFlight.promise;
      if (!fresh) return pending;
      const scope = generation;
      return pending.catch(() => {}).then(() => {
        if (!dead() && scope === generation) return fetchSessions(agentId);
      });
    }
    const scope = generation;
    const promise = fetchSessionsNow(agentId).finally(() => {
      if (inFlight?.promise === promise) inFlight = null;
    });
    inFlight = { agentId, scope, promise };
    return promise;
  }

  const scheduleReconcile = () => {
    if (dead() || reconcileTimer) return;
    reconcileTimer = setTimeout(() => {
      reconcileTimer = null;
      void fetchSessions(currentAgentFilter, true).catch(() => {});
    }, 150);
  };

  // `keepRows` re-observes after a pause without blanking the rows the view still holds.
  function observe(agentId?: string | null, keepRows = false) {
    invalidate(true);
    const current = generation;
    if (!readable()) return;
    snapshot = keepRows && snapshot.result ? { ...snapshot, loading: true, error: null } : { result: null, loading: true, error: null };
    publish();
    subscription = host.sessions.observe(sessionQuery(limit, prefs.showArchived, agentId), next => {
      if (dead() || current !== generation || syncAuthority() || current !== generation) return;
      const revision = ++observerRevision;
      for (const row of next.result?.sessions || []) {
        if (row?.key && !deletedRows.has(sessionIdentity(row))) liveRows.set(sessionIdentity(row), { revision, row });
      }
      if (!rpcReady) {
        snapshot = { ...next, result: next.result ? {
          ...next.result, sessions: next.result.sessions.filter(row => !deletedRows.has(sessionIdentity(row))),
        } : snapshot.result };
      } else {
        // A truncated host store updates live fields but cannot remove RPC membership.
        const rows = new Map((snapshot.result?.sessions || []).map(row => [sessionIdentity(row), row]));
        for (const row of next.result?.sessions || []) {
          const id = sessionIdentity(row);
          if (deletedRows.has(id)) continue;
          rows.set(id, { ...rows.get(id), ...row });
        }
        snapshot = { ...snapshot, error: next.error || snapshot.error,
          result: snapshot.result ? { ...snapshot.result, sessions: Array.from(rows.values()) } : null };
      }
      publish();
      // Live field changes are already merged above. Reconcile membership only
      // when the observed roster changes; periodic/focus/manual refresh remains.
      if (!next.loading) {
        const membership = JSON.stringify((next.result?.sessions || []).map(sessionIdentity).sort());
        if (membership !== lastObserverMembership) {
          lastObserverMembership = membership;
          scheduleReconcile();
        }
      }
    });
  }

  return {
    get snapshot() { return snapshot; },
    get agentFilter() { return currentAgentFilter; },
    start() {
      if (dead()) return;
      // A restart after a pause re-reads authority: rows of a lost scope never survive it.
      if (syncAuthority()) return;
      if (!readable()) return;
      observe(currentAgentFilter, true);
      void fetchSessions(currentAgentFilter).catch(() => {});
    },
    stop() {
      // Invalidate every in-flight request; the next start() re-checks authority.
      invalidate(true);
    },
    setAgentFilter(agentId) {
      // Local filter only: it never changes the host's selected agent or scope.
      currentAgentFilter = agentId;
      if (dead() || syncAuthority() || !readable()) return;
      observe(agentId, true);
      void fetchSessions(agentId).catch(() => {});
    },
    fetch: fetchSessions,
    refreshSubscription: () => subscription?.refresh(),
    async loadMore() {
      if (snapshot.loading || !snapshot.result?.hasMore || !readable()) return;
      limit += PAGE_SIZE;
      observe(currentAgentFilter);
      await fetchSessions(currentAgentFilter);
    },
    syncAuthority,
    forgetDeleted(row) {
      // A delete admitted under an earlier authority was still confirmed by the gateway: keep the tombstone.
      const id = sessionIdentity(row);
      deletedRows.add(id);
      liveRows.delete(id);
      if (snapshot.result) snapshot = { ...snapshot, result: {
        ...snapshot.result,
        sessions: snapshot.result.sessions.filter(session => sessionIdentity(session) !== id),
      } };
      publish();
    },
  };
}
