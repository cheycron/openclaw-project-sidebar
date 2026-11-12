const THEME_PALETTE = [
  "#6366f1", "#8b5cf6", "#ec4899", "#3b82f6", "#06b6d4",
  "#10b981", "#f59e0b", "#ef4444", "#14b8a6", "#a855f7"
];

function getAgentThemeColor(name: string, explicitTheme?: string): string {
  if (explicitTheme && explicitTheme.startsWith("#")) return explicitTheme;
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return THEME_PALETTE[Math.abs(hash) % THEME_PALETTE.length];
}

function getAgentInitials(name: string): string {
  const parts = name.trim().split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (name.trim() || "?").slice(0, 2).toUpperCase();
}

export function createAgentAvatar(
  agent: { agentId?: string; name: string; avatarUrl?: string; emoji?: string; theme?: string },
  size: "sm" | "md" = "md",
  hostComponents?: any,
  basePath: string = "/",
  onDisposer?: (dispose: () => void) => void
): HTMLElement {
  const avatar = document.createElement("span");
  avatar.className = `oc-agent-avatar oc-avatar-${size}`;

  // 1. Try host.components.mountAgentAvatar
  if (hostComponents?.mountAgentAvatar && agent.agentId && agent.agentId !== "default") {
    try {
      const handle = hostComponents.mountAgentAvatar(avatar, {
        agentId: agent.agentId,
        label: agent.name,
      });

      if (handle?.dispose && onDisposer) {
        onDisposer(() => handle.dispose());
      }

      return avatar;
    } catch {
      // fallback below
    }
  }

  // 2. Direct HTTP avatar endpoint or avatarUrl
  const resolvedUrl =
    agent.avatarUrl ||
    (agent.agentId && agent.agentId !== "default"
      ? `${basePath.endsWith("/") ? basePath : basePath + "/"}avatar/${encodeURIComponent(agent.agentId)}`
      : undefined);

  if (resolvedUrl) {
    const img = document.createElement("img");
    img.src = resolvedUrl;
    img.alt = agent.name;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
      img.remove();
      renderFallbackAvatar(avatar, agent);
    };
    avatar.appendChild(img);
  } else {
    renderFallbackAvatar(avatar, agent);
  }

  return avatar;
}

function renderFallbackAvatar(
  container: HTMLElement,
  agent: { name: string; emoji?: string; theme?: string }
): void {
  if (agent.emoji) {
    const emojiSpan = document.createElement("span");
    emojiSpan.className = "oc-avatar-emoji";
    emojiSpan.textContent = agent.emoji;
    container.appendChild(emojiSpan);
    return;
  }

  const bgColor = getAgentThemeColor(agent.name, agent.theme);
  container.style.backgroundColor = bgColor;
  container.classList.add("has-theme-bg");

  const initials = document.createElement("span");
  initials.className = "oc-avatar-initials";
  initials.textContent = getAgentInitials(agent.name);
  container.appendChild(initials);
}
