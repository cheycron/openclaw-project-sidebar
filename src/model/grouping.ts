import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { ProjectAliases } from "../project-aliases.ts";
import { applyFilter, isFilterActive } from "./filtering.ts";
import { sessionIdentity } from "./identity.ts";
import { detectSessionOrigin } from "./origin.ts";
import { bucketIntoProjects, linkSessionTrees } from "./project-tree.ts";
import { inferProjectName, type ProjectInfo } from "./project-inference.ts";
import { buildSessionItem } from "./session-item.ts";
import { createSessionIndex } from "./session-index.ts";
import { compareProjects, sortProjectSessions } from "./sorting.ts";
import type { FilterStatus, KnownAgentsMap, ProjectNode, RegisteredProject, SessionItem } from "./types.ts";
import { isSessionHidden, type SessionVisibilityOptions } from "./visibility.ts";

/**
 * Pure function to group ControlUiSession items into projects, agents, and sessions.
 * Sessions are structured as a tree: Project -> Root Sessions -> Delegated Child Sessions.
 *
 * Pipeline: index ancestry, build one item per visible session, bucket into projects, link the
 * delegation trees, filter (pruning while keeping branch context), sort.
 */
export function groupSessionsIntoProjects(
  sessions: readonly ControlUiSession[],
  filterText?: string,
  knownAgents?: KnownAgentsMap,
  statusFilter: FilterStatus = "all",
  registeredProjects?: readonly RegisteredProject[],
  agentFilter?: string | null,
  hideAutomaticAgentTasks: boolean = false,
  projectAliases?: ProjectAliases,
  visibility: SessionVisibilityOptions = {}
): ProjectNode[] {
  const query = filterText?.trim().toLowerCase() || "";
  // One clock reading per grouping: snooze expiry emits no event, so every render compares it.
  const now = visibility.now ?? Date.now();

  const index = createSessionIndex(sessions);
  const items: SessionItem[] = [];
  const projectByItem = new Map<string, ProjectInfo>();

  for (const session of sessions) {
    // Hidden rows stay in the ancestry index, so their visible children keep a project
    // and surface at the top level of it, as they do in the native list.
    if (isSessionHidden(session, { ...visibility, now })) continue;
    const rootSession = index.resolveRootSession(session);
    const projectInfo = inferProjectName(rootSession, knownAgents, registeredProjects, projectAliases);
    // Hide automatic runs only in agent workspaces, never in actual projects.
    // Preserve the complete source snapshot for explicit task filtering and operations.
    const rootOrigin = detectSessionOrigin(rootSession).kind;
    const origin = detectSessionOrigin(session).kind;
    if (hideAutomaticAgentTasks && statusFilter !== "internal" && projectInfo.isAgentWorkspace &&
      ([origin, rootOrigin].some(kind => kind === "cron" || kind === "system"))) continue;
    projectByItem.set(sessionIdentity(session), projectInfo);
    items.push(buildSessionItem({ session, parent: index.resolveParent(session), query, knownAgents, now }));
  }

  const projects = bucketIntoProjects(items, (item) => projectByItem.get(sessionIdentity(item))!);
  for (const project of projects.values()) linkSessionTrees(project);

  const filter = { query, statusFilter, agentFilter };
  if (isFilterActive(filter)) applyFilter(projects, filter);

  for (const project of projects.values()) sortProjectSessions(project);
  return Array.from(projects.values()).sort(compareProjects);
}
