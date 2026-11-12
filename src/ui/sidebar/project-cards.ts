import { sessionIdentity } from "../../model/identity.ts";
import type { ProjectNode, SessionItem, FilterStatus } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import { isPrunableSession } from "../../model/visibility.ts";
import type { SidebarOptions } from "./options.ts";
import type { ExpansionState } from "./expansion.ts";
import { createProjectAccordionHeader } from "../headers.ts";
import { createSessionTreeNode } from "../session-tree.ts";
import { createInternalDivider } from "../divider.ts";
import type { ProjectHeaderActions } from "../context-menus/project.ts";

/** What project cards need from the view; reads are live so cards never hold stale state. */
export interface ProjectCardHost {
  readonly options: SidebarOptions;
  readonly t: Translator;
  readonly expansion: ExpansionState;
  searchQuery(): string;
  statusFilter(): FilterStatus;
  selectedAgentFilter(): string | null;
  selectedIdentity(): string;
  selectSession(session: SessionItem): void;
  editProject(project: ProjectNode | null): void;
  pickAgent(anchor: HTMLElement, project: ProjectNode): void;
  /** Header/row toggles changed expansion state: rebuild the list. */
  rerender(): void;
  /** Registers an avatar/disposable owned by the view (not by a single cached card). */
  registerDisposer(dispose: () => void): void;
}

interface CachedCard {
  fingerprint: string;
  element: HTMLElement;
  disposers: Set<() => void>;
}

/**
 * Project accordion cards keyed by project id. A card whose fingerprint is unchanged is not
 * rebuilt: a placeholder is emitted and swapped for the live element when content is committed.
 */
export class ProjectCards {
  private readonly cache = new Map<string, CachedCard>();
  private readonly seen = new Set<string>();

  constructor(private readonly host: ProjectCardHost) {}

  /** Start of a render pass: cards not rendered again before `sweep` are discarded. */
  public beginPass(): void {
    this.seen.clear();
  }

  public sweep(): void {
    for (const [id, entry] of this.cache) {
      if (this.seen.has(id)) continue;
      for (const dispose of entry.disposers) dispose();
      this.cache.delete(id);
    }
  }

  public liveElement(projectId: string): HTMLElement | undefined {
    return this.cache.get(projectId)?.element;
  }

  public disposeAll(): void {
    for (const entry of this.cache.values()) for (const dispose of entry.disposers) dispose();
    this.cache.clear();
  }

  /** The collapsible "Agents" group that holds agent-workspace projects. */
  public renderAgentsGroup(agentWorkspaces: readonly ProjectNode[], isSearching: boolean, container: HTMLElement): void {
    const { host } = this;
    const groupKey = "group:agents";
    const expanded = isSearching || Boolean(host.selectedAgentFilter()) || host.expansion.isExpanded(groupKey, true);

    const groupCard = document.createElement("div");
    groupCard.className = `oc-accordion-card oc-project-card oc-agents-group-card ${expanded ? "is-expanded" : "is-collapsed"}`;

    const totalSessions = agentWorkspaces.reduce((acc, p) => acc + p.totalSessions, 0);
    const activeSessions = agentWorkspaces.reduce((acc, p) => acc + p.activeSessions, 0);
    const allSessions = agentWorkspaces.flatMap((p) => p.allSessions || p.sessions);
    const prunable = allSessions.filter(isPrunableSession);

    const groupNode: ProjectNode = {
      id: "agents-group",
      name: host.t("sections.agentWorkspaces"),
      isAgentWorkspace: false,
      totalSessions,
      activeSessions,
      unreadSessions: 0,
      directSessions: totalSessions,
      internalSessions: 0,
      sessions: [],
      allSessions,
      agents: new Map(),
    };

    const actions: ProjectHeaderActions = {
      onAddSession: (event: MouseEvent) => host.pickAgent(event.currentTarget as HTMLElement, groupNode),
      onPruneTasks: host.options.onPruneSubagents && prunable.length > 0
        ? () => { host.options.onPruneSubagents?.(prunable); }
        : undefined,
      prunableCount: prunable.length,
    };

    groupCard.appendChild(createProjectAccordionHeader(
      groupNode,
      expanded,
      () => {
        host.expansion.toggle(groupKey, true);
        host.rerender();
      },
      actions,
      undefined,
      host.t,
      (dispose) => host.registerDisposer(dispose),
      host.options.hostComponents,
      host.options.basePath
    ));

    if (expanded) {
      const body = document.createElement("div");
      body.className = "oc-accordion-body oc-agents-group-body";
      for (const workspace of agentWorkspaces) this.renderCard(workspace, isSearching, body);
      groupCard.appendChild(body);
    }
    container.appendChild(groupCard);
  }

