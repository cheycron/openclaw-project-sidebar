import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { formatAgentName, formatRelativeTime, getSessionTitle, normalizeTimestamp } from "./format.ts";
import { sessionIdentity } from "./identity.ts";
import { detectSessionOrigin } from "./origin.ts";
import type { KnownAgentsMap, SessionItem } from "./types.ts";
import { activeSnoozeUntil } from "./visibility.ts";

function avatarForAgent(agentId: string, agent: ReturnType<NonNullable<KnownAgentsMap>["get"]>): string | undefined {
  if (agent?.identity?.avatarUrl) return agent.identity.avatarUrl;
  if (agent?.identity?.avatar) {
    const avatar = agent.identity.avatar;
    const remote = avatar.startsWith("http://") || avatar.startsWith("https://") || avatar.startsWith("data:");
    return remote ? avatar : `/avatar/${encodeURIComponent(agentId)}`;
  }
  if (agentId && agentId !== "default") return `/avatar/${encodeURIComponent(agentId)}`;
  return undefined;
}

/** Text of the last message, whichever shape the host reports it in. */
function lastMessageText(session: ControlUiSession): string {
  const loose = session as any;
  const lastMsg = loose.lastMessage;
  if (typeof session.lastMessagePreview === "string") return session.lastMessagePreview;
  if (typeof lastMsg === "string") return lastMsg;
  if (lastMsg && typeof lastMsg.text === "string") return lastMsg.text;
  if (lastMsg && typeof lastMsg.content === "string") return lastMsg.content;
  if (typeof loose.lastMessageText === "string") return loose.lastMessageText;
  return "";
}

/** A short excerpt around the first match of `query`, or undefined when it does not match. */
function matchSnippet(text: string, query: string): string | undefined {
  if (!query || !text.toLowerCase().includes(query)) return undefined;
  const idx = text.toLowerCase().indexOf(query);
  const start = Math.max(0, idx - 20);
  const end = Math.min(text.length, idx + query.length + 35);
  let snippet = text.slice(start, end).trim().replace(/\s+/g, " ");
  if (start > 0) snippet = `…${snippet}`;
  if (end < text.length) snippet = `${snippet}…`;
  return snippet;
}

export interface SessionItemInput {
  session: ControlUiSession;
  parent: ControlUiSession | undefined;
  /** Lower-cased search text; enables the last-message snippet. */
  query: string;
  knownAgents?: KnownAgentsMap;
  now: number;
}

/** Builds the view model of one session; the tree links (children, depth) are filled in later. */
export function buildSessionItem({ session, parent, query, knownAgents, now }: SessionItemInput): SessionItem {
  const archived = Boolean(session.archived);
  const snoozedUntil = activeSnoozeUntil(session, now);
  // Archived and snoozed rows contribute neither activity, unread nor attention (failed status
  // included): they are dimmed history until they wake or are restored.
  const dormant = archived || snoozedUntil !== undefined;
  const { isDirect, kind: originKind, label: originLabel } = detectSessionOrigin(session);
  const agentId = session.agentId || "default";
  const agent = knownAgents?.get(agentId);
  const lastActivityAt = normalizeTimestamp(session.lastActivityAt || (typeof session.updatedAt === "number" ? session.updatedAt : 0));

  const sessionId = typeof session.sessionId === "string" && session.sessionId.trim() ? session.sessionId : undefined;

  return {
    key: session.key,
    agentId,
    ...(sessionId ? { sessionId } : {}),
    agentName: formatAgentName(agentId, knownAgents),
    title: getSessionTitle(session),
    color: session.color,
    status: dormant ? undefined : session.status,
    hasActiveRun: dormant ? false : session.hasActiveRun,
    unread: Boolean(session.unread) && !dormant,
    pinned: session.pinned,
    ...(archived ? { archived: true } : {}),
    ...(snoozedUntil !== undefined ? { snoozedUntil } : {}),
    isDirect,
    originKind,
    originLabel,
    lastActivityAt,
    timeAgo: formatRelativeTime(lastActivityAt),
    avatarUrl: avatarForAgent(agentId, agent),
    emoji: agent?.identity?.emoji,
    theme: agent?.identity?.theme,
    lastMessageSnippet: matchSnippet(lastMessageText(session), query),
    parentSessionKey: parent?.key,
    parentSessionIdentity: parent ? sessionIdentity(parent) : undefined,
    children: [],
    hasActiveChildRun: false,
    activeChildrenCount: 0,
    depth: 0,
  };
}
