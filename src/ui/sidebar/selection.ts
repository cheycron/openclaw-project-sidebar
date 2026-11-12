import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { sessionIdentity } from "../../model/identity.ts";
import type { SessionItem } from "../../model/types.ts";

/** A row the user just picked that the host has not echoed back yet. */
interface PendingSelection {
  key: string;
  agentId: string | null;
  previousKey: string;
  previousAgentId: string | null;
}

/**
 * The open conversation as this view knows it: the host's selection, plus an optimistic local
 * pick that stays authoritative until the host echoes it (or navigates somewhere else).
 */
export class SelectionState {
  public key: string;
  public agentId: string | null = null;
  public identity = "";
  /** Identity whose ancestors were last expanded, so a re-select does not re-reveal. */
  private revealed: string | null = null;
  private pending: PendingSelection | null = null;

  constructor(initialKey: string) {
    this.key = initialKey;
  }

  /** The user clicked a row: remember it (and where we came from) until the host catches up. */
  public beginLocal(session: SessionItem): void {
    const previous = this.pending;
    this.pending = {
      key: session.key, agentId: session.agentId || null,
      previousKey: previous?.previousKey ?? this.key,
      previousAgentId: previous?.previousAgentId ?? this.agentId,
    };
  }

  /**
   * Compares a host snapshot with the pending local pick. Returns whether the host's selection
   * should be applied; when it should, the agent id is taken from it right away.
   */
  public acceptHostSelection(hostKey: string, hostAgentId: string | null): boolean {
    const pending = this.pending;
    let accept = true;
    if (pending) {
      if (hostKey === pending.key && hostAgentId === pending.agentId) {
        this.pending = null;
      } else if (hostKey === pending.previousKey &&
          (hostAgentId === pending.previousAgentId || hostAgentId === pending.agentId)) {
        // agents.select can publish before sessions.open updates the selected key.
        accept = false;
      } else {
        // A distinct navigation is authoritative, not an echo of our previous row.
        this.pending = null;
      }
    }
    if (accept) this.agentId = hostAgentId;
    return accept;
  }

  /**
   * Applies a selection. Returns undefined when nothing changed, otherwise the matched session
   * (if it is in the loaded list) and whether it still needs to be revealed.
   */
  public select(sessions: readonly ControlUiSession[], key: string, agentId: string | null): { session?: ControlUiSession } | undefined {
    const matches = sessions.filter(s => s.key === key);
    const session = agentId ? matches.find(s => (s.agentId || "default") === agentId) : matches.length === 1 ? matches[0] : undefined;
    const identity = session ? sessionIdentity(session) : agentId ? sessionIdentity({ key, agentId }) : "";
    if (this.identity === identity && this.revealed === identity) return undefined;
    if (this.identity !== identity) this.revealed = null;
    this.key = key;
    this.agentId = agentId;
    this.identity = identity;
    if (session) this.revealed = identity;
    return { session };
  }
}