  public renderCard(project: ProjectNode, isSearching: boolean, container: HTMLElement): void {
    const { host } = this;
    const { options, expansion } = host;
    const projectKey = `proj:${project.id}`;
    const mainSession = project.isAgentWorkspace && project.agentId
      ? project.allSessions.find(s => s.agentId === project.agentId && s.key === `agent:${project.agentId}:main`)
      : undefined;
    // Main is represented by the agent header. Its delegated children remain reachable.
    const visibleRoots = mainSession
      ? project.sessions.flatMap(s => sessionIdentity(s) === sessionIdentity(mainSession) ? s.children : [s])
      : project.sessions;
    const canExpand = !mainSession || visibleRoots.length > 0;
    const statusFilter = host.statusFilter();
    const agentFilter = host.selectedAgentFilter();
    const expanded = canExpand && (isSearching || statusFilter === "internal" || Boolean(agentFilter) || expansion.isExpanded(projectKey, !mainSession));

    this.seen.add(project.id);
    // Selection is patched separately; irrelevant SDK metadata never invalidates a branch.
    const sessionKeys = new Set(project.allSessions.flatMap(session => [
      `expanded:session:${sessionIdentity(session)}`, `collapsed:session:${sessionIdentity(session)}`,
    ]));
    const fingerprint = JSON.stringify([project, expanded, host.searchQuery(), statusFilter,
      expansion.keys().filter(key => sessionKeys.has(key)), agentFilter]);
    const cached = this.cache.get(project.id);
    if (cached?.fingerprint === fingerprint) {
      const placeholder = document.createElement("div");
      placeholder.dataset.retainedProject = project.id;
      container.appendChild(placeholder);
      return;
    }
    if (cached) for (const dispose of cached.disposers) dispose();
    const disposers = new Set<() => void>();
    const registerDisposer = (dispose: () => void) => { disposers.add(dispose); };
    const card = document.createElement("div");
    this.cache.set(project.id, { fingerprint, element: card, disposers });
    card.className = `oc-accordion-card oc-project-card ${expanded ? "is-expanded" : "is-collapsed"}`;

    const allPrunable = (project.allSessions || project.sessions).filter(isPrunableSession);
    const headerActions: ProjectHeaderActions = {
      onAddSession: (event: MouseEvent) => {
        if (project.isAgentWorkspace && project.agentId && project.agentId !== "general" && project.agentId !== "system") {
          if (!expansion.isExpanded(projectKey, true)) expansion.toggle(projectKey, true);
          options.onCreateSession(project.agentId);
        } else {
          host.pickAgent(event.currentTarget as HTMLElement, project);
        }
      },
      onEditProject: project.isAgentWorkspace ? undefined : () => host.editProject(project),
      onPruneTasks: options.onPruneSubagents ? () => { options.onPruneSubagents?.(allPrunable); } : undefined,
      prunableCount: allPrunable.length,
    };

    const header = createProjectAccordionHeader(
      project,
      expanded,
      () => {
        expansion.toggle(projectKey, !mainSession);
        host.rerender();
      },
      headerActions,
      undefined,
      host.t,
      registerDisposer,
      options.hostComponents,
      options.basePath,
      mainSession ? {
        onOpenMain: () => host.selectSession(mainSession),
        canExpand,
      } : undefined
    );

    if (mainSession) {
      header.dataset.mainSessionIdentity = sessionIdentity(mainSession);
      const selected = sessionIdentity(mainSession) === host.selectedIdentity();
      header.classList.toggle("is-selected", selected);
      if (selected) header.querySelector(".oc-agent-main-btn")?.setAttribute("aria-current", "page");
    }
    card.appendChild(header);

    // Sessions sit directly under the project (no intermediate agent level).
    if (expanded) {
      const body = document.createElement("div");
      body.className = "oc-accordion-body oc-project-card-body";
      const treeOptions = this.treeOptions(isSearching, registerDisposer);

      for (const root of visibleRoots.filter((s) => s.isDirect)) {
        body.appendChild(createSessionTreeNode(root, treeOptions));
      }

      // Internal / orphan / system sessions follow a divider.
      const internal = visibleRoots.filter((s) => !s.isDirect);
      if (internal.length > 0) {
        body.appendChild(createInternalDivider(internal.length, undefined, 0, registerDisposer, host.t));
        for (const root of internal) body.appendChild(createSessionTreeNode(root, treeOptions));
      }
      card.appendChild(body);
    }

    container.appendChild(card);
  }

  private treeOptions(isSearching: boolean, registerDisposer: (dispose: () => void) => void) {
    const { host } = this;
    const { options, expansion } = host;
    const actions = {
      onSetColor: options.onSetSessionColor
        ? (s: SessionItem, color: string | null) => options.onSetSessionColor?.(s, color)
        : undefined,
      resolveColor: options.hostComponents?.resolveAppearanceColor,
      onTogglePin: options.onTogglePin ? (s: SessionItem) => options.onTogglePin?.(s) : undefined,
      onCopyId: options.onCopySessionId ? (s: SessionItem) => options.onCopySessionId?.(s) : undefined,
      onRename: options.onRenameSession
        ? (s: SessionItem, newTitle: string) => options.onRenameSession?.(s, newTitle)
        : undefined,
      onDelete: options.onDeleteSession ? (s: SessionItem) => options.onDeleteSession?.(s) : undefined,
    };
    return {
      isSelected: (key: string) => key === host.selectedIdentity(),
      isExpanded: (key: string) => {
        if (isSearching) return true;
        const filter = host.statusFilter();
        if (filter === "active" || filter === "older") return true;
        return expansion.isExpanded(`session:${key}`, false);
      },
      onSelectSession: (session: SessionItem) => host.selectSession(session),
      onToggleExpandSession: (session: SessionItem) => {
        expansion.toggle(`session:${sessionIdentity(session)}`, false);
        host.rerender();
      },
      hostComponents: options.hostComponents,
      basePath: options.basePath,
      onDisposer: registerDisposer,
      actions,
      t: host.t,
    };
  }
}
