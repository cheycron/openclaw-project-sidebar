import type { SessionItem } from "../model/types.ts";

/** Callbacks a session row (and its context menu) can trigger. */
export interface SessionRowActions {
  onSetColor?: (session: SessionItem, color: string | null) => void;
  resolveColor?: (color: string) => string;
  onTogglePin?: (session: SessionItem) => void;
  onCopyId?: (session: SessionItem) => void;
  onRename?: (session: SessionItem, newTitle: string) => void;
  onDelete?: (session: SessionItem) => void;
}
