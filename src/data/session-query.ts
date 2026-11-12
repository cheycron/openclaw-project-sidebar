import type { ControlUiSessionListQuery } from "openclaw/plugin-sdk/control-ui";

// excludeDock: the observer omits dock conversations by default, a direct sessions.list does not.
// Archived rows are requested only on demand; snoozed rows are never filtered by the gateway.
export const sessionQuery = (limit: number, showArchived: boolean, agentId?: string | null): ControlUiSessionListQuery => ({
  includeGlobal: true, includeUnknown: true, includeDerivedTitles: true, includeLastMessage: true, excludeDock: true,
  archived: showArchived ? "all" : false, limit, ...(agentId ? { agentId } : {}),
});
