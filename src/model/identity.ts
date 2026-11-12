/** Opaque internal identity; raw RPC keys are never rewritten. */
export function sessionIdentity(session: { key: string; agentId?: string | null }): string {
  return JSON.stringify([session.agentId || "default", session.key]);
}

export function sessionOperationKey(session: { key: string; agentId?: string | null }): string {
  return `session:${sessionIdentity(session)}`;
}
