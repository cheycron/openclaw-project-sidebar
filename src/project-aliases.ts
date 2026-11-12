/** TEMPORARY until authenticated projects.list is stable in OpenClaw.
 * Observed on Gateway 2026.10.5 and still on 2026.11.2 (control-ui retries it twice, see control-ui.ts):
 * UNAVAILABLE: Session projection changed while preparing the listing. Retry the request.
 * UNAVAILABLE: Project access changed while preparing the listing. Retry the request.
 * Remove this fallback after upstream
 * fixes the equivalent-config identity publisher/projection defect (no fixed version known).
 * Labels only: never a project registry or a source of session authorization.
 */
export const PROJECT_ALIASES_METHOD = "project-sidebar.projectAliases";
export type ProjectAliases = Readonly<Record<string, string>>;
export const PROJECT_ALIASES_SCHEMA = {
  type: "object",
  maxProperties: 256,
  propertyNames: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$", not: { enum: ["__proto__", "prototype", "constructor"] } },
  // The SDK normalizes away propertyNames in exported config metadata (seen on 2026.9.6; not re-verified on 11.3).
  // Keep the effective key boundary in patternProperties/additionalProperties too.
  patternProperties: { "^(?!(?:prototype|constructor)$)[A-Za-z0-9][A-Za-z0-9._-]{0,127}$": { type: "string", minLength: 1, maxLength: 160, pattern: "^[^\\x00-\\x1f\\x7f]*\\S[^\\x00-\\x1f\\x7f]*$" } },
  additionalProperties: false,
};
export const PLUGIN_CONFIG_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: { projectAliases: PROJECT_ALIASES_SCHEMA },
};

/** Validate at both transport boundaries; never return unvalidated config fields. */
export function parseProjectAliases(value: unknown): ProjectAliases {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid project aliases");
  const entries = Object.entries(value);
  if (entries.length > 256) throw new Error("Invalid project aliases");
  const aliases: Record<string, string> = Object.create(null);
  for (const [id, label] of entries) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id) ||
        ["__proto__", "prototype", "constructor"].includes(id) ||
        typeof label !== "string" || !label.trim() || label.length > 160 || /[\x00-\x1f\x7f]/.test(label)) {
      throw new Error("Invalid project aliases");
    }
    aliases[id] = label.trim();
  }
  return aliases;
}

