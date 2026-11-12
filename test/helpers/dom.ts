import { parseHTML } from "linkedom";
import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { bundle } from "./bundle.ts";

/** The bundled view, loosely typed: tests pass partial rows/options but still get a real DOM `element`. */
export interface LooseView { element: HTMLElement; [member: string]: any }
const sidebar = await bundle<{ ProjectSidebarView: new (options: Record<string, any>) => LooseView; closeActiveContextMenu(): void }>("src/ui/sidebar.ts");
export const { ProjectSidebarView, closeActiveContextMenu } = sidebar;

/** Fresh linkedom document + in-memory localStorage installed as globals; returns handles. */
export function dom() {
  closeActiveContextMenu();
  const { window, document } = parseHTML("<html><body></body></html>");
  const storage = new Map<string, string>();
  Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, Event: window.Event,
    localStorage: { getItem: (key: string) => storage.get(key) || null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) } });
  window.HTMLInputElement.prototype.select = () => {};
  return { window, document, storage };
}

export const row = (key: string, extra: Record<string, unknown> = {}) => ({ key, agentId: "worker", label: key, projectId: "p", ...extra }) as unknown as ControlUiSession;
export const agents = new Map([["worker", { id: "worker", name: "Worker" }]]);
export function makeView(extra = {}) {
  const view = new ProjectSidebarView({ onSelectSession() {}, onCreateSession() {}, onRefresh: async () => {}, onSwitchToNative() {}, ...extra });
  document.body.append(view.element);
  return view;
}
export const tick = () => new Promise(resolve => setImmediate(resolve));
// projects.list retries transient projection errors after 250 ms and 750 ms before giving up.
export const afterRetries = () => new Promise(resolve => setTimeout(resolve, 1150));

export const { default: plugin } = await bundle<{ default: any }>("src/control-ui.ts");
export const { formatAgentTooltip, parseAgentDescription } = await bundle<typeof import("../../src/model/agent-descriptions.ts")>("src/model/agent-descriptions.ts");
