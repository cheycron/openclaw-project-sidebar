import { sessionIdentity } from "./identity.ts";
import type { ProjectInfo } from "./project-inference.ts";
import type { AgentNode, ProjectNode, SessionItem } from "./types.ts";
import { isSessionActive } from "./visibility.ts";

function createProjectNode(info: ProjectInfo): ProjectNode {
  return {
    id: info.id,
    name: info.name,
    registeredProjectId: info.registeredProjectId,
    repoRoot: info.repoRoot,
    isAgentWorkspace: info.isAgentWorkspace,
    agentId: info.agentId,
    avatarUrl: info.avatarUrl,
    emoji: info.emoji,
    theme: info.theme,
    totalSessions: 0,
    activeSessions: 0,
    unreadSessions: 0,
    directSessions: 0,
    internalSessions: 0,
    sessions: [],
    allSessions: [],
    agents: new Map<string, AgentNode>(),
  };
}

function createAgentNode(item: SessionItem): AgentNode {
  return {
    agentId: item.agentId,
    name: item.agentName,
    avatarUrl: item.avatarUrl,
    emoji: item.emoji,
    theme: item.theme,
    activeCount: 0,
    totalCount: 0,
    directCount: 0,
    internalCount: 0,
    sessions: [],
  };
}

/** Distributes items into project and agent nodes, counting as it goes. */
export function bucketIntoProjects(
  items: readonly SessionItem[],
  projectOf: (item: SessionItem) => ProjectInfo
): Map<string, ProjectNode> {
  const projects = new Map<string, ProjectNode>();
  for (const item of items) {
    const info = projectOf(item);
    let project = projects.get(info.id);
    if (!project) {
      project = createProjectNode(info);
      projects.set(info.id, project);
    } else {
      if (!info.isAgentWorkspace) project.isAgentWorkspace = false;
      if (!project.repoRoot && info.repoRoot) project.repoRoot = info.repoRoot;
    }

    project.allSessions.push(item);
    project.totalSessions++;
    if (isSessionActive(item)) project.activeSessions++;
    if (item.unread) project.unreadSessions++;
    if (item.isDirect) project.directSessions++;
    else project.internalSessions++;

    let agentNode = project.agents.get(item.agentId);
    if (!agentNode) {
      agentNode = createAgentNode(item);
      project.agents.set(item.agentId, agentNode);
    }
    agentNode.totalCount++;
    if (isSessionActive(item)) agentNode.activeCount++;
    if (item.isDirect) agentNode.directCount++;
    else agentNode.internalCount++;
    agentNode.sessions.push(item);
  }
  return projects;
}

/** Sets depths and propagates active child runs up the tree. */
function annotateNode(node: SessionItem, depth: number): void {
  node.depth = depth;
  let activeDescendants = 0;
  let hasActive = false;
  for (const child of node.children) {
    annotateNode(child, depth + 1);
    const childSelfActive = !child.archived && Boolean(child.hasActiveRun || child.status === "running" || child.status === "queued");
    if (childSelfActive || child.hasActiveChildRun) hasActive = true;
    activeDescendants += (childSelfActive ? 1 : 0) + (child.activeChildrenCount || 0);
  }
  node.hasActiveChildRun = hasActive;
  node.activeChildrenCount = activeDescendants;
}

/**
 * Nests child sessions under their parents inside the project. Rows whose ancestry is cyclic or
 * whose parent lives elsewhere become roots. Also refreshes the active counts, which depend on
 * the child-run propagation.
 */
export function linkSessionTrees(project: ProjectNode): void {
  const byIdentity = new Map<string, SessionItem>();
  for (const item of project.allSessions) {
    byIdentity.set(sessionIdentity(item), item);
    item.children = [];
  }

  const roots: SessionItem[] = [];
  const cycleCache = new Map<string, boolean>();
  for (const item of project.allSessions) {
    const visited = new Set<string>();
    let ancestor: string | undefined = sessionIdentity(item);
    let cyclic = false;
    while (ancestor && byIdentity.has(ancestor)) {
      if (cycleCache.has(ancestor)) { cyclic = cycleCache.get(ancestor)!; break; }
      if (visited.has(ancestor)) { cyclic = true; break; }
      visited.add(ancestor);
      ancestor = byIdentity.get(ancestor)!.parentSessionIdentity;
    }
    for (const id of visited) cycleCache.set(id, cyclic);
    if (!cyclic && item.parentSessionIdentity && byIdentity.has(item.parentSessionIdentity)) {
      byIdentity.get(item.parentSessionIdentity)!.children.push(item);
    } else {
      roots.push(item);
    }
  }

  for (const root of roots) annotateNode(root, 0);

  project.activeSessions = project.allSessions.filter((s) => isSessionActive(s)).length;
  for (const agent of project.agents.values()) {
    agent.activeCount = agent.sessions.filter((s) => isSessionActive(s)).length;
  }
  project.sessions = roots;
}
