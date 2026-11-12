import { definePluginEntry, buildJsonPluginConfigSchema } from "openclaw/plugin-sdk/plugin-entry";
import { toolPluginMetadataSymbol, type ToolPluginMetadata } from "openclaw/plugin-sdk/tool-plugin";
import { PLUGIN_CONFIG_SCHEMA, PROJECT_ALIASES_METHOD, parseProjectAliases } from "./project-aliases.ts";

// No feature operations: a direct public RPC avoids the session-action transport.
// defineFeaturePlugin.setup exposes api, but its options still do not accept configSchema (re-checked on SDK 2026.11.3),
// and defineToolPlugin only takes a TypeBox schema with mandatory tools, so definePluginEntry stays.
const plugin = definePluginEntry({
  id: "project-sidebar",
  name: "Project Sidebar",
  description: "Project-first session sidebar for the OpenClaw Control UI",
  configSchema: buildJsonPluginConfigSchema(PLUGIN_CONFIG_SCHEMA),
  register(api) {
    api.registerGatewayMethod(PROJECT_ALIASES_METHOD, ({ params, client, respond }) => {
      // Check only Gateway-attested identity, never params. Some hosts skip the
      // declarative profile requirement for clients without identity synchronization.
      const profileId = client?.authenticatedUserProfile?.profileId;
      if (typeof profileId !== "string" || !profileId.trim()) {
        respond(false, undefined, { code: "FORBIDDEN", message: "Authenticated profile required." });
        return;
      }
      if (Object.keys(params).length) {
        respond(false, undefined, { code: "INVALID_REQUEST", message: "This method accepts no parameters." });
        return;
      }
      try {
        // TEMPORARY labels only. No roots/URLs, registry/session reads or mutations.
        const config = api.runtime.config.current().plugins?.entries?.[api.id]?.config;
        const projectAliases = parseProjectAliases(config?.projectAliases ?? {});
        respond(true, { projectAliases });
      } catch {
        respond(false, undefined, { code: "UNAVAILABLE", message: "Project aliases unavailable." });
      }
    }, { scope: "operator.read", profileAccess: "required" });
  },
});

// Public authoring metadata is required by `openclaw plugins build` (re-checked on 2026.11.3),
// including for an RPC-only entry. This declares no tools or feature operations.
Object.defineProperty(plugin, toolPluginMetadataSymbol, { value: {
  id: plugin.id,
  name: plugin.name,
  description: plugin.description,
  activation: { onStartup: true },
  configSchema: PLUGIN_CONFIG_SCHEMA,
  tools: [],
} satisfies ToolPluginMetadata });
export default plugin;
