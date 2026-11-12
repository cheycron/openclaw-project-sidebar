import { type RegisteredProject } from "./types.ts";

/**
 * Clean path/repo string to extract a project name.
 */
export function extractProjectFromRepoRoot(repoRoot: string): string {
  const normalized = repoRoot.replace(/\\/g, "/").replace(/\/+$/, "");
  const base = normalized.split("/").pop() || normalized;
  // Strip numeric prefixes like 10-demo-alpha -> demo-alpha
  const stripped = base.replace(/^\d+[-_]/, "").replace(/\.git$/i, "");
  return stripped || base;
}

export function extractProjectFromGitUrl(url: string): string {
  const cleanUrl = url.trim().replace(/\/+$/, "");
  const lastPart = cleanUrl.split(/[/:]/).pop() || cleanUrl;
  return lastPart.replace(/\.git$/i, "") || "git-repo";
}

export function extractProjectFromWorkspaceDir(dir: string): string {
  const normalized = dir.replace(/\\/g, "/").replace(/\/+$/, "");
  const base = normalized.split("/").pop() || normalized;
  // Remove workspace- or project- prefixes and numeric prefixes
  const stripped = base.replace(/^(?:workspace|project)[-_]/i, "").replace(/^\d+[-_]/, "");
  if (!stripped) return base;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * Finds a registered project that matches or contains the given filesystem path.
 */
export function findProjectByPath(
  targetPath: string | undefined,
  registeredProjects?: readonly RegisteredProject[]
): RegisteredProject | undefined {
  if (!targetPath || !registeredProjects || registeredProjects.length === 0) return undefined;
  const normTarget = normalizePath(targetPath);
  let bestMatch: RegisteredProject | undefined = undefined;
  let bestLength = 0;

  for (const proj of registeredProjects) {
    if (!proj.repoRoot) continue;
    const normRoot = normalizePath(proj.repoRoot);
    if (normTarget === normRoot || normTarget.startsWith(normRoot + "/")) {
      if (normRoot.length > bestLength) {
        bestMatch = proj;
        bestLength = normRoot.length;
      }
    }
  }

  return bestMatch;
}
