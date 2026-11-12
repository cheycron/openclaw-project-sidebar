import {
  defineControlUiPlugin,
  type ControlUiHost,
} from "openclaw/plugin-sdk/control-ui";
import { createSidebarOptions } from "./actions/sidebar-options.ts";
import { createOperations } from "./actions/operations.ts";
import { AUTO_REFRESH_MS, PLUGIN_ID, REPLACEMENT_ID, SURFACE } from "./constants.ts";
import { createCatalog } from "./data/catalog.ts";
import { buildKnownAgentsMap } from "./data/known-agents.ts";
import { createSessionFeed } from "./data/session-feed.ts";
import { createTranslator } from "./i18n.ts";
import { isDead, type Lifecycle } from "./lifecycle.ts";
import { loadProjectsActive, loadShowArchived, saveProjectsActive } from "./preferences.ts";
import { createViewToggle } from "./toggle/view-toggle.ts";
import { ProjectSidebarView } from "./ui/sidebar.ts";
import "./styles/index.css";

export default defineControlUiPlugin({
  id: PLUGIN_ID,
  activate(host: ControlUiHost) {
    let sidebar: ProjectSidebarView | null = null;
    let savedScrollTop = 0;
    let mountGeneration = 0;
    // Background work (observer, fetches, timers, listeners) exists only while our replacement is
    // mounted and presented. Native mode, unmount and non-presentation leave nothing running.
    const lifecycle: Lifecycle = { disposed: false, active: false };
    const dead = () => isDead(lifecycle);
    // Native first: the host's own list is the default, the project view is an explicit choice (button / Customize UI).
    const prefs = { projectsActive: loadProjectsActive(), showArchived: loadShowArchived() };
    const t = createTranslator(host.locale);

    const publish = () => {
      if (lifecycle.disposed) return;
      const { snapshot } = feed;
      sidebar?.updateSnapshot({
        sessions: snapshot.result?.sessions || [], loading: snapshot.loading, error: snapshot.error,
        hasMore: snapshot.result?.hasMore, totalCount: snapshot.result?.totalCount,
      }, host.sessions.selectedKey, buildKnownAgentsMap(host.agents.rows), catalog.projects, host.agents.selectedId, catalog.aliases);
      sidebar?.setBusy(new Set(ops.pending.keys()));
      // TEMPORARY label fallback diagnostics stay discoverable without a banner (projects.list still
      // fails intermittently on 2026.11.2 despite the bounded retry in the catalog).
      // Session/operation failures remain visible even when aliases are available.
      sidebar?.setCatalogDiagnostic({ unavailable: Boolean(catalog.projectError), aliasesAvailable: Object.keys(catalog.aliases).length > 0,
        aliasesUnavailable: Boolean(catalog.aliasError) });
      sidebar?.setFeedback([ops.error, snapshot.error,
        ops.pending.size ? t("feedback.busy") : null].filter(Boolean).join(" ") || null);
    };

    const feed = createSessionFeed(host, lifecycle, prefs, publish);
    const catalog = createCatalog(host, lifecycle, publish);
    const ops = createOperations({
      lifecycle, publish, catalogError: () => catalog.projectError,
      refreshSessions: async () => { await feed.refreshSubscription(); await feed.fetch(feed.agentFilter, true); },
    });

    const onVisibilityOrFocus = () => {
      if (!dead() && typeof document !== "undefined" && document.visibilityState !== "hidden") {
        void catalog.fetchProjects().catch(() => {});
        void catalog.fetchAliases();
        void feed.fetch().catch(() => {});
      }
    };
    let unsubscribeHost: (() => void) | null = null;
    let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

    // Everything that talks to the gateway or the browser lives between startWork() and stopWork().
    const startWork = () => {
      if (lifecycle.active || lifecycle.disposed) return;
      lifecycle.active = true;
      feed.start();
      catalog.ensure();
      unsubscribeHost = host.subscribe(() => { catalog.ensure(); publish(); toggle.syncRail(); });
      if (typeof window !== "undefined") {
        window.addEventListener("focus", onVisibilityOrFocus);
        document.addEventListener("visibilitychange", onVisibilityOrFocus);
      }
      autoRefreshTimer = setInterval(onVisibilityOrFocus, AUTO_REFRESH_MS);
    };
    const stopWork = () => {
      if (!lifecycle.active) return;
      lifecycle.active = false;
      feed.stop();
      catalog.stop();
      unsubscribeHost?.();
      unsubscribeHost = null;
      if (autoRefreshTimer) clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onVisibilityOrFocus);
        document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      }
    };

    const toggle = createViewToggle({ host, t, lifecycle, prefs, stopWork });
    const options = createSidebarOptions({ host, t, lifecycle, publish, prefs, feed, catalog, ops, showNative: toggle.showNative });

    const unregisterReplacement = host.ui.registerReplacement({
      id: REPLACEMENT_ID, surface: SURFACE, label: "Project Sidebar",
      mount(container, nextContext) {
        const mountId = ++mountGeneration;
        // Mounted by the host (Customize UI, or our own button): this is an explicit choice for the plugin view.
        // It is persisted before anything else. Known limit: the host gives no signal when the user picks
        // "Built-in" in Customize UI, so that choice is not noticed until the Projects button is used.
        if (!prefs.projectsActive) { prefs.projectsActive = true; saveProjectsActive(true); toggle.refresh(); }
        sidebar?.dispose();
        sidebar = new ProjectSidebarView({ ...options, initialSelectedKey: host.sessions.selectedKey, showArchived: prefs.showArchived, initialScrollTop: savedScrollTop });
        container.appendChild(sidebar.element);
        const apply = (presented: boolean) => {
          sidebar?.resume(presented);
          if (presented) { startWork(); publish(); } else stopWork();
        };
        publish();
        apply(nextContext.presented);
        sidebar.restoreScrollPosition();
        const suspend = () => {
          if (mountId !== mountGeneration) return;
          sidebar?.suspend();
          stopWork();
        };
        nextContext.signal.addEventListener("abort", suspend, { once: true });
        return {
          update(updated) {
            if (nextContext.signal.aborted || mountId !== mountGeneration) return;
            apply(updated.presented);
          },
          focus() { sidebar?.focus(); },
          dispose() {
            nextContext.signal.removeEventListener("abort", suspend);
            if (mountId !== mountGeneration) return;
            stopWork();
            savedScrollTop = sidebar?.getScrollTop() ?? savedScrollTop;
            sidebar?.dispose();
            sidebar = null;
          },
        };
      },
    });
    // The host keeps replacement selection per browser runtime. Native first: only an active project view is
    // selected; otherwise selectReplacement is never called, so the host's own choice (including Customize UI)
    // is not overridden.
    if (prefs.projectsActive) host.ui.selectReplacement(SURFACE, REPLACEMENT_ID);

    return () => {
      if (lifecycle.disposed) return;
      stopWork();
      lifecycle.disposed = true;
      ops.pending.clear();
      // Registrations end with the activation. The saved pin stays: unpinning here would make the next
      // activation (e.g. a plugin refresh) look like a removal by the user.
      toggle.dispose();
      unregisterReplacement();
      sidebar?.dispose();
      sidebar = null;
    };
  },
});
