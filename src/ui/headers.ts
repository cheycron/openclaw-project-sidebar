import { type Translator } from "../i18n.ts";
import { type ProjectNode } from "../model/types.ts";
import { createAgentAvatar } from "./avatar.ts";
import { type ProjectHeaderActions, showProjectContextMenu } from "./context-menus/project.ts";
import { SVG_CHEVRON, SVG_CHEVRON_DOWN, SVG_MORE } from "./icons.ts";

/**
 * Accordion Header for a Project.
 * Clean, flat, with no folder icon and with [+] button to create new session.
 */

export function createProjectAccordionHeader(
  project: ProjectNode,
  isExpanded: boolean,
  onToggle: () => void,
  actions?: ProjectHeaderActions | ((e: MouseEvent) => void),
  legacyEditProject?: (e: MouseEvent) => void,
  t?: Translator,
  onDisposer?: (dispose: () => void) => void,
  hostComponents?: any,
  basePath?: string,
  navigation?: { onOpenMain: () => void; canExpand: boolean }
): HTMLElement {
  const resolvedActions: ProjectHeaderActions | undefined =
    typeof actions === "function"
      ? { onAddSession: actions, onEditProject: legacyEditProject }
      : actions;

  const header = document.createElement("div");
  header.className = `oc-accordion-header oc-project-card-header ${isExpanded ? "is-expanded" : "is-collapsed"}`;

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "oc-project-toggle-btn";
  if (!navigation) toggleBtn.setAttribute("aria-expanded", String(isExpanded));
  else toggleBtn.classList.add("oc-agent-main-btn");

  const chevron = document.createElement("span");
  chevron.className = "oc-accordion-chevron";
  chevron.innerHTML = SVG_CHEVRON;

  const title = document.createElement("span");
  title.className = "oc-project-card-title";
  title.textContent = project.name;

  if (project.isAgentWorkspace && project.agentId && project.agentId !== "general" && project.agentId !== "system") {
    const avatar = createAgentAvatar(
      {
        agentId: project.agentId,
        name: project.name,
        avatarUrl: project.avatarUrl,
        emoji: project.emoji,
        theme: project.theme,
      },
      "md",
      hostComponents,
      basePath,
      onDisposer
    );
    avatar.classList.add("oc-project-agent-avatar");
    if (project.activeSessions > 0) {
      avatar.classList.add("is-running");
    }

    const avatarWrap = document.createElement("div");
    avatarWrap.className = "oc-agent-header-avatar-wrap";
    avatarWrap.appendChild(avatar);

    const chevronOverlay = document.createElement("span");
    chevronOverlay.className = `oc-avatar-dropdown-chevron oc-accordion-chevron ${isExpanded ? "is-expanded" : ""}`;
    chevronOverlay.innerHTML = SVG_CHEVRON_DOWN;
    if (navigation?.canExpand) {
      // Reuse the session avatar disclosure: avatar and name are sibling controls.
      const avatarButton = document.createElement("button");
      avatarButton.type = "button";
      avatarButton.className = `oc-session-avatar-wrap oc-delegation-btn oc-agent-sessions-toggle ${isExpanded ? "is-expanded" : "is-collapsed"}`;
      avatarButton.setAttribute("aria-expanded", String(isExpanded));
      avatarButton.setAttribute("aria-label", t ? t("project.otherSessions", { name: project.name }) : `Other sessions with ${project.name}`);
      avatarButton.title = avatarButton.getAttribute("aria-label")!;
      chevronOverlay.className = `oc-avatar-dropdown-chevron oc-session-chevron ${isExpanded ? "is-expanded" : ""}`;
      avatarButton.append(avatar, chevronOverlay);
      avatarButton.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      };
      header.appendChild(avatarButton);
      toggleBtn.appendChild(title);
    } else {
      if (!navigation) avatarWrap.appendChild(chevronOverlay);
      toggleBtn.append(avatarWrap, title);
    }
  } else {
    toggleBtn.append(chevron, title);
  }

  toggleBtn.onclick = (e) => {
    e.preventDefault();
    if (navigation) navigation.onOpenMain();
    else onToggle();
  };

  const right = document.createElement("div");
  right.className = "oc-accordion-right";

  if (project.activeSessions > 0) {
    const activeBadge = document.createElement("span");
    activeBadge.className = "oc-pill-badge oc-pill-active oc-pill-compact";
    activeBadge.innerHTML = `<span class="oc-pulse-dot"></span><span>${project.activeSessions}</span>`;
    activeBadge.title = t ? t("project.activeCount", { count: project.activeSessions }) : `${project.activeSessions} activa(s)`;
    right.appendChild(activeBadge);
  }

  const countBadge = document.createElement("span");
  countBadge.className = "oc-pill-badge oc-pill-count oc-pill-compact";
  countBadge.textContent = String(project.totalSessions);
  countBadge.title = t ? t("project.sessionsCount", { count: project.totalSessions }) : `${project.totalSessions} sessions`;
  right.appendChild(countBadge);

  if (resolvedActions) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "oc-btn-card-action oc-project-more-btn";
    moreBtn.innerHTML = SVG_MORE;
    moreBtn.title = t ? t("session.moreOptions") : "More options…";
    moreBtn.onclick = (e) => {
      e.stopPropagation();
      showProjectContextMenu(moreBtn, project, resolvedActions, t, onDisposer);
    };
    right.appendChild(moreBtn);

    header.oncontextmenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      showProjectContextMenu({ x: e.clientX, y: e.clientY }, project, resolvedActions, t, onDisposer);
    };
  }

  header.append(toggleBtn, right);

  header.onclick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest(".oc-accordion-right")) return;
    if ((e.target as HTMLElement).closest(".oc-project-toggle-btn")) return;
    e.preventDefault();
    if (navigation) navigation.onOpenMain();
    else onToggle();
  };

  return header;
}
