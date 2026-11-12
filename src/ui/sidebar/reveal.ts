import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { ProjectAliases } from "../../project-aliases.ts";
import type { KnownAgentsMap, ProjectNode, RegisteredProject } from "../../model/types.ts";
import { sessionIdentity } from "../../model/identity.ts";
import { inferProjectName } from "../../model/project-inference.ts";
import type { ExpansionState } from "./expansion.ts";

export interface RevealContext {
  knownAgents: KnownAgentsMap;
  registeredProjects: readonly RegisteredProject[];
  projectAliases: ProjectAliases;
  /** Groups every session (including archived) so a delegated child's parent can be found. */
  groupAll: (selectedIdentity: string) => ProjectNode[];
}

/**
 * Expands whatever hides the selected conversation (its project, the agents group, and for a
 * delegated child its parent). Returns whether the expansion state changed.
 */
export function revealSession(expansion: ExpansionState, session: ControlUiSession, identity: string, ctx: RevealContext): boolean {
  const project = inferProjectName(session, ctx.knownAgents, ctx.registeredProjects, ctx.projectAliases);
  let changed = false;
  const isAgentMain = project.isAgentWorkspace && session.key === `agent:${project.agentId}:main`;
  if (!isAgentMain && expansion.clearCollapsed(`proj:${project.id}`)) changed = true;
  if (project.isAgentWorkspace && !isAgentMain) {
    expansion.markExpanded(`proj:${project.id}`);
    changed = true;
  }
  if (project.isAgentWorkspace && expansion.clearCollapsed("group:agents")) changed = true;
  if (session.parentSessionKey) {
    const item = ctx.groupAll(identity).flatMap(p => p.allSessions).find(s => sessionIdentity(s) === identity);
    const parentIdentity = item?.parentSessionIdentity;
    if (parentIdentity) expansion.set(`session:${parentIdentity}`, true);
    changed = true;
  }
  return changed;
}
