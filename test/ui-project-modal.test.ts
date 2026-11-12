import test from "node:test";
import assert from "node:assert/strict";
import { dom, row, agents, makeView, tick } from "./helpers/dom.ts";

test("project edit button opens modal and calls onRegisterProject", async () => {
  dom();
  let registeredPayload: any = null;
  const view = makeView({
    onRegisterProject: async (payload: any) => { registeredPayload = payload; },
  });
  const registeredProjects = [{ id: "proj-1", displayName: "My Project", repoRoot: "/path/to/my-project" }];
  view.updateSessions([row("s1", { projectId: "proj-1" })], "", agents, registeredProjects);

  const moreBtn = view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn");
  assert.ok(moreBtn, "Project header should have a more options button");
  moreBtn.click();

  const editBtn = document.querySelector<HTMLButtonElement>(".oc-project-edit-btn");
  assert.ok(editBtn, "Project context menu should have an edit button");

  editBtn.click();
  const modal = document.querySelector(".oc-modal-card");
  assert.ok(modal, "Modal should be open in the document");

  const nameInput = modal.querySelector<HTMLInputElement>(".oc-modal-input[placeholder='Nombre del proyecto']")!;
  assert.equal(nameInput.value, "My Project");

  const pathInput = modal.querySelector<HTMLInputElement>(".oc-modal-input[placeholder='/ruta/al/directorio/o/repo']")!;
  assert.equal(pathInput.value, "/path/to/my-project");

  // Modify name and submit
  nameInput.value = "Updated Project Name";
  const saveBtn = modal.querySelector<HTMLButtonElement>(".oc-modal-btn-primary")!;
  saveBtn.click();
  await tick();

  assert.deepEqual(registeredPayload, {
    id: "proj-1",
    name: "Updated Project Name",
    path: "/path/to/my-project",
  });
  assert.equal(document.querySelector(".oc-modal-backdrop"), null, "Modal should close on save");
  view.dispose();
});

test("project modal displays error banner and stays open when registration fails", async () => {
  dom();
  const view = makeView({
    onRegisterProject: async () => {
      throw new Error("project path is not a git checkout: /home/demo-user");
    },
  });
  view.updateSessions([row("s1", { projectId: "proj-1" })], "", agents);
  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const editBtn = document.querySelector<HTMLButtonElement>(".oc-project-edit-btn")!;
  editBtn.click();
  const modal = document.querySelector(".oc-modal-card")!;
  const pathInput = modal.querySelector<HTMLInputElement>("input[placeholder='/ruta/al/directorio/o/repo']")!;
  pathInput.value = "/home/demo-user";
  const saveBtn = modal.querySelector<HTMLButtonElement>(".oc-modal-btn-primary")!;
  saveBtn.click();
  await tick();

  const errorBanner = modal.querySelector<HTMLElement>(".oc-modal-error-banner")!;
  assert.ok(errorBanner);
  assert.equal(errorBanner.style.display, "block");
  assert.match(errorBanner.textContent!, /repositorio Git/);
  assert.ok(document.querySelector(".oc-modal-backdrop"), "Modal should remain open on failure");

  view.dispose();
});

test("project edit modal allows unregistering a project with confirmation", async () => {
  dom();
  let removedProjectId: string | null = null;
  const view = makeView({
    onRemoveProject: async (id: string) => { removedProjectId = id; },
  });
  const registeredProjects = [{ id: "proj-to-remove", displayName: "Old Project", repoRoot: "/path/to/old" }];
  view.updateSessions([row("s1", { projectId: "proj-to-remove" })], "", agents, registeredProjects);

  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const editBtn = document.querySelector<HTMLButtonElement>(".oc-project-edit-btn")!;
  editBtn.click();
  const modal = document.querySelector(".oc-modal-card")!;
  const removeBtn = modal.querySelector<HTMLButtonElement>(".oc-modal-btn-danger")!;
  assert.ok(removeBtn);
  assert.equal(removeBtn.textContent, "Desregistrar");

  // First click: prompts for confirmation
  removeBtn.click();
  assert.equal(removeBtn.textContent, "¿Confirmar?");
  assert.equal(removedProjectId, null);

  // Second click: confirms unregistration
  removeBtn.click();
  await tick();

  assert.equal(removedProjectId, "proj-to-remove");
  assert.equal(document.querySelector(".oc-modal-backdrop"), null);
  view.dispose();
});

