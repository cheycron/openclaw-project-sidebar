import type { TranslationKey } from "../i18n.ts";

/**
 * Agent roles and descriptions come only from the metadata the host exposes for each agent
 * ("Role — Specialty"). The plugin ships no catalog of agents; without metadata there is no role.
 */

export function getAgentRole(description?: string): string | undefined {
  return parseAgentDescription(description).role;
}

/**
 * Returns the trimmed host-provided description of an agent, if any.
 */
export function getAgentDescription(customDesc?: string): string | undefined {
  return customDesc && customDesc.trim() ? customDesc.trim() : undefined;
}

/**
 * Parsed role and specialty from an agent description.
 */
export interface AgentParsedDescription {
  role?: string;
  specialty?: string;
}

/**
 * Splits a raw description "Role — Specialty" into distinct role and specialty parts.
 */
export function parseAgentDescription(rawDescription?: string): AgentParsedDescription {
  if (!rawDescription || !rawDescription.trim()) return {};
  const trimmed = rawDescription.trim();
  const sepIdx = trimmed.indexOf(" — ");
  if (sepIdx !== -1) {
    return {
      role: trimmed.slice(0, sepIdx).trim(),
      specialty: trimmed.slice(sepIdx + 3).trim(),
    };
  }
  return {
    role: trimmed,
  };
}

/**
 * Options for formatting an agent's hover tooltip.
 */
export interface FormatAgentTooltipOptions {
  agentName: string;
  agentId: string;
  activeCount?: number;
  isSelected?: boolean;
  customDescription?: string;
  t?: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

/**
 * Builds a clean tooltip with only agent name and role, without extra metadata.
 */
export function formatAgentTooltip(options: FormatAgentTooltipOptions): string {
  const { agentName, customDescription } = options;
  const rawDesc = getAgentDescription(customDescription);
  const parsed = parseAgentDescription(rawDesc);

  if (parsed.role) {
    return `${agentName}\n${parsed.role}`;
  }
  return agentName;
}

