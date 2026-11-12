import type { ControlUiHost } from "openclaw/plugin-sdk/control-ui";
import { isDead, type Lifecycle } from "../lifecycle.ts";
import type { RegisteredProject } from "../model/types.ts";
import { PROJECT_ALIASES_METHOD, parseProjectAliases, type ProjectAliases } from "../project-aliases.ts";

// projects.list can still fail transiently for callers with an authenticated profile (observed on
// 2026.11.2). Only these two messages are retried, at most twice more: 250 ms, then 750 ms.
const PROJECT_RETRY_DELAYS_MS = [250, 750] as const;
const TRANSIENT_PROJECT_ERROR = /Session projection changed while preparing the listing|Project access changed while preparing the listing/;
const isTransientProjectError = (error: unknown) => TRANSIENT_PROJECT_ERROR.test(error instanceof Error ? error.message : String(error));

/** Registered projects (projects.list) and temporary display aliases, scoped to the connection authority. */
export interface Catalog {
  readonly projects: RegisteredProject[];
  readonly projectError: string | null;
  readonly aliases: ProjectAliases;
  readonly aliasError: string | null;
  /** Loads whatever is still missing. */
  ensure(): void;
  fetchProjects(): Promise<void>;
  fetchAliases(): Promise<void>;
  /** Invalidates in-flight requests and pending retries. */
  stop(): void;
}

export function createCatalog(host: ControlUiHost, lifecycle: Lifecycle, publish: () => void): Catalog {
  const dead = () => isDead(lifecycle);
  let projects: RegisteredProject[] = [];
  let projectRequest: Promise<void> | null = null;
  let projectError: string | null = null;
  let projectEpoch = 0;
  let projectAuthority = "";
  let projectsReady = false;
  let projectAliases: ProjectAliases = {};
  let aliasRequest: Promise<void> | null = null;
  let aliasesReady = false;
  let aliasError: string | null = null;

  // The SDK exposes request/connection, not a host.projects catalog. Activation
  // can precede connection readiness; a one-shot load leaves fallback IDs forever.
  // Scope cache and in-flight work to the authority fields actually exposed by
  // apiVersion 1. Reconnects invalidate even if permissions ultimately stay equal.
  const syncProjectAuthority = () => {
    const c = host.connection;
    const authority = JSON.stringify([c.connected, c.canRead, c.canWrite, c.canGrant, c.canAdmin]);
    if (authority === projectAuthority) return false;
    projectAuthority = authority;
    projectEpoch++;
    projectRequest = null;
    projects = [];
    projectsReady = false;
    projectError = null;
    projectAliases = {};
    aliasRequest = null;
    aliasesReady = false;
    aliasError = null;
    return true;
  };

  // TEMPORARY: same authority epoch as projects.list, never a registry.
  const fetchAliases = (): Promise<void> => {
    if (dead()) return Promise.resolve();
    syncProjectAuthority();
    if (!host.connection.connected || !host.connection.canRead) return Promise.resolve();
    if (aliasRequest) return aliasRequest;
    const epoch = projectEpoch;
    const task = Promise.resolve().then(() => {
      if (dead()) return null;
      syncProjectAuthority();
      if (epoch !== projectEpoch) return null;
      return host.request<{ projectAliases: unknown }>(PROJECT_ALIASES_METHOD);
    }).then(result => {
      if (dead()) return;
      syncProjectAuthority();
      if (epoch !== projectEpoch) return;
      if (!result || Object.keys(result).some(key => key !== "projectAliases")) throw new Error("Invalid alias response");
      projectAliases = parseProjectAliases(result.projectAliases);
      aliasesReady = true;
      aliasError = null;
      publish();
    }).catch(() => {
      if (dead()) return;
      syncProjectAuthority();
      if (epoch !== projectEpoch) return;
      projectAliases = {};
      aliasesReady = false;
      aliasError = "Respaldo temporal de nombres no disponible (project-sidebar.projectAliases).";
      publish();
    }).finally(() => { if (aliasRequest === task) aliasRequest = null; });
    aliasRequest = task;
    return task;
  };

  // Cancellable delay for the bounded projects.list retry; stop() settles every one with false.
  const retryWaits = new Set<{ timer: ReturnType<typeof setTimeout>; settle: (ok: boolean) => void }>();
  const wait = (ms: number) => new Promise<boolean>(resolve => {
    const entry = { timer: setTimeout(() => { retryWaits.delete(entry); resolve(true); }, ms), settle: resolve };
    retryWaits.add(entry);
  });

  const requestProjects = async (epoch: number): Promise<{ projects: RegisteredProject[] } | null> => {
    for (let attempt = 0; ; attempt++) {
      try { return await host.request<{ projects: RegisteredProject[] }>("projects.list"); }
      catch (error) {
        if (!isTransientProjectError(error) || attempt >= PROJECT_RETRY_DELAYS_MS.length) throw error;
        if (!(await wait(PROJECT_RETRY_DELAYS_MS[attempt]!))) return null;
        syncProjectAuthority();
        if (dead() || epoch !== projectEpoch) return null;
      }
    }
  };

  const isValidProjectList = (result: { projects: RegisteredProject[] } | null): result is { projects: RegisteredProject[] } =>
    Boolean(result) && Array.isArray(result!.projects) && !result!.projects.some(project =>
      !project || typeof project.id !== "string" || !project.id.trim() ||
      typeof project.displayName !== "string" ||
      (project.repoRoot !== undefined && typeof project.repoRoot !== "string"));

  const fetchProjects = (): Promise<void> => {
    if (dead()) return Promise.resolve();
    syncProjectAuthority();
    if (!host.connection.connected || !host.connection.canRead) return Promise.resolve();
    if (projectRequest) return projectRequest;
    const epoch = projectEpoch;
    const task = Promise.resolve().then(() => {
      // Disposal or a reconnect can happen before this microtask runs.
      if (dead()) return null;
      syncProjectAuthority();
      if (epoch !== projectEpoch) return null;
      return requestProjects(epoch);
    })
      .then(result => {
        if (dead()) return;
        syncProjectAuthority();
        if (epoch !== projectEpoch) return;
        if (!isValidProjectList(result)) throw new Error("projects.list: invalid response");
        // Labels are useful even when operator.read omits filesystem roots.
        projects = result.projects;
        projectsReady = true;
        projectError = null;
        publish();
      }).catch(() => {
        if (dead()) return;
        syncProjectAuthority();
        if (epoch !== projectEpoch) return;
        projectsReady = false;
        // Deliberately do not echo transport errors: they may contain paths or
        // credentials. Keep a controlled, actionable diagnostic until recovery.
        projectError = "Could not load projects (projects.list). Will retry on reconnect or refresh.";
        publish();
        throw new Error(projectError);
      }).finally(() => { if (projectRequest === task) projectRequest = null; });
    projectRequest = task;
    return task;
  };

  return {
    get projects() { return projects; },
    get projectError() { return projectError; },
    get aliases() { return projectAliases; },
    get aliasError() { return aliasError; },
    ensure() {
      if (dead()) return;
      syncProjectAuthority();
      if (!projectsReady && !projectRequest) void fetchProjects().catch(() => {});
      if (!aliasesReady && !aliasRequest) void fetchAliases();
    },
    fetchProjects,
    fetchAliases,
    stop() {
      projectEpoch++;
      projectRequest = null;
      aliasRequest = null;
      for (const entry of retryWaits) { clearTimeout(entry.timer); entry.settle(false); }
      retryWaits.clear();
    },
  };
}
