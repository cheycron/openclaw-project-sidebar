import type { ControlUiSession, ControlUiAgent } from "openclaw/plugin-sdk/control-ui";

export type SessionOriginKind = "direct" | "channel" | "subagent" | "cron" | "system";

export interface SessionItem {
  key: string;
  agentId: string;
  /**
   * Server session id of the row this item was built from. Destructive actions send it as
   * `expectedSessionId`, so a key reused by another session after confirmation is never deleted.
   */
  sessionId?: string;
  agentName: string;
  title: string;
  color?: string;
  status?: string;
  hasActiveRun?: boolean;
  unread?: boolean;
  pinned?: boolean;
  /** Archived rows are shown dimmed on request and never count as active, unread or attention. */
  archived?: boolean;
  /** Wake time (epoch ms) of a snooze that was still pending when the item was built. */
  snoozedUntil?: number;
  isDirect: boolean;
  originKind: SessionOriginKind;
  originLabel: string;
  lastActivityAt: number;
  timeAgo: string;
  avatarUrl?: string;
  emoji?: string;
  theme?: string;
  lastMessageSnippet?: string;
  parentSessionKey?: string;
  parentSessionIdentity?: string;
  children: SessionItem[];
  hasActiveChildRun?: boolean;
  activeChildrenCount?: number;
  depth: number;
}

export interface AgentNode {
  agentId: string;
  name: string;
  avatarUrl?: string;
  emoji?: string;
  theme?: string;
  activeCount: number;
  totalCount: number;
  directCount: number;
  internalCount: number;
  sessions: SessionItem[];
}

export interface ProjectNode {
  registeredProjectId?: string;
  repoRoot?: string;
  id: string;
  name: string;
  isAgentWorkspace: boolean;
  agentId?: string;
  avatarUrl?: string;
  emoji?: string;
  theme?: string;
  totalSessions: number;
  activeSessions: number;
  unreadSessions: number;
  directSessions: number;
  internalSessions: number;
  sessions: SessionItem[];
  allSessions: SessionItem[];
  agents: Map<string, AgentNode>;
}

export type FilterStatus = "all" | "direct" | "active" | "older" | "internal" | "unread";

export interface SidebarFilterState {
  searchQuery: string;
  statusFilter: FilterStatus;
}

export type KnownAgentsMap = ReadonlyMap<string, ControlUiAgent>;

export interface RegisteredProject {
  id: string;
  displayName: string;
  repoRoot?: string;
  source?: string;
  agentId?: string;
}

export interface BoardGetParams {
  sessionKey: string;
  agentId?: string;
}
