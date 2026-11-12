import type { SidebarOptions } from "./options.ts";

/**
 * Opens the host's new-session page for an agent: the owner's handler when provided, otherwise
 * a same-origin path under the host base path (never a hardcoded deployment origin).
 */
export function openNewSessionPage(options: SidebarOptions, agentId: string, openInNewTab = false): void {
  if (options.onOpenNewSessionPage) {
    options.onOpenNewSessionPage(agentId, openInNewTab);
    return;
  }
  const cleanBase = (options.basePath || "").replace(/\/$/, "");
  const targetUrl = `${cleanBase}/new?agent=${encodeURIComponent(agentId)}`;
  if (openInNewTab && typeof window !== "undefined" && window.open) {
    window.open(targetUrl, "_blank");
    return;
  }
  if (typeof window !== "undefined" && window.location) {
    window.location.href = targetUrl;
    return;
  }
  options.onCreateSession(agentId);
}
