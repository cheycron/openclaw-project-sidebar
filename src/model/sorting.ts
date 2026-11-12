import { DEFAULT_PROJECT_ID } from "./project-inference.ts";
import type { ProjectNode, SessionItem } from "./types.ts";
import { isSessionActive } from "./visibility.ts";

/** Pinned first, then direct, then running, then most recent activity. */
function compareSessions(a: SessionItem, b: SessionItem): number {
  if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
  if (a.isDirect !== b.isDirect) return a.isDirect ? -1 : 1;
  const aActive = isSessionActive(a);
  const bActive = isSessionActive(b);
  if (aActive !== bActive) return aActive ? -1 : 1;
  return b.lastActivityAt - a.lastActivityAt;
}

function sortBranch(items: SessionItem[]): void {
  items.sort(compareSessions);
  for (const item of items) {
    if (item.children.length > 0) sortBranch(item.children);
  }
}

/** Sorts every session list of the project in place. */
export function sortProjectSessions(project: ProjectNode): void {
  sortBranch(project.sessions);
  for (const agent of project.agents.values()) agent.sessions.sort(compareSessions);
}

/** User projects first (A to Z), agent workspaces below (A to Z, the default bucket last). */
export function compareProjects(a: ProjectNode, b: ProjectNode): number {
  if (a.isAgentWorkspace !== b.isAgentWorkspace) return a.isAgentWorkspace ? 1 : -1;
  if (a.id === DEFAULT_PROJECT_ID && b.id !== DEFAULT_PROJECT_ID) return 1;
  if (b.id === DEFAULT_PROJECT_ID && a.id !== DEFAULT_PROJECT_ID) return -1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}
