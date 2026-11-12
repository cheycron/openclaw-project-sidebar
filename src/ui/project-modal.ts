import type { ProjectNode, RegisteredProject } from "../model/types.ts";
import type { Translator } from "../i18n.ts";

export interface ProjectModalOptions {
  onRegisterProject?: (input: { id?: string; name: string; path: string }) => Promise<unknown> | unknown;
  onRemoveProject?: (id: string) => Promise<unknown> | unknown;
}

export interface ProjectModalParams {
  project?: ProjectNode | null;
  registeredProjects: readonly RegisteredProject[];
  options: ProjectModalOptions;
  t: Translator;
  /** Invoked by the modal when the user dismisses or completes it. */
  close: () => void;
}

/** Mounts the create/edit project dialog; the owner keeps the handle and tears it down. */
export function mountProjectModal({ project, registeredProjects, options, t, close }: ProjectModalParams): { backdrop: HTMLElement; cleanup: () => void } {
    const isEdit = Boolean(project);
    const isRegistered = Boolean(project?.registeredProjectId);
    const registered = isRegistered
      ? registeredProjects.find((p) => p.id === project?.registeredProjectId)
      : undefined;

    const detectedPath =
      project?.repoRoot ||
      registered?.repoRoot ||
      "";

    const previousFocus = document.activeElement as HTMLElement | null;
    const backdrop = document.createElement("div");
    backdrop.className = "oc-modal-backdrop";

    const card = document.createElement("div");
    card.className = "oc-modal-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "oc-modal-title");

    // Header
    const header = document.createElement("div");
    header.className = "oc-modal-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "oc-modal-title-wrap";

    const title = document.createElement("h3");
    title.id = "oc-modal-title";
    title.className = "oc-modal-title";
    title.textContent = isEdit
      ? t("projectModal.title")
      : t("projectModal.createTitle");

    const badge = document.createElement("span");
    badge.className = `oc-modal-badge ${!isEdit ? "is-registered" : isRegistered ? "is-registered" : "is-inferred"}`;
    badge.textContent = !isEdit
      ? t("projectModal.newBadge")
      : isRegistered
      ? t("projectModal.registeredBadge")
      : t("projectModal.inferredBadge");

    titleWrap.append(title, badge);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "oc-modal-close-btn";
    closeBtn.innerHTML = "&times;";
    closeBtn.title = t("projectModal.cancel");
    closeBtn.onclick = () => close();

    header.append(titleWrap, closeBtn);

    // Body Form
    const body = document.createElement("div");
    body.className = "oc-modal-body";

    // Field: Name
    const nameField = document.createElement("div");
    nameField.className = "oc-modal-field";
    const nameLabel = document.createElement("label");
    nameLabel.textContent = t("projectModal.nameLabel");
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "oc-modal-input";
    nameInput.value = project?.name || "";
    nameInput.placeholder = t("projectModal.namePlaceholder");
    nameField.append(nameLabel, nameInput);

    // Field: Path
    const pathField = document.createElement("div");
    pathField.className = "oc-modal-field";
    const pathLabel = document.createElement("label");
    pathLabel.textContent = t("projectModal.pathLabel");
    const pathInput = document.createElement("input");
    pathInput.type = "text";
    pathInput.className = "oc-modal-input";
    pathInput.value = detectedPath;
    pathInput.placeholder = t("projectModal.pathPlaceholder");
    const pathHint = document.createElement("small");
    pathHint.className = "oc-modal-hint";
    pathHint.textContent = isRegistered
      ? t("projectModal.pathHintRegistered")
      : t("projectModal.pathHintInferred");
    pathField.append(pathLabel, pathInput, pathHint);

    const errorBanner = document.createElement("div");
    errorBanner.className = "oc-modal-error-banner";
    errorBanner.style.display = "none";

    body.append(nameField, pathField, errorBanner);

    // Actions Footer
    const footer = document.createElement("div");
    footer.className = "oc-modal-footer";

    const leftActions = document.createElement("div");
    leftActions.className = "oc-modal-left-actions";

    if (isRegistered && project?.registeredProjectId) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "oc-modal-btn oc-modal-btn-danger";
      removeBtn.textContent = t("projectModal.unregister");
      removeBtn.title = t("projectModal.unregister");

      let confirmRemove = false;
      let confirmTimeout: any = null;

      removeBtn.onclick = async () => {
        if (!confirmRemove) {
          confirmRemove = true;
          removeBtn.textContent = t("projectModal.unregisterConfirm");
          confirmTimeout = setTimeout(() => {
            confirmRemove = false;
            removeBtn.textContent = t("projectModal.unregister");
          }, 3500);
          return;
        }
        if (confirmTimeout) clearTimeout(confirmTimeout);
        removeBtn.disabled = true;
        removeBtn.textContent = t("projectModal.unregistering");
        errorBanner.style.display = "none";
        try {
          await options.onRemoveProject?.(project.registeredProjectId!);
          close();
        } catch (err: any) {
          removeBtn.disabled = false;
          removeBtn.textContent = t("projectModal.unregister");
          confirmRemove = false;
          errorBanner.textContent = err?.message || String(err);
          errorBanner.style.display = "block";
        }
      };
      leftActions.appendChild(removeBtn);
    }

    const rightActions = document.createElement("div");
    rightActions.className = "oc-modal-right-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "oc-modal-btn oc-modal-btn-secondary";
    cancelBtn.textContent = t("projectModal.cancel");
    cancelBtn.onclick = () => close();

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "oc-modal-btn oc-modal-btn-primary";
    saveBtn.textContent = !isEdit
      ? t("projectModal.createSubmit")
      : isRegistered
      ? t("projectModal.saveChanges")
      : t("projectModal.registerInOpenClaw");

    const doSave = async () => {
      const name = nameInput.value.trim();
      const path = pathInput.value.trim();
      if (!name) {
        nameInput.focus();
        return;
      }
      if (!path) {
        pathInput.focus();
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = t("projectModal.saving");
      errorBanner.style.display = "none";
      try {
        await options.onRegisterProject?.({
          id: project?.registeredProjectId,
          name,
          path,
        });
        close();
      } catch (err: any) {
        saveBtn.disabled = false;
        saveBtn.textContent = !isEdit
          ? t("projectModal.createSubmit")
          : isRegistered
          ? t("projectModal.saveChanges")
          : t("projectModal.registerInOpenClaw");
        const msg = err?.message || String(err);
        errorBanner.textContent = msg.includes("not a git checkout")
          ? "El directorio debe ser un repositorio Git (.git requerido por OpenClaw)."
          : msg;
        errorBanner.style.display = "block";
      }
    };

    saveBtn.onclick = doSave;

    nameInput.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doSave();
      }
    };
    pathInput.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doSave();
      }
    };

    rightActions.append(cancelBtn, saveBtn);
    footer.append(leftActions, rightActions);

    card.append(header, body, footer);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    const onBackdropClick = (e: MouseEvent) => {
      if (e.target === backdrop) {
        close();
      }
    };
    const onModalKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab") {
        const focusable = Array.from(card.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])"));
        const index = focusable.indexOf(document.activeElement as HTMLElement);
        const target = e.shiftKey ? (index <= 0 ? focusable.at(-1) : null) : (index < 0 || index === focusable.length - 1 ? focusable[0] : null);
        if (target) { e.preventDefault(); target.focus(); }
      }
    };

    backdrop.addEventListener("click", onBackdropClick);
    window.addEventListener("keydown", onModalKeyDown);

    const focusTimer = setTimeout(() => { if (backdrop.isConnected) nameInput.focus(); }, 20);
    const cleanup = () => {
      clearTimeout(focusTimer);
      previousFocus?.focus();
      backdrop.removeEventListener("click", onBackdropClick);
      window.removeEventListener("keydown", onModalKeyDown);
    };
    return { backdrop, cleanup };
}
