import { sessionIdentity } from "../model/identity.ts";
import type { ProjectAliases } from "../project-aliases.ts";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { KnownAgentsMap, SessionItem, FilterStatus, ProjectNode, RegisteredProject } from "../model/types.ts";
import { groupSessionsIntoProjects } from "../model/grouping.ts";
import { isPrunableSession, isSessionHidden, isSessionDormant, type SessionVisibilityOptions } from "../model/visibility.ts";
import { createTranslator, type Translator } from "../i18n.ts";
import { closeActiveContextMenu, isContextMenuOpen, onContextMenuClose } from "./context-menus/shared.ts";
import { AgentPickerMenu } from "./sidebar/agent-picker.ts";
import { AgentRail } from "./sidebar/agent-rail.ts";
import { createEmptyState, createErrorState, createLoadingState, reconcileContent } from "./sidebar/content.ts";
import { ExpansionState } from "./sidebar/expansion.ts";
import { SidebarFooter } from "./sidebar/footer.ts";
import type { SidebarOptions } from "./sidebar/options.ts";
import { openNewSessionPage } from "./sidebar/new-session.ts";
import { ProjectCards } from "./sidebar/project-cards.ts";
import { ProjectModalHost } from "./sidebar/project-modal-host.ts";
import { visualSessionProjection } from "./sidebar/render-fingerprint.ts";
import { revealSession } from "./sidebar/reveal.ts";
import { SidebarSearch, createSearchShortcut } from "./sidebar/search.ts";
import { SelectionHighlight } from "./sidebar/selection-highlight.ts";
import { SelectionState } from "./sidebar/selection.ts";
import { SidebarToolbar, type CatalogDiagnosticState } from "./sidebar/toolbar.ts";

export type { SidebarOptions } from "./sidebar/options.ts";
export {
  closeActiveContextMenu,
  isContextMenuOpen,
};

export class ProjectSidebarView {
  public readonly element: HTMLElement;
  public readonly t: Translator;
  private readonly toolbar: SidebarToolbar;
  private readonly search: SidebarSearch;
  private readonly rail: AgentRail;
  private readonly mainContent: HTMLElement;
  private readonly feedback: HTMLElement;
  private readonly footer: SidebarFooter;
  private readonly picker: AgentPickerMenu;
  private readonly modal: ProjectModalHost;
  private readonly cards: ProjectCards;
  private readonly expansion = new ExpansionState();
  private readonly highlight = new SelectionHighlight();
  private readonly selection: SelectionState;

  private shortcutHandler: (e: KeyboardEvent) => void = () => {};
  private disposed = false;
  private presented = true;
  private contentScrollTop = 0;
  /** A restored offset must survive renders of a still-empty list (a fresh scroller reports 0). */
  private scrollRestorePending = false;
  private hasMore = false;
  private totalCount?: number;
  private sessions: readonly ControlUiSession[] = [];
  private knownAgents: KnownAgentsMap = new Map();
  private registeredProjects: readonly RegisteredProject[] = [];
  private projectAliases: ProjectAliases = {};
  private searchQuery: string = "";
  private statusFilter: FilterStatus = "all";
  private selectedAgentFilter: string | null = null;
  private showArchived: boolean;
  private globalListenersAttached = false;
  private lastDormantSelection = "";
  private isLoading = false;
  private currentError: string | null = null;
  private busyKeys: ReadonlySet<string> = new Set();
  private lastSessionsFingerprint: string = "";
  private needsRenderAfterInteraction = false;
  private contextMenuCloseDisposer?: () => void;
  /** Disposables owned by the view itself (e.g. the agents-group header), not by one cached card. */
  private readonly avatarDisposers = new Set<() => void>();
  private busyFingerprint = "";

  private registerDisposer = (d: () => void) => {
    this.avatarDisposers.add(d);
  };

