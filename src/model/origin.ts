import { type SessionOriginKind } from "./types.ts";
import { type ControlUiSession } from "openclaw/plugin-sdk/control-ui";

/** The Gateway can link a direct dashboard session to its agent's main session for navigation. */
export function hasOperatorNavigationParent(session: ControlUiSession): boolean {
  return session.createdVia === "operator" && session.createdActor?.type === "human" &&
    session.spawnDepth === 0 && Boolean(session.agentId) &&
    session.parentSessionKey === `agent:${session.agentId}:main` &&
    !session.parentSessionId && !session.spawnedBy && !session.subagentRole && !session.isBackground;
}

/**
 * Categorize if a session was created directly by the human operator,
 * or internally by system/cron/delegation/subagent.
 */
export function detectSessionOrigin(session: ControlUiSession): {
  isDirect: boolean;
  kind: SessionOriginKind;
  label: string;
} {
  // Explicit cron/system provenance must not become prunable through parent metadata.
  if (session.createdVia === "cron") return { isDirect: false, kind: "cron", label: "Cron" };
  if (session.createdVia === "internal") return { isDirect: false, kind: "system", label: "System" };
  if (hasOperatorNavigationParent(session)) return { isDirect: true, kind: "direct", label: "Direct" };
  if (session.spawnedBy || session.parentSessionKey || session.parentSessionId || session.subagentRole || session.createdVia === "spawn") {
    return { isDirect: false, kind: "subagent", label: "Subagent" };
  }
  if (session.isBackground) return { isDirect: false, kind: "system", label: "System" };

  // 4. Channel message (WhatsApp, Telegram, etc.)
  if (session.createdVia === "channel") {
    return {
      isDirect: true,
      kind: "channel",
      label: "Channel",
    };
  }

  // 5. Actor identity inspection
  if (session.createdActor?.type === "agent") {
    return {
      isDirect: false,
      kind: "subagent",
      label: "Agent",
    };
  }

  if (session.createdActor?.type === "system") {
    return {
      isDirect: false,
      kind: "system",
      label: "System",
    };
  }

  // 6. Direct operator chat (default)
  return {
    isDirect: true,
    kind: "direct",
    label: "Direct",
  };
}