test("i18n adapts UI elements and modals to English when locale is en", async () => {
  dom();
  const view = makeView({ locale: "en" });
  assert.equal(view.element.querySelector("input.oc-search-input")!.getAttribute("placeholder"), "Search projects or sessions... (/)");
  assert.equal(view.element.querySelector(".oc-native-switch-btn")!.getAttribute("aria-label"), "Switch to native view");
  assert.equal(view.element.querySelector(".oc-archived-toggle-btn")!.getAttribute("aria-label"), "Show archived");

  const allBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='All']");
  const activeBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Active']");
  const olderBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Older']");
  const unreadBtn = view.element.querySelector<HTMLButtonElement>("button[aria-label='Unread']");
  assert.ok(allBtn, "All filter button must exist with en aria-label");
  assert.ok(activeBtn, "Active filter button must exist with en aria-label");
  assert.ok(olderBtn, "Older filter button must exist with en aria-label");
  assert.ok(unreadBtn, "Unread filter button must exist with en aria-label");

  view.updateSessions([
    row("s1", { projectId: "AlphaProject" }),
    row("s2", { projectId: "", workspaceDir: "/home/user/.openclaw/workspaces/worker" })
  ], "", agents);
  const agentsGroup = view.element.querySelector(".oc-agents-group-card")!;
  assert.ok(agentsGroup, "Agents group accordion card must exist");
  assert.match(agentsGroup.querySelector(".oc-project-card-title")!.textContent!, /AGENTS/);

  view.element.querySelector<HTMLButtonElement>(".oc-project-more-btn")!.click();
  const editBtn = document.querySelector<HTMLButtonElement>(".oc-project-edit-btn")!;
  assert.match(editBtn.textContent!, /Edit project AlphaProject/);

  // Open modal in en
  editBtn.click();
  const modal = document.querySelector(".oc-modal-card")!;
  assert.ok(modal);
  assert.equal(modal.querySelector(".oc-modal-title")!.textContent, "Edit Project");
  assert.equal(modal.querySelector(".oc-modal-btn-secondary")!.textContent, "Cancel");
  assert.equal(modal.querySelector(".oc-modal-btn-primary")!.textContent, "Register in OpenClaw");

  // Close modal
  modal.querySelector<HTMLButtonElement>(".oc-modal-btn-secondary")!.click();
  assert.equal(document.querySelector(".oc-modal-backdrop"), null);

  // Empty state with search query in en
  const searchInput = view.element.querySelector<HTMLInputElement>("input.oc-search-input")!;
  searchInput.value = "nonexistent";
  searchInput.oninput!(new Event("input") as any);
  assert.match(view.element.textContent!, /No results/);
  assert.match(view.element.textContent!, /No sessions found for "nonexistent"/);

  // Footer buttons in en
  assert.equal(view.element.querySelector<HTMLButtonElement>(".oc-load-more-btn")!.title, "Load more sessions");
  assert.equal(view.element.querySelector<HTMLButtonElement>(".oc-refresh-btn")!.title, "Refresh sessions");
  assert.equal(view.element.querySelector<HTMLButtonElement>(".oc-create-project-btn")!.title, "Create new project");
  assert.equal(view.element.querySelector<HTMLButtonElement>(".oc-prune-all-btn")!.getAttribute("aria-label"), "Clean closed tasks & subagents");

  view.dispose();
});

test("footer create project button opens creation modal and submits", async () => {
  dom();
  let registered: any = null;
  const view = makeView({
    locale: "es",
    onRegisterProject: (project: any) => { registered = project; },
  });

  const createBtn = view.element.querySelector<HTMLButtonElement>(".oc-create-project-btn")!;
  assert.ok(createBtn);
  assert.equal(createBtn.title, "Crear nuevo proyecto");

  createBtn.click();
  const modal = document.querySelector(".oc-modal-card")!;
  assert.ok(modal);
  assert.equal(modal.querySelector(".oc-modal-title")!.textContent, "Crear Proyecto");
  assert.equal(modal.querySelector(".oc-modal-badge")!.textContent, "Nuevo");

  const nameInput = modal.querySelector<HTMLInputElement>("input[placeholder='Nombre del proyecto']")!;
  const pathInput = modal.querySelector<HTMLInputElement>("input[placeholder='/ruta/al/directorio/o/repo']")!;
  nameInput.value = "NewProject";
  pathInput.value = "/srv/projects/NewProject";

  modal.querySelector<HTMLButtonElement>(".oc-modal-btn-primary")!.click();
  await tick();

  assert.deepEqual(registered, {
    id: undefined,
    name: "NewProject",
    path: "/srv/projects/NewProject",
  });
  assert.equal(document.querySelector(".oc-modal-backdrop"), null);

  view.dispose();
});
