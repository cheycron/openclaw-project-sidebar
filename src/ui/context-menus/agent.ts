import { createTranslator, type Translator } from "../../i18n.ts";
import { closeActiveContextMenu, setActiveContextMenu } from "./shared.ts";
import { SVG_BOT, SVG_PLUS, setIconLabel } from "../icons.ts";

export interface AgentContextMenuActions {
  onCreateSession: () => void;
  onToggleFilter?: () => void;
  isFiltered?: boolean;
}

export function showAgentContextMenu(
  pos: { x: number; y: number } | HTMLElement,
  agent: { id: string; name: string; activeCount: number; totalCount: number },
  actions: AgentContextMenuActions,
  t?: Translator,
  onDisposer?: (dispose: () => void) => void
): HTMLElement {
  closeActiveContextMenu();

  const menu = document.createElement("div");
  menu.className = "oc-context-menu oc-agent-context-menu";
  menu.setAttribute("role", "menu");

  const header = document.createElement("div");
  header.className = "oc-context-header";
  const title = document.createElement("span");
  title.className = "oc-context-session-title";
  title.textContent = agent.name;

  const countSubtitle = document.createElement("span");
  countSubtitle.className = "oc-context-session-subtitle";
  countSubtitle.style.fontSize = "10px";
  countSubtitle.style.opacity = "0.7";
  countSubtitle.style.display = "block";
  countSubtitle.style.marginTop = "2px";
  const tr = t ?? createTranslator("en");
  const activePart = agent.activeCount > 0 ? `${tr("project.activeCount", { count: agent.activeCount })} · ` : "";
  countSubtitle.textContent = `${activePart}${tr("project.sessionsCount", { count: agent.totalCount })}`;

  header.append(title, countSubtitle);
  menu.appendChild(header);

  // 1. New Session
  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "oc-context-item oc-agent-menu-add oc-project-add-btn";
  addBtn.setAttribute("role", "menuitem");
  const addLabel = t ? t("project.newSessionWithAgent", { name: agent.name }) : `New session with ${agent.name}`;
  setIconLabel(addBtn, SVG_PLUS, addLabel);
  addBtn.onclick = (e) => {
    e.stopPropagation();
    closeActiveContextMenu();
    actions.onCreateSession();
  };
  menu.appendChild(addBtn);

  // 2. Filter / Unfilter
  if (actions.onToggleFilter) {
    const filterBtn = document.createElement("button");
    filterBtn.type = "button";
    filterBtn.className = "oc-context-item oc-agent-menu-filter";
    filterBtn.setAttribute("role", "menuitem");
    const filterLabel = actions.isFiltered
      ? (t ? t("agentRail.clearFilterHint") : "Click to clear filter")
      : `Filtrar sesiones de ${agent.name}`;
    setIconLabel(filterBtn, SVG_BOT, filterLabel);
    filterBtn.onclick = (e) => {
      e.stopPropagation();
      closeActiveContextMenu();
      actions.onToggleFilter?.();
    };
    menu.appendChild(filterBtn);
  }

  // Positioning
  const winWidth = typeof window !== "undefined" && typeof window.innerWidth === "number" ? window.innerWidth : 1024;
  const winHeight = typeof window !== "undefined" && typeof window.innerHeight === "number" ? window.innerHeight : 768;

  let left = 10;
  let top = 10;
  if ("getBoundingClientRect" in pos) {
    const rect = pos.getBoundingClientRect();
    left = Math.max(10, Math.min(winWidth - 210, rect.right - 190));
    top = rect.bottom + 4;
  } else {
    left = Math.max(10, Math.min(winWidth - 210, pos.x ?? 10));
    top = Math.max(10, Math.min(winHeight - 230, pos.y ?? 10));
  }

  menu.style.position = "fixed";
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.zIndex = "100000";

  document.body.appendChild(menu);

  let justOpened = true;
  if (typeof setTimeout !== "undefined") {
    setTimeout(() => { justOpened = false; }, 0);
  } else {
    justOpened = false;
  }

  const onDocClick = (e: MouseEvent) => {
    if (justOpened) return;
    if (!menu.contains(e.target as Node)) {
      closeActiveContextMenu();
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      closeActiveContextMenu();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("click", onDocClick, { capture: true });
    document.addEventListener("contextmenu", onDocClick, { capture: true });
    document.addEventListener("keydown", onKeyDown);
  }

  const cleanup = () => {
    if (typeof document !== "undefined") {
      document.removeEventListener("click", onDocClick, { capture: true });
      document.removeEventListener("contextmenu", onDocClick, { capture: true });
      document.removeEventListener("keydown", onKeyDown);
    }
    menu.remove();
  };

  setActiveContextMenu(cleanup);
  if (onDisposer) {
    onDisposer(cleanup);
  }

  return menu;
}
