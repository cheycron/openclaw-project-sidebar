import type { ControlUiHost, ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { buildKnownAgentsMap } from "../data/known-agents.ts";
import { errorMessage } from "../data/errors.ts";
import type { Catalog } from "../data/catalog.ts";
import type { SessionFeed } from "../data/session-feed.ts";
import { sessionQuery } from "../data/session-query.ts";
import { PAGE_SIZE } from "../constants.ts";
import type { Translator } from "../i18n.ts";
import type { Lifecycle } from "../lifecycle.ts";
import { formatAgentName } from "../model/format.ts";
import { sessionIdentity, sessionOperationKey } from "../model/identity.ts";
import { detectSessionOrigin } from "../model/origin.ts";
import { isPrunableSession } from "../model/visibility.ts";
import { saveShowArchived } from "../preferences.ts";
import type { SidebarOptions } from "../ui/sidebar.ts";
import type { Operations } from "./operations.ts";

type CreateResult = { ok: boolean; key: string };

export interface SidebarOptionsDeps {
  host: ControlUiHost;
  t: Translator;
  lifecycle: Lifecycle;
  publish: () => void;
  prefs: { showArchived: boolean };
  feed: SessionFeed;
  catalog: Catalog;
  ops: Operations;
  showNative: () => void;
}

/** Wires the view's callbacks to host navigation and gateway mutations. */
export function createSidebarOptions({ host, t, lifecycle, publish, prefs, feed, catalog, ops, showNative }: SidebarOptionsDeps): SidebarOptions {
  const { perform, pending } = ops;

  const requireAdmin = () => {
    if (!host.connection.canAdmin) throw new Error("Deleting sessions and transcripts requires operator.admin.");
  };

  /**
   * Deletes the confirmed sub-agent sessions one by one, re-checking each against fresh server state.
   * Each candidate is pinned to the session id it had when confirmed: a key now held by another
   * session (or a candidate without an id) is reported and never deleted.
   */
  const pruneSubagents = async (sessions: Parameters<NonNullable<SidebarOptions["onPruneSubagents"]>>[0]): Promise<void> => {
    requireAdmin();
    const failures: string[] = [];
    let deleted = 0;
    for (const candidate of sessions) {
      if (lifecycle.disposed) break;
      const expectedSessionId = candidate.sessionId;
      if (!expectedSessionId) {
        failures.push(`${candidate.title}: ${t("tasks.pruneMissingIdentity")}`);
        continue;
      }
      if (!isPrunableSession(candidate) || pending.has(sessionOperationKey(candidate))) {
        failures.push(`${candidate.title}: no disponible para eliminar`);
        continue;
      }
      // Reserve the same per-session key used by individual actions.
      pending.set(sessionOperationKey(candidate), Promise.resolve());
      publish();
      try {
        const fresh = await host.request<{ sessions: ControlUiSession[] }>("sessions.list", {
          ...sessionQuery(PAGE_SIZE, true, candidate.agentId), search: candidate.key,
        });
        const row = fresh.sessions.find(session => sessionIdentity(session) === sessionIdentity(candidate));
        if (row && row.sessionId !== expectedSessionId) throw new Error(t("tasks.pruneReplaced"));
        if (!row || !isPrunableSession({ ...row, originKind: detectSessionOrigin(row).kind }) ||
            !row.sessionId || typeof row.updatedAt !== "number") {
          throw new Error("state changed or could not be safely verified; nothing was deleted");
        }
        if (lifecycle.disposed) break;
        await host.request("sessions.delete", {
          key: row.key, agentId: row.agentId, deleteTranscript: true,
          expectedSessionId, expectedSessionUpdatedAt: row.updatedAt,
        });
        if (!lifecycle.disposed) feed.forgetDeleted(row);
        deleted++;
      } catch (error) { failures.push(`${candidate.title}: ${errorMessage(error)}`); }
      finally { pending.delete(sessionOperationKey(candidate)); }
    }
    if (failures.length) throw new Error(`${deleted} eliminadas; ${failures.length} no eliminadas. ${failures.join("; ")}`);
  };

  return {
    hostComponents: host.components,
    basePath: host.basePath,
    locale: host.locale,
    onSelectSession: session => {
      // Open the exact destination once. Selecting the agent first can navigate
      // through its main session and trigger redundant chat/roster work.
      host.sessions.open({ sessionKey: session.key, agentId: session.agentId });
    },
    onOpenNewSessionPage: (agentId: string, openInNewTab = false) => {
      // Same-origin path relative to the host's base path: no hardcoded deployment origin.
      const cleanBase = (host.basePath || "").replace(/\/$/, "");
      const targetUrl = `${cleanBase}/new?agent=${encodeURIComponent(agentId)}`;
      if (openInNewTab) {
        if (typeof window !== "undefined" && window.open) {
          window.open(targetUrl, "_blank", "noopener,noreferrer");
          return;
        }
      }
      // navigation.openPage is plugin-scoped; /new belongs to the native app.
      if (typeof window !== "undefined" && window.location) {
        window.location.href = targetUrl;
      }
    },
    onSelectAgentFilter: (agentId: string | null) => feed.setAgentFilter(agentId),
    onCreateSession: (agentId, projectId, projectName) => perform(`create:${agentId}:${projectId || ""}`, async () => {
      if (projectId && !catalog.projects.some(project => project.id === projectId)) throw new Error("The project is no longer registered; refresh the list.");
      const name = formatAgentName(agentId, buildKnownAgentsMap(host.agents.rows));
      const result = await host.request<CreateResult>("sessions.create", {
        // displayName is a presentation title; label would claim a unique name ("label already in use").
        agentId, displayName: projectName ? `${projectName} - ${name}` : `New session ${name}`,
        ...(projectId ? { projectId } : {}), idempotencyKey: crypto.randomUUID(),
      });
      if (!result.ok || !result.key) throw new Error("The server did not confirm session creation.");
      if (!lifecycle.disposed) host.sessions.open({ sessionKey: result.key, agentId });
    }),
    onRefresh: () => perform("refresh", async () => {
      const results = await Promise.allSettled([
        feed.refreshSubscription(),
        host.agents.refresh(),
        catalog.fetchProjects(true),
        catalog.fetchAliases(),
        feed.fetch(feed.agentFilter, true),
      ]);
      const failures = results.flatMap(result => result.status === "rejected" ? [errorMessage(result.reason)] : []);
      if (failures.length) throw new Error(failures.join(". "));
    }, false),
    onLoadMore: () => perform("load-more", () => feed.loadMore(), false),
    onSwitchToNative: () => showNative(),
    onShowArchivedChange: show => {
      prefs.showArchived = show;
      saveShowArchived(show);
      feed.start();
    },
    onDeleteSession: session => perform(sessionOperationKey(session), async () => {
      requireAdmin();
      // Fail closed: without the confirmed row's id the gateway could delete whichever session now
      // holds this key. Never fall back to an unguarded delete.
      const expectedSessionId = session.sessionId;
      if (!expectedSessionId) throw new Error(t("session.deleteMissingIdentity"));
      await host.request("sessions.delete", { key: session.key, agentId: session.agentId, deleteTranscript: true, expectedSessionId });
      if (!lifecycle.disposed) feed.forgetDeleted(session);
    }),
    onRenameSession: (session, label) => perform(sessionOperationKey(session), async () => {
      await host.request("sessions.patch", { key: session.key, agentId: session.agentId, label });
    }),
    onSetSessionColor: (session, color) => perform(sessionOperationKey(session), async () => {
      await host.request("sessions.patch", { key: session.key, agentId: session.agentId, color });
    }),
    onTogglePin: session => perform(sessionOperationKey(session), async () => {
      await host.request("sessions.patch", { key: session.key, agentId: session.agentId, pinned: !session.pinned });
    }),
    onPruneSubagents: sessions => perform("prune", () => pruneSubagents(sessions)),
    onRegisterProject: project => perform(`project:${project.id || project.path}`, async () => {
      requireAdmin();
      const normPath = project.path.trim().replace(/\/+$/, "");
      const existing = project.id
        ? catalog.projects.find(p => p.id === project.id)
        : catalog.projects.find(p => p.repoRoot && p.repoRoot.trim().replace(/\/+$/, "") === normPath);
      if (existing) {
        const samePath = (existing.repoRoot || "").trim().replace(/\/+$/, "") === normPath;
        if (samePath && existing.displayName === project.name.trim()) return;
        throw new Error(t("project.editUnsupported"));
      }
      await host.request("projects.register", { path: project.path, name: project.name });
      await catalog.fetchProjects();
    }),
    onRemoveProject: projectId => perform(`project:${projectId}`, async () => {
      requireAdmin();
      await host.request("projects.remove", { id: projectId });
      await catalog.fetchProjects();
    }),
  };
}
