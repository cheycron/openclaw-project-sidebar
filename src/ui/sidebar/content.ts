import type { Translator } from "../../i18n.ts";

/** Minimal surface the reconciler needs from the project-card cache. */
export interface RetainedCards {
  liveElement(projectId: string): HTMLElement | undefined;
}

/**
 * Makes `live` match `next` while keeping stable keyed branches (agents group, cached project
 * cards) in the live tree. `next` holds placeholders (`data-retained-*`) for unchanged branches;
 * they are resolved here, at commit time, so retained avatars never leave the live DOM.
 */
export function reconcileContent(live: HTMLElement, next: HTMLElement, cards: RetainedCards): void {
  const oldGroup = live.querySelector<HTMLElement>(".oc-agents-group-card");
  const newGroup = next.querySelector<HTMLElement>(".oc-agents-group-card");
  const reconcile = (target: HTMLElement, desired: Node[]) => {
    let cursor = target.firstChild;
    for (let node of desired) {
      if (node instanceof HTMLElement && node.dataset.retainedGroup && oldGroup) {
        node = oldGroup;
      } else if (node instanceof HTMLElement && node.dataset.retainedProject) {
        node = cards.liveElement(node.dataset.retainedProject)!;
      }
      if (node === cursor) cursor = cursor.nextSibling;
      else target.insertBefore(node, cursor);
    }
    while (cursor) { const following = cursor.nextSibling; target.removeChild(cursor); cursor = following; }
  };
  if (oldGroup && newGroup) {
    const oldBody = oldGroup.querySelector<HTMLElement>(".oc-agents-group-body");
    const newBody = newGroup.querySelector<HTMLElement>(".oc-agents-group-body");
    oldGroup.className = newGroup.className;
    const header = newGroup.firstElementChild!;
    if (oldBody && newBody) {
      reconcile(oldBody, Array.from(newBody.childNodes));
      reconcile(oldGroup, [header, oldBody]);
    } else {
      if (newBody) reconcile(newBody, Array.from(newBody.childNodes));
      reconcile(oldGroup, Array.from(newGroup.childNodes));
    }
    const placeholder = document.createElement("div");
    placeholder.dataset.retainedGroup = "agents";
    newGroup.replaceWith(placeholder);
  } else if (newGroup) {
    const body = newGroup.querySelector<HTMLElement>(".oc-agents-group-body");
    if (body) reconcile(body, Array.from(body.childNodes));
  }
  reconcile(live, Array.from(next.childNodes));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function createErrorState(t: Translator, message: string, onRetry: () => void): HTMLElement {
  const box = document.createElement("div");
  box.className = "oc-state-box oc-error-box";
  box.innerHTML = `
        <p class="oc-state-title">${escapeHtml(t("error.title"))}</p>
        <p class="oc-state-msg">${escapeHtml(message)}</p>
      `;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "oc-btn-retry";
  retry.textContent = t("error.retry");
  retry.onclick = onRetry;
  box.appendChild(retry);
  return box;
}

export function createLoadingState(): HTMLElement {
  const skeleton = document.createElement("div");
  skeleton.className = "oc-loading-skeleton";
  for (let i = 0; i < 5; i++) {
    const row = document.createElement("div");
    row.className = "oc-skeleton-card";
    skeleton.appendChild(row);
  }
  return skeleton;
}

export function createEmptyState(t: Translator, searchQuery: string, agentFilter: string | null): HTMLElement {
  const box = document.createElement("div");
  box.className = "oc-state-box oc-empty-box";
  const [title, message] = searchQuery
    ? [t("empty.noResultsTitle"), t("empty.noResultsQuery", { query: searchQuery })]
    : agentFilter
    ? [t("empty.noSessionsTitle"), t("empty.noSessionsAgent")]
    : [t("empty.noSessionsTitle"), t("empty.noSessionsFilter")];
  box.innerHTML = `<p class="oc-state-title">${escapeHtml(title)}</p><p class="oc-state-msg">${escapeHtml(message)}</p>`;
  return box;
}
