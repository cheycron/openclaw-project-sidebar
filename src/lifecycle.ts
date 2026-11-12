/**
 * Shared flags of one plugin activation.
 * `disposed`: the activation ended. `active`: our replacement is mounted and presented; background
 * work (observer, fetches, timers, listeners) exists only while it is true.
 */
export interface Lifecycle {
  disposed: boolean;
  active: boolean;
}

export const isDead = (lifecycle: Lifecycle): boolean => lifecycle.disposed || !lifecycle.active;
