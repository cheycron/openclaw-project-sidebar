import type { FilterStatus } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import { showCatalogDiagnostic } from "../catalog-diagnostic.ts";
import { closeActiveContextMenu } from "../context-menus/shared.ts";
import {
  SVG_ARCHIVE, SVG_BROOM, SVG_COLLAPSE_ALL, SVG_FILTER_ACTIVE, SVG_FILTER_ALL, SVG_FILTER_OLDER,
  SVG_FILTER_UNREAD, SVG_INFO, SVG_NATIVE_VIEW,
} from "./icons.ts";

export interface ToolbarDeps {
  t: Translator;
  statusFilter: FilterStatus;
  showArchived: boolean;
  onSwitchToNative: () => void;
  onSelectFilter: (filter: FilterStatus) => void;
  onToggleArchived: () => void;
  onToggleAll: () => void;
}

export interface CatalogDiagnosticState {
  unavailable: boolean;
  /** Validated gateway code of a terminal projects.list error (no automatic retry). */
  terminalCode?: string | null;
  aliasesAvailable: boolean;
  aliasesUnavailable: boolean;
}

/** Top bar: native-view switch, status filters, catalog notice, archived toggle, collapse-all. */
export class SidebarToolbar {
  public readonly element: HTMLElement;
  private readonly filterButtons = new Map<FilterStatus, HTMLButtonElement>();
  private readonly archivedToggleBtn: HTMLButtonElement;
  private readonly catalogStatusBtn: HTMLButtonElement;
  private catalogDiagnostic = "";
  private catalogDetail: HTMLElement | null = null;
  private activeFilter: FilterStatus;

  constructor(private readonly deps: ToolbarDeps) {
    const { t } = deps;
    this.activeFilter = deps.statusFilter;
    this.element = document.createElement("div");
    this.element.className = "oc-segmented-bar";

    const viewSwitchGroup = document.createElement("div");
    viewSwitchGroup.className = "oc-view-switch-group";

    // A one-way action, not a mode: the host list replaces this view entirely. Returning is a
    // host-owned control (Plugins → Advanced → Customize UI), which the tooltip spells out.
    const nativeSwitchBtn = document.createElement("button");
    nativeSwitchBtn.type = "button";
    nativeSwitchBtn.className = "oc-segmented-btn oc-native-switch-btn";
    nativeSwitchBtn.innerHTML = SVG_NATIVE_VIEW;
    nativeSwitchBtn.title = t("toolbar.switchToNativeTooltip");
    nativeSwitchBtn.setAttribute("aria-label", t("toolbar.switchToNative"));
    nativeSwitchBtn.onclick = () => deps.onSwitchToNative();
    viewSwitchGroup.append(nativeSwitchBtn);

    const filterControlsWrap = document.createElement("div");
    filterControlsWrap.className = "oc-filter-controls-wrap";

    const filterButtonGroup = document.createElement("div");
    filterButtonGroup.className = "oc-filter-switch-group";
    filterButtonGroup.setAttribute("role", "group");
    filterButtonGroup.setAttribute("aria-label", t("toolbar.filterGroup"));

    const filterOptions: Array<{ id: FilterStatus; label: string; tooltip: string; icon: string }> = [
      { id: "all", label: t("toolbar.filterAll"), tooltip: t("toolbar.filterAllTooltip"), icon: SVG_FILTER_ALL },
      { id: "active", label: t("toolbar.filterActive"), tooltip: t("toolbar.filterActiveTooltip"), icon: SVG_FILTER_ACTIVE },
      { id: "older", label: t("toolbar.filterOlder"), tooltip: t("toolbar.filterOlderTooltip"), icon: SVG_FILTER_OLDER },
      { id: "internal", label: t("toolbar.filterInternal"), tooltip: t("toolbar.filterInternalTooltip"), icon: SVG_BROOM },
      { id: "unread", label: t("toolbar.filterUnread"), tooltip: t("toolbar.filterUnreadTooltip"), icon: SVG_FILTER_UNREAD },
    ];
    for (const option of filterOptions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `oc-segmented-btn ${option.id === this.activeFilter ? "is-active" : ""}`;
      button.title = option.tooltip;
      button.setAttribute("aria-label", option.label);
      button.innerHTML = option.icon;
      // Clicking the active filter again resets to "all" (except "all" itself).
      button.onclick = () => deps.onSelectFilter(this.activeFilter === option.id && option.id !== "all" ? "all" : option.id);
      this.filterButtons.set(option.id, button);
      filterButtonGroup.appendChild(button);
    }

    const toggleAllBtn = document.createElement("button");
    toggleAllBtn.type = "button";
    toggleAllBtn.className = "oc-toolbar-btn";
    toggleAllBtn.title = t("toolbar.collapseAll");
    toggleAllBtn.setAttribute("aria-label", t("toolbar.collapseAll"));
    toggleAllBtn.innerHTML = SVG_COLLAPSE_ALL;
    toggleAllBtn.onclick = () => deps.onToggleAll();

    this.catalogStatusBtn = document.createElement("button");
    this.catalogStatusBtn.type = "button";
    this.catalogStatusBtn.className = "oc-toolbar-btn oc-catalog-status-btn";
    this.catalogStatusBtn.innerHTML = SVG_INFO;
    this.catalogStatusBtn.hidden = true;
    this.catalogStatusBtn.setAttribute("aria-haspopup", "dialog");
    this.catalogStatusBtn.setAttribute("aria-expanded", "false");
    this.catalogStatusBtn.onclick = () => {
      if (this.catalogDetail?.isConnected) { closeActiveContextMenu(); return; }
      this.catalogDetail = showCatalogDiagnostic(this.catalogStatusBtn, this.catalogDiagnostic, t);
    };

    this.archivedToggleBtn = document.createElement("button");
    this.archivedToggleBtn.type = "button";
    this.archivedToggleBtn.className = "oc-toolbar-btn oc-archived-toggle-btn";
    this.archivedToggleBtn.innerHTML = SVG_ARCHIVE;
    this.archivedToggleBtn.title = t("toolbar.showArchivedTooltip");
    this.archivedToggleBtn.setAttribute("aria-label", t("toolbar.showArchived"));
    this.archivedToggleBtn.onclick = () => deps.onToggleArchived();
    this.setArchived(deps.showArchived);

    filterControlsWrap.append(filterButtonGroup, this.catalogStatusBtn, this.archivedToggleBtn, toggleAllBtn);
    this.element.append(viewSwitchGroup, filterControlsWrap);
  }

