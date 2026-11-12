import { type Translator } from "../../i18n.ts";
import { type ProjectNode } from "../../model/types.ts";
import { closeActiveContextMenu, setActiveContextMenu } from "./shared.ts";
import { SVG_BROOM, SVG_CHECK, SVG_EDIT, SVG_PLUS, setIconLabel } from "../icons.ts";

export interface ProjectHeaderActions {
  onAddSession?: (e: MouseEvent) => void;
  onEditProject?: (e: MouseEvent) => void;
  onPruneTasks?: () => void;
  prunableCount?: number;
}

export function showProjectContextMenu(
  pos: { x: number; y: number } | HTMLElement,
  project: ProjectNode,
  actions: ProjectHeaderActions,
  t?: Translator,
  onDisposer?: (dispose: () => void) => void
): HTMLElement {
  closeActiveContextMenu();

  const menu = document.createElement("div");
  menu.className = "oc-context-menu oc-project-context-menu";
  menu.setAttribute("role", "menu");

  const header = document.createElement("div");
  header.className = "oc-context-header";
  const title = document.createElement("span");
  title.className = "oc-context-session-title";
  title.textContent = project.name;
  header.appendChild(title);
  menu.appendChild(header);

  // 1. New Session
  if (actions.onAddSession) {
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "oc-context-item oc-project-menu-add oc-project-add-btn";
    addBtn.setAttribute("role", "menuitem");
    const isAgent = Boolean(project.isAgentWorkspace && project.agentId && project.agentId !== "general" && project.agentId !== "system");
    const addLabel = isAgent
      ? (t ? t("project.newSessionWithAgent", { name: project.name }) : `New session with ${project.name}`)
      : (t ? t("project.newSession", { name: project.name }) : `New session in ${project.name}`);
    setIconLabel(addBtn, SVG_PLUS, addLabel);
    addBtn.onclick = (e) => {
      e.stopPropagation();
      closeActiveContextMenu();
      actions.onAddSession?.(e);
    };
    menu.appendChild(addBtn);
  }

  // 2. Edit Project
  if (actions.onEditProject) {
    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "oc-context-item oc-project-menu-edit oc-project-edit-btn";
    editBtn.setAttribute("role", "menuitem");
    setIconLabel(editBtn, SVG_EDIT, t ? t("project.editProject", { name: project.name }) : `Editar ${project.name}`);
    editBtn.onclick = (e) => {
      e.stopPropagation();
      closeActiveContextMenu();
      actions.onEditProject?.(e);
    };
    menu.appendChild(editBtn);
  }

  // 3. Clean Closed Tasks
  if (actions.onPruneTasks) {
    const div = document.createElement("div");
    div.className = "oc-context-divider";
    menu.appendChild(div);

    const prunableCount = actions.prunableCount || 0;
    const pruneBtn = document.createElement("button");
    pruneBtn.type = "button";
    pruneBtn.className = `oc-context-item oc-project-menu-prune oc-prune-btn ${prunableCount === 0 ? "is-disabled" : ""}`;
    pruneBtn.setAttribute("role", "menuitem");
    if (prunableCount === 0) pruneBtn.disabled = true;

    const pruneLabel = prunableCount > 0
      ? (t ? t("tasks.pruneTitleCount", { count: prunableCount }) : `Limpiar ${prunableCount} tareas cerradas`)
      : (t ? t("tasks.pruneTitle") : "Limpiar tareas cerradas (0)");

    setIconLabel(pruneBtn, SVG_BROOM, pruneLabel);
    pruneBtn.title = pruneLabel;

    let confirming = false;
    pruneBtn.onclick = (e) => {
      e.stopPropagation();
      if (prunableCount === 0) return;
      if (!confirming) {
        confirming = true;
        pruneBtn.classList.add("is-confirming");
        setIconLabel(pruneBtn, SVG_CHECK, t ? t("tasks.pruneConfirm") : "Delete?");
      } else {
        closeActiveContextMenu();
        actions.onPruneTasks?.();
      }
    };
    menu.appendChild(pruneBtn);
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

  return menu;
}
