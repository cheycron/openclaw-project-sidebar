import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { KnownAgentsMap } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import type { SidebarOptions } from "./options.ts";
import { createAgentAvatar } from "../avatar.ts";
import { SVG_CHEVRON_DOWN, SVG_CLOSE, SVG_PLUS, SVG_USERS } from "./icons.ts";
import { collectRailAgents, type RailAgent } from "./rail-agents.ts";

export interface AgentRailState {
  disposed: boolean;
  knownAgents: KnownAgentsMap | undefined;
  visibleSessions: readonly ControlUiSession[];
  selectedAgentFilter: string | null;
}

export interface AgentRailDeps {
  t: Translator;
  options: SidebarOptions;
  getState: () => AgentRailState;
  /** Applies a new agent filter (null clears it) and re-renders the list. */
  setAgentFilter: (agentId: string | null) => void;
  openNewSession: (agentId: string, openInNewTab: boolean) => void;
}

/** Agent filter rail: a toggle bar plus a dropdown panel listing agents with live counts. */
export class AgentRail {
  public readonly element: HTMLElement;
  private panelOpen = false;
  private fingerprint = "";
  private panelCleanup: (() => void) | null = null;
  private readonly disposers = new Set<() => void>();

  constructor(private readonly deps: AgentRailDeps) {
    this.element = document.createElement("div");
    this.element.className = "oc-agent-rail";
    this.element.setAttribute("role", "region");
    this.element.setAttribute("aria-label", deps.t("agentRail.ariaLabel"));
  }

  public render(): void {
    const { t, options } = this.deps;
    const state = this.deps.getState();
    if (state.disposed) {
      this.element.style.display = "none";
      return;
    }

    const agents = collectRailAgents(state.knownAgents, state.visibleSessions, options.basePath);
    const fingerprint = JSON.stringify([agents, state.selectedAgentFilter, this.panelOpen]);
    if (fingerprint === this.fingerprint) return;
    this.fingerprint = fingerprint;
    this.releasePanel();
    this.element.replaceChildren();
    if (agents.length === 0) {
      this.element.style.display = "none";
      return;
    }
    this.element.style.display = "flex";

    this.element.appendChild(this.createToggleBar(agents.length, state.selectedAgentFilter));

    // Always present in the DOM for tests / a11y; hidden while closed.
    const panel = document.createElement("div");
    panel.className = "oc-agent-dropdown-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", t("agentRail.ariaLabel"));
    if (!this.panelOpen) panel.style.display = "none";

    const list = document.createElement("div");
    list.className = "oc-agent-grid oc-agent-list";
    for (const agent of agents) list.appendChild(this.createAgentRow(agent, state.selectedAgentFilter === agent.id));
    panel.appendChild(list);
    this.element.appendChild(panel);