  constructor(private options: SidebarOptions) {
    this.t = options.t || createTranslator(options.locale);
    this.selection = new SelectionState(options.initialSelectedKey || "");
    this.showArchived = Boolean(options.showArchived);
    this.contentScrollTop = Math.max(0, options.initialScrollTop || 0);
    this.scrollRestorePending = this.contentScrollTop > 0;

    this.element = document.createElement("aside");
    this.element.className = "oc-project-sidebar";
    // Host-touching CSS applies only while this attribute is "true" (mounted and presented).
    this.element.dataset.presented = "true";

    this.toolbar = new SidebarToolbar({
      t: this.t,
      statusFilter: this.statusFilter,
      showArchived: this.showArchived,
      onSwitchToNative: () => this.options.onSwitchToNative(),
      onSelectFilter: (filter) => this.setStatusFilter(filter),
      onToggleArchived: () => this.setShowArchived(!this.showArchived, true),
      onToggleAll: () => this.toggleAllProjects(),
    });

    this.search = new SidebarSearch({
      t: this.t,
      onQueryChange: (query) => {
        this.searchQuery = query;
        this.render();
      },
    });
    this.shortcutHandler = createSearchShortcut(this.search, () => this.presented && this.element.isConnected);
    this.attachGlobalListeners();

    this.rail = new AgentRail({
      t: this.t,
      options: this.options,
      getState: () => ({
        disposed: this.disposed,
        knownAgents: this.knownAgents,
        visibleSessions: this.visibleSessions(),
        selectedAgentFilter: this.selectedAgentFilter,
      }),
      setAgentFilter: (agentId) => {
        this.selectedAgentFilter = agentId;
        this.lastSessionsFingerprint = "";
        this.options.onSelectAgentFilter?.(agentId);
        this.render();
      },
      openNewSession: (agentId, openInNewTab) => this.openNewSession(agentId, openInNewTab),
    });

    this.mainContent = document.createElement("div");
    this.mainContent.className = "oc-sidebar-content";
    this.mainContent.onscroll = () => {
      if (!this.scrollRestorePending && this.presented && this.element.isConnected) this.contentScrollTop = this.mainContent.scrollTop;
    };

    this.footer = new SidebarFooter({
      t: this.t,
      onCreateProject: () => this.openProjectEditModal(null),
      getPrunable: () => this.getAllPrunableSessionItems(),
      onPrune: (sessions) => this.options.onPruneSubagents?.(sessions),
      onLoadMore: () => { void this.options.onLoadMore?.(); },
      onRefresh: () => this.options.onRefresh(),
      setFeedback: (message) => this.setFeedback(message),
    });

    this.picker = new AgentPickerMenu({
      t: this.t,
      options: this.options,
      expansion: this.expansion,
      getKnownAgents: () => this.knownAgents,
      onClosed: () => this.flushDeferredRender(),
    });

    this.modal = new ProjectModalHost({
      t: this.t,
      options: this.options,
      getRegisteredProjects: () => this.registeredProjects,
      onClosed: () => this.flushDeferredRender(),
    });

    this.cards = new ProjectCards({
      options: this.options,
      t: this.t,
      expansion: this.expansion,
      searchQuery: () => this.searchQuery,
      statusFilter: () => this.statusFilter,
      selectedAgentFilter: () => this.selectedAgentFilter,
      selectedIdentity: () => this.selection.identity,
      selectSession: (session) => this.selectSession(session),
      editProject: (project) => this.openProjectEditModal(project),
      pickAgent: (anchor, project) => this.picker.open(anchor, project),
      rerender: () => this.render(),
      registerDisposer: this.registerDisposer,
    });

    this.feedback = document.createElement("div");
    this.feedback.className = "oc-operation-feedback";
    this.feedback.setAttribute("role", "status");
    this.feedback.hidden = true;
    this.element.addEventListener("rename-finished", () => {
      this.needsRenderAfterInteraction = false;
      this.render();
    });
    this.contextMenuCloseDisposer = onContextMenuClose(() => {
      this.toolbar.onOverlayClosed();
      this.flushDeferredRender();
    });

    this.element.append(
      this.toolbar.element,
      this.search.element,
      this.rail.element,
      this.feedback,
      this.mainContent,
      this.footer.element
    );

    this.render();
  }

  private attachGlobalListeners(): void {
    if (this.globalListenersAttached || this.disposed) return;
    this.globalListenersAttached = true;
    window.addEventListener("keydown", this.shortcutHandler);
  }

  private detachGlobalListeners(): void {
    if (!this.globalListenersAttached) return;
    this.globalListenersAttached = false;
    window.removeEventListener("keydown", this.shortcutHandler);
  }

  /** Runs the render that was postponed while an inline edit, menu or modal was active. */
  private flushDeferredRender(): void {
    if (!this.needsRenderAfterInteraction) return;
    this.needsRenderAfterInteraction = false;
    this.render();
  }

