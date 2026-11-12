import type { ProjectNode, RegisteredProject } from "../../model/types.ts";
import type { Translator } from "../../i18n.ts";
import { mountProjectModal } from "../project-modal.ts";
import type { SidebarOptions } from "./options.ts";

export interface ProjectModalHostDeps {
  t: Translator;
  options: SidebarOptions;
  getRegisteredProjects: () => readonly RegisteredProject[];
  /** Runs after every close so the owner can flush a render deferred while the modal was open. */
  onClosed: () => void;
}

/** Owns the single create/edit project modal instance. */
export class ProjectModalHost {
  private backdrop: HTMLElement | null = null;
  private cleanup: (() => void) | null = null;

  constructor(private readonly deps: ProjectModalHostDeps) {}

  public get isOpen(): boolean {
    return this.backdrop !== null;
  }

  public open(project?: ProjectNode | null): void {
    this.close();
    const { backdrop, cleanup } = mountProjectModal({
      project, registeredProjects: this.deps.getRegisteredProjects(), options: this.deps.options, t: this.deps.t,
      close: () => this.close(),
    });
    this.backdrop = backdrop;
    this.cleanup = cleanup;
  }

  public close(): void {
    this.cleanup?.();
    this.cleanup = null;
    this.backdrop?.remove();
    this.backdrop = null;
    this.deps.onClosed();
  }
}
