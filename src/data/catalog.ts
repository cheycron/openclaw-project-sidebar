import type { ControlUiHost } from "openclaw/plugin-sdk/control-ui";
import { isDead, type Lifecycle } from "../lifecycle.ts";
import type { RegisteredProject } from "../model/types.ts";
import { PROJECT_ALIASES_METHOD, parseProjectAliases, type ProjectAliases } from "../project-aliases.ts";

// projects.list can fail transiently while the gateway republishes its session projection or access.
// Since 2026.11.10 the gateway retries internally and marks the exhausted race as UNAVAILABLE with
// `retryable: true` (and possibly `retryAfterMs`); that structured metadata decides, but only for UNAVAILABLE or
// code-less errors: every other gateway code is terminal even if flagged retryable. Older gateways send
// the same race as UNAVAILABLE without the flag (their clients surface `retryable: false`), so only for
// UNAVAILABLE (or code-less) errors that are not flagged retryable do the two historical messages still
// count. Any other gateway code is terminal. At most two more attempts: 250 ms, then 750 ms (or the
// gateway's hint, capped), cancellable by stop() or an authority change.
const PROJECT_RETRY_DELAYS_MS = [250, 750] as const;
const MAX_RETRY_AFTER_MS = 5000;
const LEGACY_TRANSIENT_PROJECT_ERROR = /Session projection changed while preparing the listing|Project access changed while preparing the listing/;
const SAFE_CODE = /^[A-Z][A-Z0-9_]{0,39}$/;

interface GatewayErrorFields { code?: unknown; gatewayCode?: unknown; retryable?: unknown; retryAfterMs?: unknown; message?: unknown }

/** The gateway error code when it is a plain enum-like value; never echoes free text. */
export function gatewayErrorCode(error: unknown): string | null {
  const fields = (error && typeof error === "object" ? error : {}) as GatewayErrorFields;
  const code = fields.gatewayCode ?? fields.code;
  return typeof code === "string" && SAFE_CODE.test(code) ? code : null;
}

/** "retry" with an optional delay hint, or "terminal". */
export function classifyProjectError(error: unknown): { retry: boolean; retryAfterMs?: number } {
  const fields = (error && typeof error === "object" ? error : {}) as GatewayErrorFields;
  const retryAfterMs = typeof fields.retryAfterMs === "number" && Number.isFinite(fields.retryAfterMs) && fields.retryAfterMs >= 0
    ? Math.min(fields.retryAfterMs, MAX_RETRY_AFTER_MS) : undefined;
  const code = fields.gatewayCode ?? fields.code;
  // The code decides first: FORBIDDEN, INVALID_REQUEST, ... are terminal even if flagged retryable.
  if (code !== undefined && code !== "UNAVAILABLE") return { retry: false };
  if (fields.retryable === true) return { retry: true, retryAfterMs };
  const message = error instanceof Error ? error.message : typeof fields.message === "string" ? fields.message : String(error);
  return { retry: LEGACY_TRANSIENT_PROJECT_ERROR.test(message) };
}

/** Registered projects (projects.list) and temporary display aliases, scoped to the connection authority. */
export interface Catalog {
  readonly projects: RegisteredProject[];
  readonly projectError: string | null;
  /** Gateway code of a terminal projects.list failure, or null. */
  readonly projectErrorCode: string | null;
  readonly aliases: ProjectAliases;
  readonly aliasError: string | null;
  /** Loads whatever is still missing. */
  ensure(): void;
  /** `manual` also re-asks after a terminal error (automatic triggers do not). */
  fetchProjects(manual?: boolean): Promise<void>;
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
  let projectTerminal = false;
  let projectErrorCode: string | null = null;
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
    projectTerminal = false;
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
        const { retry, retryAfterMs } = classifyProjectError(error);
        if (!retry || attempt >= PROJECT_RETRY_DELAYS_MS.length) throw error;
        if (!(await wait(Math.max(PROJECT_RETRY_DELAYS_MS[attempt]!, retryAfterMs ?? 0)))) return null;
        syncProjectAuthority();
        if (dead() || epoch !== projectEpoch || !host.connection.connected || !host.connection.canRead) return null;
      }
    }
  };

  const isValidProjectList = (result: { projects: RegisteredProject[] } | null): result is { projects: RegisteredProject[] } =>
    Boolean(result) && Array.isArray(result!.projects) && !result!.projects.some(project =>
      !project || typeof project.id !== "string" || !project.id.trim() ||
      typeof project.displayName !== "string" ||
      (project.repoRoot !== undefined && typeof project.repoRoot !== "string"));

  const fetchProjects = (manual = false): Promise<void> => {
    if (dead()) return Promise.resolve();
    syncProjectAuthority();
    if (!host.connection.connected || !host.connection.canRead) return Promise.resolve();
    if (projectTerminal && !manual) return Promise.resolve();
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
        projectTerminal = false;
        projectError = null;
        publish();
      }).catch((error: unknown) => {
        if (dead()) return;
        syncProjectAuthority();
        if (epoch !== projectEpoch) return;
        projectsReady = false;
        // Deliberately do not echo transport errors: they may contain paths or
        // credentials. Keep a controlled, actionable diagnostic until recovery.
        // Only a validated gateway code is shown; a terminal code is not re-requested automatically
        // within this authority (manual refresh still asks again).
        const code = gatewayErrorCode(error);
        projectErrorCode = code;
        projectTerminal = code !== null && !classifyProjectError(error).retry && code !== "UNAVAILABLE";
        projectError = projectTerminal
          ? `Could not load projects (projects.list: ${code}). Use refresh after fixing access.`
          : "Could not load projects (projects.list). Will retry on reconnect or refresh.";
        publish();
        throw new Error(projectError);
      }).finally(() => { if (projectRequest === task) projectRequest = null; });
    projectRequest = task;
    return task;
  };

  return {
    get projects() { return projects; },
    get projectError() { return projectError; },
    get projectErrorCode() { return projectTerminal ? projectErrorCode : null; },
    get aliases() { return projectAliases; },
    get aliasError() { return aliasError; },
    ensure() {
      if (dead()) return;
      syncProjectAuthority();
      if (!projectsReady && !projectRequest && !projectTerminal) void fetchProjects().catch(() => {});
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
