import type { ControlUiSession } from "openclaw/plugin-sdk/control-ui";
import type { ProjectAliases } from "../project-aliases.ts";
import { formatAgentName } from "./format.ts";
import {
  extractProjectFromGitUrl,
  extractProjectFromRepoRoot,
  extractProjectFromWorkspaceDir,
  findProjectByPath,
  normalizePath,
} from "./project-paths.ts";
import type { KnownAgentsMap, RegisteredProject } from "./types.ts";

const DEFAULT_PROJECT_NAME = "General";
export const DEFAULT_PROJECT_ID = "general";

/** Where a session belongs: a user project or an agent workspace, plus presentation metadata. */
export interface ProjectInfo {
  id: string;
  name: string;
  isAgentWorkspace: boolean;
  registeredProjectId?: string;
  repoRoot?: string;
  agentId?: string;
  avatarUrl?: string;
  emoji?: string;
  theme?: string;
}

/** Everything a resolution step may consult; built once per inference. */
interface InferenceContext {
  session: ControlUiSession;
  knownAgents?: KnownAgentsMap;
  registeredProjects?: readonly RegisteredProject[];
  projectAliases?: ProjectAliases;
  /** Best filesystem hint carried by the session, whichever field provides it. */
  pathCandidate?: string;
}

// TEMPORARY presentation only, never a registration or a grouping identity.
function projectAlias(aliases: ProjectAliases | undefined, id: string): string | undefined {
  return aliases && Object.hasOwn(aliases, id) ? aliases[id] : undefined;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const hasText = (value: string | undefined | null): value is string => Boolean(value && value.trim());

function isRemoteAvatar(avatar: string): boolean {
  return avatar.startsWith("http://") || avatar.startsWith("https://") || avatar.startsWith("data:");
}

/** Identity fields of an agent as shown on its workspace card. */
function agentMetadata(agentId: string, knownAgents?: KnownAgentsMap) {
  const norm = agentId.toLowerCase();
  const info = knownAgents?.get(agentId) || knownAgents?.get(norm);
  let avatarUrl: string | undefined = info?.identity?.avatarUrl || (info as any)?.avatarUrl;
  if (!avatarUrl && info?.identity?.avatar) {
    const avatar = info.identity.avatar;
    avatarUrl = isRemoteAvatar(avatar) ? avatar : `/avatar/${encodeURIComponent(norm)}`;
  } else if (!avatarUrl && norm && norm !== "default") {
    avatarUrl = `/avatar/${encodeURIComponent(norm)}`;
  }
  return {
    agentId: norm,
    name: formatAgentName(agentId, knownAgents),
    avatarUrl,
    emoji: info?.identity?.emoji || (info as any)?.emoji,
    theme: info?.identity?.theme || (info as any)?.theme,
  };
}

/** Workspace card of an agent; `overrides` wins over the agent metadata (e.g. a registry display name). */
function agentWorkspaceInfo(
  agentId: string,
  ctx: InferenceContext,
  repoRoot: string | undefined,
  nameOverride?: string
): ProjectInfo {
  const meta = agentMetadata(agentId, ctx.knownAgents);
  return {
    id: `agent:${meta.agentId}`,
    isAgentWorkspace: true,
    ...meta,
    ...(nameOverride !== undefined ? { name: nameOverride } : {}),
    repoRoot,
  };
}

/** A project (or agent workspace) that the OpenClaw registry knows about. */
function registeredProjectInfo(match: RegisteredProject, ctx: InferenceContext): ProjectInfo {
  const repoRoot = match.repoRoot || ctx.pathCandidate;
  if (match.agentId || match.source === "workspace") {
    const displayName = match.displayName?.trim();
    return agentWorkspaceInfo(
      match.agentId || ctx.session.agentId || match.id,
      ctx,
      repoRoot,
      displayName ? capitalize(displayName) : undefined
    );
  }
  return {
    id: `project:${match.id}`,
    registeredProjectId: match.id,
    name: match.displayName?.trim() || projectAlias(ctx.projectAliases, match.id) || match.id,
    isAgentWorkspace: false,
    repoRoot,
  };
}

/** Step 1: explicit session.projectId, authoritative even when paths disagree. */
function fromExplicitProjectId(ctx: InferenceContext): ProjectInfo | undefined {
  const { session, knownAgents } = ctx;
  if (!hasText(session.projectId)) return undefined;
  const raw = session.projectId.trim();
  const registered = ctx.registeredProjects?.find((p) => p.id === raw);
  if (registered) return registeredProjectInfo(registered, ctx);

  const id = `project:${raw}`;
  const namesAnAgent = Boolean(knownAgents && (knownAgents.has(id) || knownAgents.has(raw.toLowerCase()) || knownAgents.has(raw)));
  if (namesAnAgent) return agentWorkspaceInfo(raw, ctx, ctx.pathCandidate);
  return {
    id,
    name: projectAlias(ctx.projectAliases, raw) || raw,
    isAgentWorkspace: false,
    repoRoot: ctx.pathCandidate,
  };
}

/** Step 2: filesystem path inside an official registered project. */
function fromRegisteredPath(ctx: InferenceContext): ProjectInfo | undefined {
  const match = findProjectByPath(ctx.pathCandidate, ctx.registeredProjects);
  return match ? registeredProjectInfo(match, ctx) : undefined;
}

/** Step 3: repo root from worktree metadata (ad-hoc user project). */
function fromWorktree(ctx: InferenceContext): ProjectInfo | undefined {
  const repoRoot = ctx.session.worktree?.repoRoot;
  if (!hasText(repoRoot)) return undefined;
  return {
    id: `path:${normalizePath(repoRoot)}`,
    name: extractProjectFromRepoRoot(repoRoot),
    isAgentWorkspace: false,
    repoRoot,
  };
}

/** Step 4: git repository URL (always a user project). */
function fromGitUrl(ctx: InferenceContext): ProjectInfo | undefined {
  const url = ctx.session.repository?.url;
  if (!hasText(url)) return undefined;
  return {
    id: `git:${url.trim().replace(/\/+$/, "").replace(/\.git$/, "")}`,
    name: extractProjectFromGitUrl(url),
    isAgentWorkspace: false,
    repoRoot: ctx.pathCandidate,
  };
}

function isUnderAgentWorkspaces(dir: string): boolean {
  const normalized = dir.replace(/\\/g, "/");
  return normalized.includes("/.openclaw/workspaces/") || normalized.includes("/.openclaw/agents/");
}

/** Step 5: the session workspace directory, either an agent workspace or an ad-hoc path project. */
function fromWorkspaceDir(ctx: InferenceContext): ProjectInfo | undefined {
  const { session } = ctx;
  const dir = session.workspaceDir;
  if (!hasText(dir)) return undefined;
  if (isUnderAgentWorkspaces(dir)) {
    const rawAgent = session.agentId && session.agentId !== "default" ? session.agentId : extractProjectFromWorkspaceDir(dir);
    return agentWorkspaceInfo(rawAgent, ctx, dir);
  }
  return {
    id: `path:${normalizePath(dir)}`,
    name: extractProjectFromWorkspaceDir(dir),
    isAgentWorkspace: false,
    repoRoot: dir,
  };
}

/** Step 6: a standalone agent session, or the shared "General" bucket. */
function fromAgentOrDefault(ctx: InferenceContext): ProjectInfo {
  const agentId = ctx.session.agentId;
  if (agentId && agentId !== "default" && agentId !== "system" && agentId !== "cron") {
    return agentWorkspaceInfo(agentId, ctx, ctx.pathCandidate);
  }
  return {
    id: DEFAULT_PROJECT_ID,
    name: DEFAULT_PROJECT_NAME,
    isAgentWorkspace: true,
    repoRoot: ctx.pathCandidate,
  };
}

/**
 * Infer the project a session belongs to, trying in order:
 * 1. Explicit session.projectId (authoritative even when paths disagree)
 * 2. Match filesystem path against OpenClaw registered projects
 * 3. Repo root from worktree metadata (ad-hoc repositories)
 * 4. Git repository URL
 * 5. Session workspace directory
 * 6. Standalone agent workspace, or "General"
 */
export function inferProjectName(
  session: ControlUiSession,
  knownAgents?: KnownAgentsMap,
  registeredProjects?: readonly RegisteredProject[],
  projectAliases?: ProjectAliases
): ProjectInfo {
  const ctx: InferenceContext = {
    session,
    knownAgents,
    registeredProjects,
    projectAliases,
    pathCandidate: session.worktree?.repoRoot || session.sessionRoot || session.spawnedCwd || session.workspaceDir,
  };
  return (
    fromExplicitProjectId(ctx) ??
    fromRegisteredPath(ctx) ??
    fromWorktree(ctx) ??
    fromGitUrl(ctx) ??
    fromWorkspaceDir(ctx) ??
    fromAgentOrDefault(ctx)
  );
}
