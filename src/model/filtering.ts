import { isSessionActive, isSessionOlder } from "./visibility.ts";
import type { FilterStatus, ProjectNode, SessionItem } from "./types.ts";

export interface SessionFilter {
  /** Lower-cased, trimmed search text. */
  query: string;
  statusFilter: FilterStatus;
  agentFilter?: string | null;
}

export function isFilterActive({ query, statusFilter, agentFilter }: SessionFilter): boolean {
  return Boolean(query || (statusFilter && statusFilter !== "all") || agentFilter);
}

/** Whether a single node satisfies the filter on its own (children are handled by the pruning). */
function matchesFilter(node: SessionItem, filter: SessionFilter, projectNameMatches: boolean): boolean {
  const { query, statusFilter, agentFilter } = filter;
  if (agentFilter && (node.agentId || "default").toLowerCase() !== agentFilter.toLowerCase()) return false;
  if (statusFilter === "direct" && !node.isDirect && node.depth === 0) return false;
  if (statusFilter === "internal" && node.isDirect) return false;
  if (statusFilter === "active" && !isSessionActive(node)) return false;
  if (statusFilter === "older" && !isSessionOlder(node)) return false;
  if (statusFilter === "unread" && !node.unread) return false;

  if (query) {
    if (projectNameMatches) return true;
    const matchAgent = node.agentName.toLowerCase().includes(query) || node.agentId.toLowerCase().includes(query);
    const matchTitle = node.title.toLowerCase().includes(query) || node.key.toLowerCase().includes(query) || node.originLabel.toLowerCase().includes(query);
    const matchSnippet = Boolean(node.lastMessageSnippet);
    if (!matchAgent && !matchTitle && !matchSnippet) return false;
  }
  return true;
}

/**
 * Prunes the trees of every project in place while preserving branch context: a node survives when
 * it matches or when one of its descendants does. Projects left empty are removed from the map.
 */
export function applyFilter(projects: Map<string, ProjectNode>, filter: SessionFilter): void {
  for (const project of projects.values()) {
    const projectNameMatches = filter.query ? project.name.toLowerCase().includes(filter.query) : false;
    const matches = (node: SessionItem) => matchesFilter(node, filter, projectNameMatches);

    const prune = (node: SessionItem): SessionItem | null => {
      const keptChildren: SessionItem[] = [];
      for (const child of node.children) {
        const kept = prune(child);
        if (kept) keptChildren.push(kept);
      }
      return matches(node) || keptChildren.length > 0 ? { ...node, children: keptChildren } : null;
    };

    const filteredRoots: SessionItem[] = [];
    for (const root of project.sessions) {
      const kept = prune(root);
      if (kept) filteredRoots.push(kept);
    }
    project.sessions = filteredRoots;

    for (const agent of project.agents.values()) {
      agent.sessions = agent.sessions.filter(matches);
    }
  }

  for (const [id, project] of Array.from(projects.entries())) {
    if (project.sessions.length === 0) projects.delete(id);
  }
}
