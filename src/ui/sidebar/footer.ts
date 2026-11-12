import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { SessionItem } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import { detectSessionOrigin } from "../../model/origin.ts";
import { isPrunableSession, isSessionActive } from "../../model/visibility.ts";
import { SVG_BROOM, SVG_DOWNLOAD, SVG_FOLDER_PLUS, SVG_REFRESH } from "./icons.ts";

export interface FooterDeps {
  t: Translator;
  onCreateProject: () => void;
  /** Sessions a "prune all" would remove right now. */
  getPrunable: () => SessionItem[];
  onPrune: (sessions: SessionItem[]) => Promise<void> | void;
  onLoadMore: () => void;
  onRefresh: () => Promise<void>;
  setFeedback: (message: string | null) => void;
}

export interface FooterStatsInput {
  projectCount: number;
  /** Rows the user can currently see (hidden archived/snoozed rows are excluded). */
  visible: readonly ControlUiSession[];
  totalCount?: number;
  hasMore: boolean;
}

const PRUNE_CONFIRM_MS = 3500;
const FEEDBACK_MS = 3000;

function iconButton(className: string, icon: string, title: string, ariaLabel: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `oc-footer-btn oc-footer-icon-btn ${className}`;
  button.innerHTML = icon;
  button.title = title;
  button.setAttribute("aria-label", ariaLabel);
  return button;
}

/** Footer: stats line plus create-project, two-step prune-all, load-more and refresh actions. */
export class SidebarFooter {
  public readonly element: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly createProjectBtn: HTMLButtonElement;
  private readonly pruneAllBtn: HTMLButtonElement;
  private readonly loadMoreBtn: HTMLButtonElement;
  private readonly refreshBtn: HTMLButtonElement;
  private pruneConfirming = false;
  private confirmTimer: ReturnType<typeof setTimeout> | null = null;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: FooterDeps) {
    const { t } = deps;
    this.element = document.createElement("footer");
    this.element.className = "oc-sidebar-footer";

    this.stats = document.createElement("span");
    this.stats.className = "oc-footer-stats";

    const actions = document.createElement("div");
    actions.className = "oc-footer-actions";

    this.createProjectBtn = iconButton("oc-create-project-btn", SVG_FOLDER_PLUS, t("footer.createProject"), t("footer.createProject"));
    this.createProjectBtn.onclick = () => deps.onCreateProject();

    this.pruneAllBtn = iconButton("oc-prune-all-btn", SVG_BROOM, t("footer.pruneAll"), t("footer.pruneAll"));
    this.pruneAllBtn.onclick = () => void this.handlePruneClick();

    this.loadMoreBtn = iconButton("oc-load-more-btn", SVG_DOWNLOAD, t("footer.loadMoreTitle"), t("footer.loadMore"));
    this.loadMoreBtn.hidden = true;
    this.loadMoreBtn.onclick = () => deps.onLoadMore();

    this.refreshBtn = iconButton("oc-refresh-btn", SVG_REFRESH, t("footer.refreshTitle"), t("footer.refresh"));
    this.refreshBtn.onclick = async () => {
      this.refreshBtn.classList.add("is-spinning");
      try {
        await deps.onRefresh();
      } finally {
        this.refreshBtn.classList.remove("is-spinning");
      }
    };

    actions.append(this.createProjectBtn, this.pruneAllBtn, this.loadMoreBtn, this.refreshBtn);
    this.element.append(this.stats, actions);
  }

  /** Refreshes the stats line and the prune button's count/emphasis. */
  public renderStats({ projectCount, visible, totalCount, hasMore }: FooterStatsInput): void {
    const { t } = this.deps;
    const totalSessions = visible.length;
    const activeSessions = visible.filter(isSessionActive).length;
    const sessionsLabel = totalCount !== undefined
      ? `${totalSessions}${t("footer.ofTotal", { total: totalCount })}`
      : `${totalSessions}${hasMore ? "+" : ""}`;
    // "1 of 10 sessions" and "1+ sessions" are plural: the noun agrees with the total, not the visible rows.
    const sessionsPlural = totalCount ?? (hasMore ? totalSessions + 1 : totalSessions);
    const baseStats = t("footer.stats", {
      projects: t("footer.projects", { count: projectCount }),
      sessions: t("footer.sessions", { count: sessionsPlural, label: sessionsLabel }),
    });
    const activeSuffix = activeSessions > 0 ? ` (${t("project.activeCount", { count: activeSessions })})` : "";
    this.stats.textContent = `${baseStats}${activeSuffix}`;

    const prunableCount = visible.filter(s => isPrunableSession({
      ...s, originKind: detectSessionOrigin(s).kind,
    })).length;
    this.pruneAllBtn.style.opacity = prunableCount > 0 ? "1" : "0.5";
    this.pruneAllBtn.title = prunableCount > 0
      ? t("tasks.pruneTitleCount", { count: prunableCount })
      : t("footer.pruneAll");
  }

  /** Pagination state from the owner's snapshot. */
  public setPagination(hasMore: boolean, loading: boolean): void {
    this.loadMoreBtn.hidden = !hasMore;
    this.loadMoreBtn.disabled = loading;
  }

  public applyBusy(keys: ReadonlySet<string>, loading: boolean): void {
    const anySession = Array.from(keys).some(key => key.startsWith("session:"));
    this.refreshBtn.disabled = keys.has("refresh");
    this.pruneAllBtn.disabled = keys.has("prune") || anySession;
    this.createProjectBtn.disabled = Array.from(keys).some(key => key.startsWith("project:"));
    this.loadMoreBtn.disabled = keys.has("load-more") || loading;
  }

  /** Cancels a pending prune confirmation and any scheduled feedback reset. */
  public clearPruneConfirmation(): void {
    if (this.confirmTimer) clearTimeout(this.confirmTimer);
    this.confirmTimer = null;
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = null;
    if (!this.pruneConfirming) return;
    this.pruneConfirming = false;
    this.pruneAllBtn.classList.remove("is-confirming");
    this.pruneAllBtn.title = this.deps.t("footer.pruneAll");
  }

  private async handlePruneClick(): Promise<void> {
    const { t } = this.deps;
    const deps = this.deps;
    const prunable = deps.getPrunable();
    if (prunable.length === 0) {
      deps.setFeedback(t("footer.noPrunable"));
      this.feedbackTimer = setTimeout(() => { this.feedbackTimer = null; deps.setFeedback(null); }, FEEDBACK_MS);
      return;
    }
    if (!this.pruneConfirming) {
      this.pruneConfirming = true;
      this.pruneAllBtn.classList.add("is-confirming");
      this.pruneAllBtn.title = t("footer.pruneAllConfirm", { count: prunable.length });
      this.confirmTimer = setTimeout(() => this.clearPruneConfirmation(), PRUNE_CONFIRM_MS);
      return;
    }
    this.clearPruneConfirmation();
    this.pruneAllBtn.classList.add("is-spinning");
    try {
      await deps.onPrune(prunable);
    } finally {
      this.pruneAllBtn.classList.remove("is-spinning");
    }
  }
}
