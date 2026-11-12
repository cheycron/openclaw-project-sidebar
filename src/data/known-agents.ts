import type { ControlUiAgent } from "openclaw/plugin-sdk/control-ui";
import type { KnownAgentsMap } from "../model/types.ts";

export function buildKnownAgentsMap(agents: readonly ControlUiAgent[]): KnownAgentsMap {
  return new Map(agents.map(agent => [agent.id, agent]));
}
