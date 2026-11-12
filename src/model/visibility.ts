import { normalizeTimestamp } from "./format.ts";
import { sessionIdentity } from "./identity.ts";
import { type SessionItem } from "./types.ts";
import { type ControlUiSession } from "openclaw/plugin-sdk/control-ui";

/** Wake time of a snooze still pending at `now`. The gateway never clears expired fields. */
export function activeSnoozeUntil(session: { snoozedUntil?: unknown }, now: number = Date.now()): number | undefined {
  const until = session.snoozedUntil;
  return typeof until === "number" && Number.isFinite(until) && until > now ? until : undefined;
}

export interface SessionVisibilityOptions {
  /** "Show archived" filter: reveals archived and snoozed rows, dimmed. */
  showArchived?: boolean;
  /** The open conversation keeps its row even when archived or snoozed, like the native list. */
  selectedIdentity?: string;
  now?: number;
}

/** True for rows the native Active view hides: archived, or snoozed until a future wake time. */
export function isSessionDormant(session: { archived?: unknown; snoozedUntil?: unknown }, now: number = Date.now()): boolean {
  return Boolean(session.archived) || activeSnoozeUntil(session, now) !== undefined;
}

export function isSessionHidden(session: ControlUiSession, options: SessionVisibilityOptions = {}): boolean {
  if (options.showArchived || !isSessionDormant(session, options.now)) return false;
  return !options.selectedIdentity || sessionIdentity(session) !== options.selectedIdentity;
}

export function isSessionActive(session: ControlUiSession | SessionItem): boolean {
  // Archived and snoozed rows are never "active", whatever the gateway still reports for them.
  if (isSessionDormant(session as { archived?: unknown; snoozedUntil?: unknown })) return false;
  return Boolean(
    session.hasActiveRun ||
    session.status === "running" ||
    session.status === "queued" ||
    Boolean((session as SessionItem).hasActiveChildRun)
  );
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function isSessionOlder(session: ControlUiSession | SessionItem, nowMs: number = Date.now()): boolean {
  if (isSessionActive(session)) return false;
  const lastActivity = normalizeTimestamp(
    (session as SessionItem).lastActivityAt ||
    (session as ControlUiSession).lastActivityAt ||
    (typeof (session as any).updatedAt === "number" ? (session as any).updatedAt : 0)
  );
  const isOld = !lastActivity || (nowMs - lastActivity >= ONE_DAY_MS);
  const isFailedOrStopped = (session as any).status === "failed";
  return isOld || isFailedOrStopped;
}

export function isPrunableSession(session: { originKind?: string; status?: string; hasActiveRun?: boolean }): boolean {
  return session.originKind === "subagent" && !session.hasActiveRun &&
    ["done", "failed", "killed", "timeout"].includes(session.status || "");
}
