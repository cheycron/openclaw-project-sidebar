import { type Translator } from "../i18n.ts";
import { sessionIdentity } from "../model/identity.ts";
import { type SessionItem } from "../model/types.ts";
import { createAgentAvatar } from "./avatar.ts";
import { showSessionContextMenu } from "./context-menus/session.ts";
import { type SessionRowActions } from "./session-row-actions.ts";
import { SVG_CHECK, SVG_CHEVRON_DOWN, SVG_CLOSE, SVG_MORE, SVG_PIN, SVG_TRASH, setIconLabel } from "./icons.ts";

/**
 * Clean Session Row Item: {avatar} {nombre_agente}: {nombre_sesion}
 */
export function createSessionRow(
  session: SessionItem,
  isSelected: boolean,
  onSelect: () => void,
  hostComponents?: any,
  resolvedBasePath = "/",
  resolvedOnDisposer?: (dispose: () => void) => void,
  resolvedActions?: SessionRowActions,
  t?: Translator,
  hasChildren = false,
  isExpanded = false,
  onToggleExpand?: () => void
): HTMLElement {
  const isSelfRunning = Boolean(session.hasActiveRun || session.status === "running" || session.status === "queued");
  const isRunning = isSelfRunning || Boolean(session.hasActiveChildRun);
  const isDirect = session.isDirect;

  const row = document.createElement("div");
  row.dataset.sessionKey = session.key;
  row.dataset.sessionIdentity = sessionIdentity(session);
  row.className = `oc-session-card ${isSelected ? "is-selected" : ""} ${isRunning ? "is-running" : ""} ${session.hasActiveChildRun ? "has-active-child" : ""} ${session.unread ? "is-unread" : ""} ${session.archived ? "is-archived" : ""} ${session.snoozedUntil ? "is-snoozed" : ""} ${!isDirect ? "is-internal" : "is-direct"} ${session.depth > 0 ? "is-delegation" : "is-root"}`;

  // Resolve the host's palette/custom hex without accepting arbitrary CSS input.
  const appearanceColor = hostComponents?.resolveAppearanceColor?.(session.color);
  if (appearanceColor) {
    row.classList.add("has-session-color");
    row.style.setProperty("--oc-session-color", appearanceColor);
  }

  // Mini agent avatar with activity badge
  const avatar = createAgentAvatar(
    {
      agentId: session.agentId,
      name: session.agentName,
      avatarUrl: session.avatarUrl,
      emoji: session.emoji,
      theme: session.theme,
    },
    session.depth > 0 ? "sm" : "md",
    hostComponents,
    resolvedBasePath,
    resolvedOnDisposer
  );

  if (isRunning) {
    avatar.classList.add("is-running");
  } else if (session.status === "error" || session.status === "failed") {
    avatar.classList.add("is-error");
  } else if (session.unread) {
    avatar.classList.add("is-unread");
  }

  // Avatar wrapper / Dropdown trigger if session has subagents
  let avatarElement: HTMLElement;
  if (hasChildren && session.children && session.children.length > 0) {
    const delegBtn = document.createElement("button");
    delegBtn.type = "button";
    delegBtn.className = `oc-session-avatar-wrap oc-delegation-btn oc-delegation-badge ${isExpanded ? "is-expanded" : "is-collapsed"} ${session.hasActiveChildRun ? "has-active" : ""}`;
    const delegTitle = isExpanded
      ? (t ? t("session.collapseDelegations") : "Ocultar delegaciones")
      : (t ? t("session.expandDelegations") : "Ver delegaciones");
    delegBtn.title = `${delegTitle} (${session.children.length})`;
    delegBtn.setAttribute("aria-label", `${delegTitle} (${session.children.length})`);

    delegBtn.appendChild(avatar);

    const chevronOverlay = document.createElement("span");
    chevronOverlay.className = `oc-avatar-dropdown-chevron oc-session-chevron ${isExpanded ? "is-expanded" : ""}`;
    chevronOverlay.innerHTML = SVG_CHEVRON_DOWN;
    delegBtn.appendChild(chevronOverlay);

    if (session.hasActiveChildRun) {
      const pulseDot = document.createElement("span");
      pulseDot.className = "oc-pulse-dot";
      delegBtn.appendChild(pulseDot);
    }

    delegBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onToggleExpand?.();
    };

    avatarElement = delegBtn;
  } else {
    const iconWrapper = document.createElement("div");
    iconWrapper.className = "oc-session-avatar-wrap";
    iconWrapper.appendChild(avatar);
    iconWrapper.onclick = (e) => {
      e.preventDefault();
      if (row.dataset.editing) return;
      onSelect();
    };
    avatarElement = iconWrapper;
  }

  // Session content: Row 1 = Agent Name (bold); Row 2 = Description / Title (smaller font)
  const content = document.createElement("div");
  content.className = "oc-session-content";

  // Row 1: Agent name in bold
  const titleWrap = document.createElement("div");
  titleWrap.className = "oc-session-card-title";

  const agentPrefix = document.createElement("strong");
  agentPrefix.className = "oc-session-agent-name";
  agentPrefix.textContent = session.agentName;
  titleWrap.appendChild(agentPrefix);

  content.appendChild(titleWrap);

  // Row 2: Session description or title (much smaller font)
  const descWrap = document.createElement("div");
  descWrap.className = "oc-session-desc-row";

  const titleText = document.createElement("span");
  titleText.className = "oc-session-title-text";
  titleText.textContent = session.title;
  descWrap.appendChild(titleText);

  // Search snippet if matched by message text
  if (session.lastMessageSnippet) {
    const snippetEl = document.createElement("span");
    snippetEl.className = "oc-session-snippet";
    snippetEl.textContent = `💬 ${session.lastMessageSnippet}`;
    descWrap.appendChild(snippetEl);
  }

  content.appendChild(descWrap);

  // Trailing metadata: origin badge (for internal), relative time, pinned star
  const meta = document.createElement("div");
  meta.className = "oc-session-meta";

  if (!isDirect && session.depth === 0) {
    const originBadge = document.createElement("span");
    originBadge.className = `oc-origin-badge oc-badge-${session.originKind}`;
    originBadge.textContent = session.originLabel;
    meta.appendChild(originBadge);
  }

  if (session.pinned) {
    const pin = document.createElement("span");
    pin.className = "oc-pin-icon";
    pin.innerHTML = SVG_PIN;
    pin.title = t ? t("session.pinnedTitle") : "Pinned session";
    meta.appendChild(pin);
  }

  if (session.archived) {
    const archivedBadge = document.createElement("span");
    archivedBadge.className = "oc-state-badge oc-badge-archived";
    archivedBadge.textContent = "🗄";
    archivedBadge.title = t ? t("session.archivedTitle") : "Archivada";
    archivedBadge.setAttribute("role", "img");
    archivedBadge.setAttribute("aria-label", archivedBadge.title);
    meta.appendChild(archivedBadge);
  }

  if (session.snoozedUntil) {
    const snoozedBadge = document.createElement("span");
    snoozedBadge.className = "oc-state-badge oc-badge-snoozed";
    snoozedBadge.textContent = "💤";
    const wake = new Date(session.snoozedUntil).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
    snoozedBadge.title = t ? t("session.snoozedUntil", { time: wake }) : `Pospuesta hasta ${wake}`;
    snoozedBadge.setAttribute("role", "img");
    snoozedBadge.setAttribute("aria-label", snoozedBadge.title);
    meta.appendChild(snoozedBadge);
  }

  if (session.unread) {
    const unreadPill = document.createElement("span");
    unreadPill.className = "oc-pill-badge oc-pill-messages";
    unreadPill.textContent = "💬";
    meta.appendChild(unreadPill);
  }

  if (session.timeAgo) {
    const time = document.createElement("span");
    time.className = "oc-session-time";
    time.textContent = session.timeAgo;
    meta.appendChild(time);
  }

  // Quick actions on hover
  const actionsWrapper = document.createElement("div");
  actionsWrapper.className = "oc-session-actions";

  function startInlineEdit() {
    if (row.dataset.editing) return;
    row.dataset.editing = "true";
    row.classList.add("is-editing");
    if (avatarElement) avatarElement.style.display = "none";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "oc-inline-rename-input";
    input.value = session.title;

    // Snapshot existing hover action nodes
    const normalActionNodes = Array.from(actionsWrapper.children);
    actionsWrapper.innerHTML = "";
    actionsWrapper.classList.add("is-editing-actions");

    const editWrapper = document.createElement("div");
    editWrapper.className = "oc-session-edit-wrap";

    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      delete row.dataset.editing;
      row.classList.remove("is-editing");
      if (avatarElement) avatarElement.style.display = "";

      const val = input.value.trim();
      if (save && val && val !== session.title && resolvedActions?.onRename) {
        resolvedActions.onRename(session, val);
      }

      input.replaceWith(titleText);
      selectButton.hidden = false;
      editWrapper.replaceWith(selectButton);
      selectButton.append(content, meta);

      // Restore normal hover actions
      actionsWrapper.innerHTML = "";
      actionsWrapper.classList.remove("is-editing-actions");
      for (const node of normalActionNodes) {
        actionsWrapper.appendChild(node);
      }

      row.dispatchEvent(new Event("rename-finished", { bubbles: true }));
    };

    // 1. Save button
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "oc-session-action-btn oc-action-save";
    saveBtn.title = t ? t("session.saveRename") : "Guardar";
    saveBtn.innerHTML = SVG_CHECK;
    saveBtn.onmousedown = (e) => e.preventDefault();
    saveBtn.onclick = (e) => {
      e.stopPropagation();
      finish(true);
    };
    actionsWrapper.appendChild(saveBtn);

    // 2. Delete button (inside edit mode)
    if (resolvedActions?.onDelete) {
      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "oc-session-action-btn oc-action-delete";
      deleteBtn.title = t ? t("session.delete") : "Delete session";
      deleteBtn.innerHTML = SVG_TRASH;

      let isConfirming = false;
      let confirmTimer: ReturnType<typeof setTimeout> | null = null;
      resolvedOnDisposer?.(() => {
        if (confirmTimer) clearTimeout(confirmTimer);
      });

      deleteBtn.onmousedown = (e) => e.preventDefault();
      deleteBtn.onclick = (e) => {
        e.stopPropagation();
        if (!isConfirming) {
          isConfirming = true;
          deleteBtn.classList.add("is-confirming");
          deleteBtn.title = t ? t("session.deleteConfirm") : "Click to confirm deletion";
          setIconLabel(deleteBtn, SVG_CHECK, t ? t("session.deleteConfirm") : "Delete?");
          confirmTimer = setTimeout(() => {
            isConfirming = false;
            deleteBtn.classList.remove("is-confirming");
            deleteBtn.title = t ? t("session.delete") : "Delete session";
            deleteBtn.innerHTML = SVG_TRASH;
          }, 3500);
        } else {
          if (confirmTimer) clearTimeout(confirmTimer);
          isConfirming = false;
          deleteBtn.classList.remove("is-confirming");
          deleteBtn.innerHTML = SVG_TRASH;
          row.setAttribute("aria-busy", "true");
          finish(false);
          resolvedActions?.onDelete?.(session);
        }
      };
      actionsWrapper.appendChild(deleteBtn);
    }

    // 3. Cancel button
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "oc-session-action-btn oc-action-cancel";
    cancelBtn.title = t ? t("session.cancelRename") : "Cancelar";
    cancelBtn.innerHTML = SVG_CLOSE;
    cancelBtn.onmousedown = (e) => e.preventDefault();
    cancelBtn.onclick = (e) => {
      e.stopPropagation();
      finish(false);
    };
    actionsWrapper.appendChild(cancelBtn);

    input.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") finish(true);
      if (ev.key === "Escape") finish(false);
    };
    input.onclick = (ev) => ev.stopPropagation();
    input.ondblclick = (ev) => ev.stopPropagation();
    input.onblur = () => finish(true);

    titleText.replaceWith(input);
    selectButton.hidden = true;
    selectButton.replaceWith(editWrapper);
    editWrapper.append(content);
    input.focus();
    input.select();
  }

  // Allow triggering edit mode programmatically
  row.addEventListener("start-rename", () => startInlineEdit());

  if (resolvedActions) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "oc-session-action-btn oc-action-more";
    moreBtn.title = t ? t("session.moreOptions") : "More options…";
    moreBtn.setAttribute("aria-label", t ? t("session.moreOptions") : "More options…");
    moreBtn.innerHTML = SVG_MORE;
    moreBtn.onclick = (e) => {
      e.stopPropagation();
      showSessionContextMenu(moreBtn, session, resolvedActions, startInlineEdit, t, resolvedOnDisposer);
    };
    actionsWrapper.appendChild(moreBtn);
  }

  const selectButton = document.createElement("button");
  selectButton.type = "button";
  selectButton.className = "oc-session-select";
  selectButton.setAttribute("aria-label", `${session.agentName}: ${session.title}`);
  selectButton.append(content, meta);

  row.append(avatarElement);
  row.append(selectButton);
  row.append(actionsWrapper);

  row.oncontextmenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    showSessionContextMenu({ x: e.clientX, y: e.clientY }, session, resolvedActions, startInlineEdit, t, resolvedOnDisposer);
  };

  selectButton.onclick = (e) => {
    e.preventDefault();
    if (row.dataset.editing) return;
    onSelect();
  };

  row.onclick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest(".oc-session-actions")) return;
    if ((e.target as HTMLElement).closest(".oc-delegation-btn")) return;
    if ((e.target as HTMLElement).closest(".oc-session-select")) return;
    if (row.dataset.editing) return;
    e.preventDefault();
    onSelect();
  };

  selectButton.ondblclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (resolvedActions?.onRename || resolvedActions?.onDelete) {
      startInlineEdit();
    }
  };

  return row;
}
