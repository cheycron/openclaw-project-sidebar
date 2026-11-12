import { type Translator } from "../../i18n.ts";
import { type SessionItem } from "../../model/types.ts";
import { copyToClipboard } from "../clipboard.ts";
import { closeActiveContextMenu, setActiveContextMenu } from "./shared.ts";
import { SVG_BOT, SVG_CHECK, SVG_COPY, SVG_EDIT, SVG_PIN_OUTLINE, SVG_PIN_SOLID, SVG_TRASH, setIconLabel } from "../icons.ts";
import { type SessionRowActions } from "../session-row-actions.ts";

export function showSessionContextMenu(
  pos: { x: number; y: number } | HTMLElement,
  session: SessionItem,
  actions?: SessionRowActions,
  onStartRename?: () => void,
  t?: Translator,
  onDisposer?: (dispose: () => void) => void
): HTMLElement {
  closeActiveContextMenu();

  const menu = document.createElement("div");
  menu.className = "oc-context-menu";
  menu.setAttribute("role", "menu");

  const header = document.createElement("div");
  header.className = "oc-context-header";
  const agentTitle = document.createElement("span");
  agentTitle.className = "oc-context-agent-name";
  agentTitle.textContent = session.agentName;
  const sessionTitle = document.createElement("span");
  sessionTitle.className = "oc-context-session-title";
  sessionTitle.textContent = session.title;
  header.append(agentTitle, sessionTitle);
  menu.appendChild(header);

  // 1. Pin / Unpin
  if (actions?.onTogglePin) {
    const pinItem = document.createElement("button");
    pinItem.type = "button";
    pinItem.className = `oc-context-item oc-context-pin oc-action-pin ${session.pinned ? "is-pinned" : ""}`;
    pinItem.setAttribute("role", "menuitem");
    setIconLabel(pinItem, session.pinned ? SVG_PIN_SOLID : SVG_PIN_OUTLINE, session.pinned ? (t ? t("session.unpin") : "Unpin session") : (t ? t("session.pin") : "Pin session to top"));
    pinItem.onclick = (e) => {
      e.stopPropagation();
      closeActiveContextMenu();
      actions.onTogglePin?.(session);
    };
    menu.appendChild(pinItem);
  }

  // 2. Rename
  if (onStartRename) {
    const renameItem = document.createElement("button");
    renameItem.type = "button";
    renameItem.className = "oc-context-item oc-context-rename oc-action-rename";
    renameItem.setAttribute("role", "menuitem");
    setIconLabel(renameItem, SVG_EDIT, t ? t("session.rename") : "Rename session");
    renameItem.onclick = (e) => {
      e.stopPropagation();
      closeActiveContextMenu();
      onStartRename();
    };
    menu.appendChild(renameItem);
  }

  if (actions?.onSetColor && actions.resolveColor) {
    const colors = document.createElement("div");
    colors.className = "oc-context-colors";
    colors.setAttribute("role", "group");
    colors.setAttribute("aria-label", t ? t("session.color") : "Session color");
    const label = document.createElement("span");
    label.className = "oc-context-color-label";
    label.textContent = t ? t("session.color") : "Session color";
    colors.appendChild(label);
    const palette = document.createElement("div");
    palette.className = "oc-context-color-palette";
    // Gateway 2026.9.6 sessions.patch accepts these named colors (not custom hex).
    for (const color of ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan", null]) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "oc-context-color-swatch";
      swatch.dataset.color = color || "none";
      const name = t ? t(color ? `session.color.${color}` as any : "session.color.none") : color || "No color";
      swatch.title = name;
      swatch.setAttribute("aria-label", name);
      swatch.setAttribute("aria-pressed", String((session.color || null) === color));
      if (color) swatch.style.backgroundColor = actions.resolveColor(color);
      else swatch.textContent = "×";
      swatch.onclick = event => {
        event.stopPropagation();
        closeActiveContextMenu();
        actions.onSetColor?.(session, color);
      };
      palette.appendChild(swatch);
    }
    colors.appendChild(palette);
    menu.appendChild(colors);
  }

  // Divider
  const div1 = document.createElement("div");
  div1.className = "oc-context-divider";
  menu.appendChild(div1);

  // 3. Copy Session ID
  const copySessionItem = document.createElement("button");
  copySessionItem.type = "button";
  copySessionItem.className = "oc-context-item oc-context-copy-session oc-action-copy";
  copySessionItem.setAttribute("role", "menuitem");
  setIconLabel(copySessionItem, SVG_COPY, t ? t("session.copyId") : "Copy session ID");
  copySessionItem.onclick = async (e) => {
    e.stopPropagation();
    await copyToClipboard(session.key);
    actions?.onCopyId?.(session);
    copySessionItem.classList.add("is-copied");
    setIconLabel(copySessionItem, SVG_CHECK, t ? t("session.copiedId") : "ID copied!");
    setTimeout(() => {
      closeActiveContextMenu();
    }, 450);
  };
  menu.appendChild(copySessionItem);

  // 4. Copy Agent ID
  const copyAgentItem = document.createElement("button");
  copyAgentItem.type = "button";
  copyAgentItem.className = "oc-context-item oc-context-copy-agent";
  copyAgentItem.setAttribute("role", "menuitem");
  setIconLabel(copyAgentItem, SVG_BOT, t ? t("session.copyAgentId", { id: session.agentId }) : `Copy agent ID (${session.agentId})`);
  copyAgentItem.onclick = async (e) => {
    e.stopPropagation();
    await copyToClipboard(session.agentId);
    copyAgentItem.classList.add("is-copied");
    setIconLabel(copyAgentItem, SVG_CHECK, t ? t("session.copiedId") : "ID copied!");
    setTimeout(() => {
      closeActiveContextMenu();
    }, 450);
  };
  menu.appendChild(copyAgentItem);

  // 5. Delete Session (destructive)
  if (actions?.onDelete) {
    const div2 = document.createElement("div");
    div2.className = "oc-context-divider";
    menu.appendChild(div2);

    const deleteItem = document.createElement("button");
    deleteItem.type = "button";
    deleteItem.className = "oc-context-item is-danger oc-context-delete";
    deleteItem.setAttribute("role", "menuitem");
    setIconLabel(deleteItem, SVG_TRASH, t ? t("session.delete") : "Delete session");

    let confirming = false;
    deleteItem.onclick = (e) => {
      e.stopPropagation();
      if (!confirming) {
        confirming = true;
        deleteItem.classList.add("is-confirming");
        setIconLabel(deleteItem, SVG_CHECK, t ? t("session.deleteConfirm") : "Confirm?");
      } else {
        closeActiveContextMenu();
        actions.onDelete?.(session);
      }
    };
    menu.appendChild(deleteItem);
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
