import { type Translator } from "../i18n.ts";
import { sessionIdentity } from "../model/identity.ts";
import { type SessionItem } from "../model/types.ts";
import { createSessionRow } from "./session-row.ts";
import { type SessionRowActions } from "./session-row-actions.ts";

export interface SessionTreeRenderOptions {
  isSelected: (key: string) => boolean;
  isExpanded: (key: string) => boolean;
  onSelectSession: (session: SessionItem) => void;
  onToggleExpandSession: (session: SessionItem) => void;
  hostComponents?: any;
  basePath?: string;
  onDisposer?: (dispose: () => void) => void;
  actions?: SessionRowActions;
  t?: Translator;
}

export function createSessionTreeNode(
  session: SessionItem,
  options: SessionTreeRenderOptions
): HTMLElement {
  const container = document.createElement("div");
  container.className = `oc-session-tree-item ${session.depth > 0 ? "oc-item-delegated" : "oc-item-root"}`;
  container.dataset.sessionKey = session.key;
  container.dataset.sessionIdentity = sessionIdentity(session);

  const hasChildren = Boolean(session.children && session.children.length > 0);
  const isExpanded = hasChildren && options.isExpanded(sessionIdentity(session));

  const row = createSessionRow(
    session,
    options.isSelected(sessionIdentity(session)),
    () => options.onSelectSession(session),
    options.hostComponents,
    options.basePath,
    options.onDisposer,
    options.actions,
    options.t,
    hasChildren,
    isExpanded,
    () => options.onToggleExpandSession(session)
  );

  container.appendChild(row);

  if (hasChildren && isExpanded) {
    const childrenWrap = document.createElement("div");
    childrenWrap.className = "oc-session-children";
    for (const child of session.children) {
      childrenWrap.appendChild(createSessionTreeNode(child, options));
    }
    container.appendChild(childrenWrap);
  }

  return container;
}