    if (this.panelOpen) this.watchOutsideInteraction();
  }

  /** The view was hidden: close the panel and drop its listeners without re-rendering. */
  public suspend(): void {
    this.panelOpen = false;
    this.fingerprint = "";
    this.panelCleanup?.();
    this.panelCleanup = null;
    this.element.querySelector<HTMLElement>(".oc-agent-dropdown-panel")?.style.setProperty("display", "none");
    this.element.querySelector(".oc-agent-toggle-bar")?.setAttribute("aria-expanded", "false");
    this.element.querySelector(".oc-agent-toggle-bar")?.classList.remove("is-expanded");
  }

  public dispose(): void {
    this.releasePanel();
  }

  private releasePanel(): void {
    this.panelCleanup?.();
    this.panelCleanup = null;
    for (const dispose of this.disposers) dispose();
    this.disposers.clear();
  }

  private closePanel(restoreFocus = false): void {
    this.panelOpen = false;
    this.render();
    if (restoreFocus) this.element.querySelector<HTMLButtonElement>(".oc-agent-toggle-bar")?.focus();
  }

  private createToggleBar(agentCount: number, filter: string | null): HTMLButtonElement {
    const { t } = this.deps;
    const toggleBar = document.createElement("button");
    toggleBar.type = "button";
    toggleBar.className = `oc-agent-toggle-bar ${this.panelOpen ? "is-expanded" : ""} ${filter ? "has-filter" : ""}`;
    toggleBar.setAttribute("aria-haspopup", "dialog");
    toggleBar.setAttribute("aria-expanded", this.panelOpen ? "true" : "false");

    const left = document.createElement("div");
    left.className = "oc-agent-toggle-left";
    const icon = document.createElement("span");
    icon.className = "oc-agent-toggle-icon";
    icon.innerHTML = SVG_USERS;
    const label = document.createElement("span");
    label.className = "oc-agent-toggle-label";
    label.textContent = t("agentRail.toggleButton");
    const badge = document.createElement("span");
    badge.className = "oc-agent-toggle-badge";
    badge.textContent = String(agentCount);
    left.append(icon, label, badge);

    const right = document.createElement("div");
    right.className = "oc-agent-toggle-right";
    if (filter) {
      const clear = document.createElement("span");
      clear.className = "oc-agent-toggle-clear";
      clear.title = t("agentRail.clear");
      clear.innerHTML = SVG_CLOSE;
      clear.onclick = (event) => {
        event.stopPropagation();
        this.deps.setAgentFilter(null);
      };
      right.appendChild(clear);
    }
    const chevron = document.createElement("span");
    chevron.className = `oc-agent-toggle-chevron ${this.panelOpen ? "is-expanded" : ""}`;
    chevron.innerHTML = SVG_CHEVRON_DOWN;
    right.appendChild(chevron);

    toggleBar.append(left, right);
    toggleBar.onclick = () => {
      this.panelOpen = !this.panelOpen;
      this.render();
    };
    return toggleBar;
  }

  private createAgentRow(agent: RailAgent, isSelected: boolean): HTMLElement {
    const { t, options } = this.deps;
    const isActive = agent.activeCount > 0;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.agentId = agent.id;
    button.className = `oc-agent-rail-btn ${isSelected ? "is-selected" : ""} ${isActive ? "is-active-agent" : "is-inactive-agent"}`;
    const statusText = isActive ? t("agentRail.activeCount", { count: agent.activeCount }) : t("agentRail.noActive");
    button.setAttribute("aria-label", `${agent.name}${agent.role ? `, ${agent.role}` : ""} (${statusText})`);
    button.setAttribute("aria-pressed", String(isSelected));

    const avatarWrap = document.createElement("div");
    avatarWrap.className = "oc-agent-card-avatar-wrap";
    const avatar = createAgentAvatar(
      { agentId: agent.id, name: agent.name, avatarUrl: agent.avatarUrl, emoji: agent.emoji, theme: agent.theme },
      "sm",
      options.hostComponents,
      options.basePath,
      (dispose: () => void) => { this.disposers.add(dispose); }
    );
    if (isActive) avatar.classList.add("is-running");
    avatarWrap.appendChild(avatar);
    button.appendChild(avatarWrap);

    const name = document.createElement("span");
    name.className = "oc-agent-rail-name";
    name.textContent = agent.name;
    const copy = document.createElement("span");
    copy.className = "oc-agent-rail-copy";
    copy.appendChild(name);
    if (agent.role) {
      const role = document.createElement("span");
      role.className = "oc-agent-rail-role";
      role.textContent = agent.role;
      copy.appendChild(role);
    }
    button.appendChild(copy);

    if (isActive) {
      const activeBadge = document.createElement("span");
      activeBadge.className = "oc-agent-rail-active-badge";
      activeBadge.textContent = String(agent.activeCount);
      activeBadge.setAttribute("aria-hidden", "true");
      avatarWrap.appendChild(activeBadge);
    }

    // Left click toggles the filter.
    button.onclick = (event) => {
      event.stopPropagation();
      this.panelOpen = false;
      this.deps.setAgentFilter(this.deps.getState().selectedAgentFilter === agent.id ? null : agent.id);
    };

    // Middle click opens the new-session page for this agent in a new tab. Browsers fire either
    // auxclick or mouseup depending on platform, so a short latch avoids opening twice.
    let middleClickHandled = false;
    const onMiddleClick = (event: MouseEvent) => {
      if (event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      if (middleClickHandled) return;
      middleClickHandled = true;
      setTimeout(() => { middleClickHandled = false; }, 100);
      this.deps.openNewSession(agent.id, true);
    };
    button.addEventListener("mousedown", (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    });
    button.addEventListener("auxclick", onMiddleClick);
    button.addEventListener("mouseup", onMiddleClick);

    const row = document.createElement("div");
    row.className = `oc-agent-dropdown-row ${isSelected ? "is-selected" : ""}`;
    const create = document.createElement("button");
    create.type = "button";
    create.className = "oc-agent-new-session-btn";
    create.dataset.agentId = agent.id;
    create.innerHTML = SVG_PLUS;
    create.title = t("project.newSessionWithAgent", { name: agent.name });
    create.setAttribute("aria-label", create.title);
    create.onclick = (event) => {
      event.stopPropagation();
      this.panelOpen = false;
      this.render();
      this.deps.openNewSession(agent.id, false);
    };
    row.append(button, create);
    return row;
  }

  private watchOutsideInteraction(): void {
    const outside = (event: Event) => {
      if (!this.element.contains(event.target as Node)) this.closePanel();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); this.closePanel(true); }
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", keyboard);
    this.panelCleanup = () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", keyboard);
    };
  }
}
