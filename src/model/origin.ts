import { type SessionOriginKind } from "./types.ts";
import { type ControlUiSession } from "openclaw/plugin-sdk/control-ui";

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
