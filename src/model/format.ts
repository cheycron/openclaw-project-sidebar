import { type KnownAgentsMap } from "./types.ts";
import { type ControlUiSession } from "openclaw/plugin-sdk/control-ui";

/**
 * Format timestamp to a short human-readable relative time.
 */
export function formatRelativeTime(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return "";
  const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
  const diff = Date.now() - ms;
  if (diff < 0) return "now";

  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;

  const date = new Date(ms);
  return `${date.getDate()} ${date.toLocaleDateString("en-US", { month: "short" }).replace(".", "")}`;
}

export function getSessionTitle(session: ControlUiSession): string {
  const label = session.label?.trim();
  if (label) return label;
  const derived = session.derivedTitle?.trim();
  if (derived) return derived;
  const display = session.displayName?.trim();
  if (display) return display;
  return session.key.length > 24
    ? `${session.key.slice(0, 10)}…${session.key.slice(-6)}`
    : session.key;
}

export function formatAgentName(agentId: string, knownAgents?: KnownAgentsMap): string {
  if (knownAgents) {
    const agent = knownAgents.get(agentId) || knownAgents.get(agentId.toLowerCase());
    const raw = agent?.name?.trim() || agent?.identity?.name?.trim();
    if (raw) {
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }
  }
  if (!agentId || agentId === "default") return "General";
  return agentId.charAt(0).toUpperCase() + agentId.slice(1);
}

export function normalizeTimestamp(value: number): number {
  return Number.isFinite(value) && value > 0 ? (value < 1e11 ? value * 1000 : value) : 0;
}