  /** `notify` is for user clicks; the owner is the source of truth and calls this with false. */
  public setShowArchived(show: boolean, notify = false): void {
    if (this.showArchived === show) return;
    this.showArchived = show;
    this.toolbar.setArchived(show);
    this.lastSessionsFingerprint = "";
    this.render();
    if (notify) this.options.onShowArchivedChange?.(show);
  }

  private visibility(selectedIdentity: string = this.selection.identity): SessionVisibilityOptions {
    return { showArchived: this.showArchived, selectedIdentity };
  }

  private group(searchQuery: string, statusFilter: FilterStatus, agentFilter: string | null, hideAutomatic: boolean, selectedIdentity?: string): ProjectNode[] {
    return groupSessionsIntoProjects(this.sessions, searchQuery, this.knownAgents, statusFilter, this.registeredProjects,
      agentFilter, hideAutomatic, this.projectAliases, this.visibility(selectedIdentity));
  }

  /** Identity of the open conversation when it is only on screen because it is archived/snoozed. */
  private dormantSelection(now: number): string {
    if (!this.selection.identity) return "";
    const selected = this.sessions.find(session => sessionIdentity(session) === this.selection.identity);
    return selected && isSessionDormant(selected, now) ? this.selection.identity : "";
  }

  /** Rows the user can currently see: what footer stats, the agent rail and prune operate on. */
  private visibleSessions(): readonly ControlUiSession[] {
    const options = { ...this.visibility(), now: Date.now() };
    return this.sessions.filter(session => !isSessionHidden(session, options));
  }

  public setStatusFilter(filter: FilterStatus): void {
    if (this.statusFilter === filter) return;
    this.statusFilter = filter;
    this.toolbar.setActiveFilter(filter);
    this.render();
  }

  public setSelectedAgentFilter(agentId: string | null): void {
    if (this.selectedAgentFilter === agentId) return;
    this.selectedAgentFilter = agentId;
    this.lastSessionsFingerprint = "";
    this.render();
  }

  public setSearchQuery(query: string): void {
    this.searchQuery = query.trim();
    this.search.setQuery(this.searchQuery);
    this.render();
  }

  public openNewSession(agentId: string, openInNewTab = false): void {
    openNewSessionPage(this.options, agentId, openInNewTab);
  }

  public toggleAllProjects(): void {
    const projects = this.group(this.searchQuery, this.statusFilter, this.selectedAgentFilter, true);
    if (projects.length === 0) return;
    this.expansion.toggleAll(projects);
    this.render();
  }

  public updateOptions(newOptions: Partial<SidebarOptions>): void {
    Object.assign(this.options, newOptions);
  }

  public setRegisteredProjects(projects: readonly RegisteredProject[]): void {
    this.updateSessions(this.sessions, this.selection.key, this.knownAgents, projects);
  }

  public updateSnapshot(snapshot: { sessions: readonly ControlUiSession[]; loading: boolean; error: string | null; hasMore?: boolean; totalCount?: number }, selectedKey: string, knownAgents: KnownAgentsMap, projects: readonly RegisteredProject[], selectedAgentId?: string | null, projectAliases: ProjectAliases = {}): void {
    this.projectAliases = projectAliases;
    const acceptHostSelection = this.selection.acceptHostSelection(selectedKey, selectedAgentId ?? null);
    this.isLoading = snapshot.loading;
    this.currentError = snapshot.error;
    this.hasMore = Boolean(snapshot.hasMore);
    this.totalCount = snapshot.totalCount;
    this.footer.setPagination(this.hasMore, snapshot.loading);
    this.setFeedback(snapshot.error);
    this.updateSessions(snapshot.sessions, acceptHostSelection ? selectedKey : this.selection.key, knownAgents, projects);
  }

