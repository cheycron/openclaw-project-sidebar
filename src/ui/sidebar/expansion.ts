import type { ProjectNode } from "../../model/types.ts";

const STORAGE_KEY_EXPANDED = "oc_project_sidebar_expanded";

/**
 * Persisted expand/collapse state. Entries are `expanded:<key>` / `collapsed:<key>`; a key with
 * no entry falls back to the caller's default, so new projects never need a stored decision.
 */
export class ExpansionState {
  private readonly entries: Set<string>;

  constructor() {
    this.entries = loadEntries();
  }

  isExpanded(key: string, defaultExpanded: boolean = true): boolean {
    if (this.entries.has(`collapsed:${key}`)) return false;
    if (this.entries.has(`expanded:${key}`)) return true;
    return defaultExpanded;
  }

  toggle(key: string, defaultExpanded: boolean = true): void {
    this.set(key, !this.isExpanded(key, defaultExpanded));
    this.save();
  }

  /** Explicit decision for one key; does not persist (callers batch and call `save`). */
  set(key: string, expanded: boolean): void {
    this.entries.delete(`${expanded ? "collapsed" : "expanded"}:${key}`);
    this.entries.add(`${expanded ? "expanded" : "collapsed"}:${key}`);
  }

  /** Drops an explicit collapse; returns whether there was one. */
  clearCollapsed(key: string): boolean {
    return this.entries.delete(`collapsed:${key}`);
  }

  /** Records an explicit expand without touching a collapse entry. */
  markExpanded(key: string): void {
    this.entries.add(`expanded:${key}`);
  }

  /** Collapse every listed project (and the agents group) if any is open, otherwise expand all. */
  toggleAll(projects: readonly ProjectNode[]): void {
    if (projects.length === 0) return;
    const hasAgentWorkspaces = projects.some(project => project.isAgentWorkspace);
    const anyExpanded = projects.some(project => this.isExpanded(`proj:${project.id}`, true)) ||
      (hasAgentWorkspaces && this.isExpanded("group:agents", true));
    for (const project of projects) this.set(`proj:${project.id}`, !anyExpanded);
    if (hasAgentWorkspaces) this.set("group:agents", !anyExpanded);
    this.save();
  }

  /** Stable snapshot for render fingerprints. */
  keys(): string[] {
    return Array.from(this.entries);
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY_EXPANDED, JSON.stringify(Array.from(this.entries)));
    } catch {
      // Storage may be unavailable (private mode, quota); state stays in memory.
    }
  }
}

function loadEntries(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXPANDED);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.filter((value): value is string => typeof value === "string"));
    }
  } catch {
    // Corrupt or unavailable storage falls back to defaults.
  }
  return new Set<string>();
}
