import type { SessionItem } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";

export interface SidebarOptions {
  onSelectSession: (session: SessionItem) => void;
  onCreateSession: (agentId: string, projectId?: string, projectName?: string) => void;
  onOpenNewSessionPage?: (agentId: string, openInNewTab?: boolean) => void;
  onSelectAgentFilter?: (agentId: string | null) => void;
  onRefresh: () => Promise<void>;
  onLoadMore?: () => Promise<void>;
  /** Switch the whole surface to the host's built-in list (the host unmounts this view). */
  onSwitchToNative: () => void;
  /** Initial "Show archived" filter; the owner persists it and re-queries on change. */
  showArchived?: boolean;
  onShowArchivedChange?: (show: boolean) => void;
  initialSelectedKey?: string;
  /** Scroll offset of a previous instance of this view (the host re-creates it on remount). */
  initialScrollTop?: number;
  hostComponents?: any;
  basePath?: string;
  locale?: string;
  t?: Translator;
  onDeleteSession?: (session: SessionItem) => Promise<void> | void;
  onRenameSession?: (session: SessionItem, newTitle: string) => Promise<void> | void;
  onSetSessionColor?: (session: SessionItem, color: string | null) => Promise<void> | void;
  onTogglePin?: (session: SessionItem) => Promise<void> | void;
  onCopySessionId?: (session: SessionItem) => void;
  onPruneSubagents?: (sessions: readonly SessionItem[]) => Promise<void> | void;
  onRegisterProject?: (project: { id?: string; name: string; path: string }) => Promise<void> | void;
  onRemoveProject?: (projectId: string) => Promise<void> | void;
}
