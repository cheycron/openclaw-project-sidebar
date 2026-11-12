import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import { groupSessionsIntoProjects as group } from "../../src/model/grouping.ts";
import { inferProjectName as infer } from "../../src/model/project-inference.ts";

/** Partial session fixtures: tests only supply the fields a scenario cares about. */
type Loose = Record<string, unknown>;

export const inferProjectName = (session: Loose, ...rest: Parameters<typeof infer> extends [unknown, ...infer R] ? R : never) =>
  infer(session as unknown as ControlUiSession, ...rest);

export const groupSessionsIntoProjects = (rows: readonly Loose[], ...rest: Parameters<typeof group> extends [unknown, ...infer R] ? R : never) =>
  group(rows as unknown as ControlUiSession[], ...rest);
