import type { Lifecycle } from "../lifecycle.ts";
import { errorMessage } from "../data/errors.ts";

/**
 * One mutation per target at a time, with persistent visible failures and a refresh
 * even after partial success. Destructive operations are never retried automatically.
 */
export interface Operations {
  /** Keys of the operations in flight (also used to reserve a session during a prune). */
  readonly pending: Map<string, Promise<void>>;
  readonly error: string | null;
  perform(key: string, action: () => Promise<void>, refresh?: boolean): Promise<void>;
}

export interface OperationsDeps {
  lifecycle: Lifecycle;
  publish: () => void;
  /** Re-reads the session list after an operation. */
  refreshSessions: () => Promise<void>;
  /** The current catalog diagnostic, so its failures are not repeated as operation banners. */
  catalogError: () => string | null;
}

export function createOperations({ lifecycle, publish, refreshSessions, catalogError }: OperationsDeps): Operations {
  const pending = new Map<string, Promise<void>>();
  let operationError: string | null = null;

  const perform = (key: string, action: () => Promise<void>, refresh = true): Promise<void> => {
    if (lifecycle.disposed) return Promise.resolve();
    const running = pending.get(key);
    if (running) return running;
    operationError = null;
    publish();
    let actionError: unknown = null;
    const task = Promise.resolve().then(() => lifecycle.disposed ? undefined : action()).catch(error => {
      actionError = error;
      // A catalog-only refresh failure belongs to the compact diagnostic, not
      // an operation banner. Other failures (including sessions.list) stay visible.
      operationError = errorMessage(error) === catalogError() ? null : errorMessage(error);
    }).finally(async () => {
      if (!lifecycle.disposed && refresh) {
        try { await refreshSessions(); }
        catch (error) { operationError = [operationError, `No se pudo actualizar: ${errorMessage(error)}`].filter(Boolean).join(". "); }
      }
      pending.delete(key);
      publish();
    }).then(() => {
      if (actionError) throw actionError;
    });
    task.catch(() => {});
    pending.set(key, task);
    publish();
    return task;
  };

  return { pending, get error() { return operationError; }, perform };
}