  public setBusy(keys: ReadonlySet<string>): void {
    this.busyKeys = keys;
    const fingerprint = JSON.stringify([Array.from(keys).sort(), this.isLoading]);
    if (this.busyFingerprint === fingerprint) return;
    this.busyFingerprint = fingerprint;
    for (const row of this.mainContent.querySelectorAll<HTMLElement>("[data-session-key]")) {
      const busy = keys.has(`session:${row.dataset.sessionIdentity}`);
      row.setAttribute("aria-busy", String(busy));
      for (const button of row.querySelectorAll<HTMLButtonElement>(".oc-session-action-btn")) button.disabled = busy;
    }
    const creating = Array.from(keys).some(key => key.startsWith("create:"));
    for (const button of this.element.querySelectorAll<HTMLButtonElement>(".oc-project-add-btn")) button.disabled = creating;
    for (const button of this.mainContent.querySelectorAll<HTMLButtonElement>(".oc-prune-btn")) {
      button.disabled = keys.has("prune") || Array.from(keys).some(key => key.startsWith("session:"));
    }
    this.footer.applyBusy(keys, this.isLoading);
  }

  public setFeedback(message: string | null): void {
    this.feedback.textContent = message || "";
    this.feedback.hidden = !message;
  }

  public setCatalogDiagnostic(state: CatalogDiagnosticState): void {
    this.toolbar.setCatalogDiagnostic(state);
  }

  public updateSessions(sessions: readonly ControlUiSession[], selectedKey?: string, knownAgents?: KnownAgentsMap, registeredProjects?: readonly RegisteredProject[]): void {
    this.sessions = sessions;
    if (knownAgents !== undefined) this.knownAgents = knownAgents;
    if (registeredProjects !== undefined) this.registeredProjects = registeredProjects;
    if (selectedKey !== undefined) this.setSelectedKey(selectedKey);
    this.render();
  }

  public setSelectedKey(key: string, agentId: string | null = this.selection.agentId): void {
    const selected = this.selection.select(this.sessions, key, agentId);
    if (!selected) return;
    const { session } = selected;
    if (session && revealSession(this.expansion, session, this.selection.identity, {
      knownAgents: this.knownAgents,
      registeredProjects: this.registeredProjects,
      projectAliases: this.projectAliases,
      groupAll: (identity) => this.group("", "all", null, false, identity),
    })) {
      this.expansion.save();
      this.render();
    }
    // A snoozed/archived conversation is listed only while open: membership follows selection.
    const dormant = this.dormantSelection(Date.now());
    if (dormant !== this.lastDormantSelection) {
      this.lastDormantSelection = dormant;
      this.render();
    }
    this.highlight.apply(this.selection.identity);
  }

  public setLoading(loading: boolean): void { this.isLoading = loading; this.render(); }
  public setError(error: string | null): void { this.currentError = error; this.setFeedback(error); this.render(); }

  public suspend(): void {
    if (this.presented && this.element.isConnected) this.contentScrollTop = this.mainContent.scrollTop;
    this.presented = false;
    this.element.dataset.presented = "false";
    this.toolbar.closeCatalogDetail();
    this.rail.suspend();
    this.picker.close();
    this.modal.close();
    // A suspended view must not keep window-level listeners alive.
    this.detachGlobalListeners();
    this.footer.clearPruneConfirmation();
  }

  public resume(presented = true): void {
    const wasPresented = this.presented;
    this.presented = presented;
    this.element.dataset.presented = String(presented);
    if (!presented) {
      if (wasPresented) this.suspend();
    } else {
      this.attachGlobalListeners();
      if (!wasPresented) this.render();
    }
  }

  public getScrollTop(): number {
    if (this.presented && this.element.isConnected) this.contentScrollTop = this.mainContent.scrollTop;
    return this.contentScrollTop;
  }

  public restoreScrollPosition(): void {
    this.mainContent.scrollTop = this.contentScrollTop;
  }

  public focus(): void {
    this.search.focus({ preventScroll: true });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rail.dispose();
    this.detachGlobalListeners();
    this.footer.clearPruneConfirmation();
    this.picker.close();
    this.modal.close();
    closeActiveContextMenu();
    this.contextMenuCloseDisposer?.();
    for (const dispose of this.avatarDisposers) {
      try {
        dispose();
      } catch {
        // A failing disposer must not block the rest of the teardown.
      }
    }
    this.avatarDisposers.clear();
    this.cards.disposeAll();
    this.highlight.clear();
    this.element.remove();
  }

