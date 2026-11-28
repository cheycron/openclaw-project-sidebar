import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";

/**
 * Projects only the model inputs that affect what is drawn: token/usage/transport changes do
 * not invalidate the view. Snooze expiry emits no event, so `now` is compared on every attempt.
 */
export function visualSessionProjection(sessions: readonly ControlUiSession[], now: number, searching: boolean): unknown[] {
  return sessions.map(session => {
    const s = session as any;
    return [s.archived, typeof s.snoozedUntil === "number" && s.snoozedUntil > now ? s.snoozedUntil : null,
      s.key, s.agentId, s.label, s.derivedTitle, s.displayName, s.color, s.status,
      s.hasActiveRun, s.unread, s.pinned, s.projectId, s.worktree?.repoRoot, s.repository?.url,
      s.sessionRoot, s.spawnedCwd, s.workspaceDir, s.id, s.sessionId,
      s.createdVia, s.spawnedBy, s.parentSessionKey, s.parentSessionId, s.subagentRole, s.spawnDepth,
      s.isBackground, s.createdActor?.type, s.lastActivityAt, s.updatedAt,
      searching ? [s.lastMessagePreview, s.lastMessage, s.lastMessageText] : null];
  });
}