  public setActiveFilter(filter: FilterStatus): void {
    this.activeFilter = filter;
    for (const [id, button] of this.filterButtons) button.classList.toggle("is-active", id === filter);
  }

  public setArchived(show: boolean): void {
    this.archivedToggleBtn.classList.toggle("is-active", show);
    this.archivedToggleBtn.setAttribute("aria-pressed", String(show));
  }

  public setCatalogDiagnostic(state: CatalogDiagnosticState): void {
    const { t } = this.deps;
    // Success (including an empty native catalog) needs no persistent fallback notice.
    const message = [state.unavailable ? (state.terminalCode ? t("catalog.terminal", { code: state.terminalCode }) : t("catalog.unavailable")) : null,
      state.unavailable && state.aliasesAvailable ? t("catalog.aliasesAvailable") : null,
      state.aliasesUnavailable ? t("catalog.aliasesUnavailable") : null].filter(Boolean).join(" ");
    if (message === this.catalogDiagnostic) return;
    this.catalogDiagnostic = message;
    this.closeCatalogDetail();
    this.catalogStatusBtn.hidden = !message;
    this.catalogStatusBtn.title = message;
    this.catalogStatusBtn.setAttribute("aria-label", `${t("catalog.status")}${message ? `: ${message}` : ""}`);
  }

  /** The shared context-menu layer closed: the diagnostic popover (if any) is gone with it. */
  public onOverlayClosed(): void {
    this.catalogDetail = null;
    this.catalogStatusBtn.setAttribute("aria-expanded", "false");
  }

  public closeCatalogDetail(): void {
    if (this.catalogDetail?.isConnected) closeActiveContextMenu();
  }
}