  private render(): void {
    if (this.disposed) return;

    // Do not interrupt active user interactions (inline edit, context menus, agent picker, edit modals).
    // When the user finishes interaction, render will be triggered with the latest state.
    if (
      this.mainContent.querySelector('[data-editing="true"]') ||
      this.picker.isOpen ||
      this.modal.isOpen ||
      isContextMenuOpen()
    ) {
      this.needsRenderAfterInteraction = true;
      return;
    }
    this.needsRenderAfterInteraction = false;

    const now = Date.now();
    const fingerprint = JSON.stringify([visualSessionProjection(this.sessions, now, Boolean(this.searchQuery)),
      Array.from(this.knownAgents || []), this.registeredProjects, this.projectAliases,
      this.searchQuery, this.statusFilter, this.selectedAgentFilter, this.showArchived, this.dormantSelection(now),
      this.expansion.keys(), this.isLoading && !this.sessions.length,
      this.currentError && !this.sessions.length, this.hasMore, this.totalCount, Math.floor(Date.now() / 60000)]);
    if (fingerprint === this.lastSessionsFingerprint) return;
    this.lastSessionsFingerprint = fingerprint;
    const focused = document.activeElement as HTMLElement | null;
    const focusedRow = focused?.closest<HTMLElement>("[data-session-key]")?.dataset.sessionIdentity;
    const focusedClass = focused?.className;
    const scrollTop = this.scrollRestorePending ? this.contentScrollTop : this.mainContent.scrollTop;
    this.rail.render();
    this.cards.beginPass();
    // Assemble offscreen, then reconcile stable keyed branches rather than clearing the live tree.
    const nextContent = document.createElement("div");

    if (this.currentError && this.sessions.length === 0) {
      nextContent.appendChild(createErrorState(this.t, this.currentError, () => { void this.options.onRefresh(); }));
      this.commitContent(nextContent);
      return;
    }

    if (this.isLoading && this.sessions.length === 0) {
      nextContent.appendChild(createLoadingState());
      this.commitContent(nextContent);
      return;
    }

    const projects = this.group(this.searchQuery, this.statusFilter, this.selectedAgentFilter, true);

    // Hidden rows (archived/snoozed) are not part of the list, and shown archived rows are never
    // active, so none of them inflate the footer counters.
    this.footer.renderStats({
      projectCount: projects.length,
      visible: this.visibleSessions(),
      totalCount: this.totalCount,
      hasMore: this.hasMore,
    });

    if (projects.length === 0) {
      nextContent.appendChild(createEmptyState(this.t, this.searchQuery, this.selectedAgentFilter));
      this.commitContent(nextContent);
      return;
    }

    const isSearching = Boolean(this.searchQuery);
    // Regular code projects first, then the collapsible group of agent workspaces
    // (autonomous sessions with no associated project).
    for (const project of projects.filter((p) => !p.isAgentWorkspace)) {
      this.cards.renderCard(project, isSearching, nextContent);
    }
    const agentWorkspaces = projects.filter((p) => p.isAgentWorkspace);
    if (agentWorkspaces.length > 0) this.cards.renderAgentsGroup(agentWorkspaces, isSearching, nextContent);

    this.commitContent(nextContent);
    this.highlight.invalidate();
    this.highlight.apply(this.selection.identity);
    this.busyFingerprint = "";
    this.setBusy(this.busyKeys);
    this.mainContent.scrollTop = scrollTop;
    if (this.presented && this.element.isConnected) this.contentScrollTop = this.scrollRestorePending ? scrollTop : this.mainContent.scrollTop;
    if (this.sessions.length) this.scrollRestorePending = false;
    if (focusedRow && focusedClass) {
      const row = Array.from(this.mainContent.querySelectorAll<HTMLElement>("[data-session-key]")).find(el => el.dataset.sessionIdentity === focusedRow);
      const target = row && Array.from(row.querySelectorAll<HTMLElement>("button,input")).find(el => el.className === focusedClass);
      target?.focus({ preventScroll: true });
    }
  }

  private commitContent(next: HTMLElement): void {
    reconcileContent(this.mainContent, next, this.cards);
    this.highlight.reindex(this.mainContent, this.selection.identity);
    this.cards.sweep();
  }

  private getAllPrunableSessionItems(): SessionItem[] {
    return this.group("", "all", null, false)
      .flatMap(project => project.allSessions)
      .filter(session => isPrunableSession(session));
  }

  private openProjectEditModal(project?: ProjectNode | null): void {
    this.modal.close();
    this.picker.close();
    this.modal.open(project);
  }

  private selectSession(session: SessionItem): void {
    this.selection.beginLocal(session);
    this.setSelectedKey(session.key, session.agentId);
    this.options.onSelectSession(session);
  }
}
