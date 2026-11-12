import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { KnownAgentsMap } from "../../model/types.ts";
import { formatAgentName } from "../../model/format.ts";
import { getAgentRole } from "../../model/agent-descriptions.ts";
import { isSessionActive } from "../../model/visibility.ts";

export interface RailAgent {
  id: string;
  name: string;
  avatarUrl?: string;
  emoji?: string;
  theme?: string;
  role?: string;
  activeCount: number;
  totalCount: number;
}

function hostAvatarUrl(basePath: string | undefined, agentId: string): string {
  return `${(basePath || "/").replace(/\/$/, "")}/avatar/${encodeURIComponent(agentId)}`;
}

/**
 * Agents shown in the rail: every host-registered agent plus any agent that owns a visible
 * session, with live active/total counts, sorted by display name.
 */
export function collectRailAgents(
  knownAgents: KnownAgentsMap | undefined,
  visibleSessions: readonly ControlUiSession[],
  basePath: string | undefined,
): RailAgent[] {
  const agents = new Map<string, RailAgent>();

  if (knownAgents) {
    for (const [id, agent] of knownAgents.entries()) {
      let avatarUrl: string | undefined;
      const identity = agent?.identity;
      if (identity?.avatarUrl) {
        avatarUrl = identity.avatarUrl;
      } else if (identity?.avatar) {
        avatarUrl = /^(https?:\/\/|data:)/.test(identity.avatar) ? identity.avatar : hostAvatarUrl(basePath, id);
      } else if (id && id !== "default") {
        avatarUrl = hostAvatarUrl(basePath, id);
      }
      agents.set(id, {
        id,
        name: formatAgentName(id, knownAgents),
        avatarUrl,
        emoji: identity?.emoji,
        theme: identity?.theme,
        role: getAgentRole((agent as typeof agent & { description?: string }).description),
        activeCount: 0,
        totalCount: 0,
      });
    }
  }

  for (const session of visibleSessions) {
    const agentId = session.agentId || "default";
    let entry = agents.get(agentId);
    if (!entry) {
      entry = {
        id: agentId,
        name: formatAgentName(agentId, knownAgents),
        avatarUrl: agentId !== "default" ? hostAvatarUrl(basePath, agentId) : undefined,
        activeCount: 0,
        totalCount: 0,
      };
      agents.set(agentId, entry);
    }
    entry.totalCount++;
    if (isSessionActive(session)) entry.activeCount++;
  }

  return Array.from(agents.values())
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}
