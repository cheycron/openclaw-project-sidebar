import type { KnownAgentsMap, ProjectNode } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import type { SidebarOptions } from "./options.ts";
import type { ExpansionState } from "./expansion.ts";
import { createAgentAvatar } from "../avatar.ts";

export interface AgentPickerDeps {
  t: Translator;
  options: SidebarOptions;
  expansion: ExpansionState;
  getKnownAgents: () => KnownAgentsMap;
  /** Runs after every close so the owner can flush a render deferred while the menu was open. */
  onClosed: () => void;
}

/** Floating "new session with…" menu anchored to a project's add button. */
export class AgentPickerMenu {
  private menu: HTMLElement | null = null;
  private cleanup: (() => void) | null = null;
  private disposers: Array<() => void> = [];

  constructor(private readonly deps: AgentPickerDeps) {}

  public get isOpen(): boolean {
    return this.menu !== null;
  }

  public open(anchor: HTMLElement, project: ProjectNode): void {
    const { t, options, expansion } = this.deps;
    this.close();

    const menu = document.createElement("div");
    menu.className = "oc-agent-picker-menu";

    const header = document.createElement("div");
    header.className = "oc-agent-picker-header";
    header.textContent = `${t("project.newSession", { name: project.name })}:`;
    menu.appendChild(header);

    const list = document.createElement("div");
    list.className = "oc-agent-picker-list";

    const known = Array.from(this.deps.getKnownAgents().values());
    const agents = known.length > 0 ? known : [{ id: "default", name: "Main agent" }];

    for (const agent of agents) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "oc-agent-picker-item";

      const identity = (agent as { identity?: { avatarUrl?: string; emoji?: string; theme?: string } }).identity;
      const avatar = createAgentAvatar(
        {
          agentId: agent.id,
          name: agent.name || agent.id,
          avatarUrl: identity?.avatarUrl,
          emoji: identity?.emoji,
          theme: identity?.theme,
        },
        "sm",
        options.hostComponents,
        options.basePath,
        (dispose) => this.disposers.push(dispose)
      );

      const name = document.createElement("span");
      name.className = "oc-agent-picker-name";
      name.textContent = agent.name || agent.id;

      item.append(avatar, name);
      item.onclick = (event) => {
        event.stopPropagation();
        this.close();
        const expandKey = project.id === "agents-group" ? "group:agents" : `proj:${project.id}`;
        if (!expansion.isExpanded(expandKey, true)) expansion.toggle(expandKey, true);
        const projectName = project.id === "agents-group" ? undefined : project.name;
        options.onCreateSession(agent.id, project.registeredProjectId, projectName);
      };
      list.appendChild(item);
    }
    menu.appendChild(list);

    const rect = anchor.getBoundingClientRect();
    menu.style.position = "fixed";
    menu.style.top = `${rect.bottom + 4}px`;
    menu.style.left = `${Math.max(10, Math.min(window.innerWidth - 210, rect.right - 190))}px`;
    menu.style.zIndex = "99999";

    document.body.appendChild(menu);
    this.menu = menu;

    const onDocClick = (event: MouseEvent) => {
      if (!menu.contains(event.target as Node) && event.target !== anchor) this.close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") this.close();
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    this.cleanup = () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }

  public close(): void {
    this.cleanup?.();
    this.cleanup = null;
    for (const dispose of this.disposers.splice(0)) dispose();
    this.menu?.remove();
    this.menu = null;
    this.deps.onClosed();
  }
}
