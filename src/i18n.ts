export type MessageKey =
  | "session.color"
  | "session.color.none"
  | "session.color.red"
  | "session.color.blue"
  | "session.color.green"
  | "session.color.yellow"
  | "session.color.purple"
  | "session.color.orange"
  | "session.color.pink"
  | "session.color.cyan"
  // Toolbar
  | "toolbar.switchToNative"
  | "toolbar.switchToNativeTooltip"
  | "toggle.label"
  | "toggle.actionShow"
  | "toggle.actionNative"
  | "toggle.opening"
  | "toggle.stale"
  | "toggle.back"
  | "toolbar.showArchived"
  | "toolbar.showArchivedTooltip"
  | "toolbar.filterDirect"
  | "toolbar.filterAll"
  | "toolbar.filterActive"
  | "toolbar.filterOlder"
  | "toolbar.filterInternal"
  | "toolbar.filterUnread"
  | "toolbar.filterGroup"
  | "toolbar.filterDirectTooltip"
  | "toolbar.filterAllTooltip"
  | "toolbar.filterActiveTooltip"
  | "toolbar.filterOlderTooltip"
  | "toolbar.filterInternalTooltip"
  | "toolbar.filterUnreadTooltip"
  | "toolbar.collapseAll"
  | "toolbar.expandAll"
  | "catalog.status"
  | "catalog.unavailable"
  | "catalog.terminal"
  | "catalog.aliasesAvailable"
  | "catalog.aliasesUnavailable"
  | "catalog.close"
  // Search
  | "search.placeholder"
  | "search.clear"
  // Agent rail
  | "agentRail.ariaLabel"
  | "agentRail.activeCount.one"
  | "agentRail.activeCount.other"
  | "agentRail.noActive"
  | "agentRail.clearFilterHint"
  | "agentRail.clickHint"
  | "agentRail.roleLabel"
  | "agentRail.specialtyLabel"
  | "agentRail.statusActive"
  | "agentRail.statusActivePlural"
  | "agentRail.statusInactive"
  | "agentRail.filterActiveSuffix"
  | "agentRail.clickFilter"
  | "agentRail.clickClearFilter"
  | "agentRail.middleClickNew"
  | "agentRail.toggleButton"
  | "agentRail.searchPlaceholder"
  | "agentRail.selectedCount.one"
  | "agentRail.selectedCount.other"
  | "agentRail.noSelected"
  | "agentRail.clear"
  | "agentRail.createSession"
  // Section headers
  | "sections.projects"
  | "sections.agentWorkspaces"
  // Project header actions
  | "project.otherSessions"
  | "project.newSession"
  | "project.newSessionWithAgent"
  | "project.editProject"
  | "project.sessionsCount.one"
  | "project.sessionsCount.other"
  | "project.activeCount.one"
  | "project.activeCount.other"
  // Project modal
  | "projectModal.title"
  | "projectModal.registeredBadge"
  | "projectModal.inferredBadge"
  | "projectModal.nameLabel"
  | "projectModal.namePlaceholder"
  | "projectModal.pathLabel"
  | "projectModal.pathPlaceholder"
  | "projectModal.pathHintRegistered"
  | "projectModal.pathHintInferred"
  | "projectModal.unregister"
  | "projectModal.unregisterConfirm"
  | "projectModal.unregistering"
  | "projectModal.cancel"
  | "projectModal.saveChanges"
  | "projectModal.registerInOpenClaw"
  | "projectModal.saving"
  // Session actions
  | "session.pin"
  | "session.unpin"
  | "session.pinnedTitle"
  | "session.archivedTitle"
  | "session.snoozedUntil"
  | "feedback.busy"
  | "feed.readRequired"
  | "project.editUnsupported"
  | "project.notRegistered"
  | "permission.adminRequired"
  | "session.copyId"
  | "session.copiedId"
  | "session.rename"
  | "session.editHint"
  | "session.saveRename"
  | "session.cancelRename"
  | "session.expandDelegations"
  | "session.collapseDelegations"
  | "session.delegationsCount.one"
  | "session.delegationsCount.other"
  | "session.delete"
  | "session.deleteConfirm"
  | "session.deleteMissingIdentity"
  | "session.moreOptions"
  | "session.copyAgentId"
  // Internal tasks divider
  | "tasks.dividerLabel"
  | "tasks.dividerTitle.one"
  | "tasks.dividerTitle.other"
  | "tasks.pruneTitleCount.one"
  | "tasks.pruneTitleCount.other"
  | "tasks.pruneTitle"
  | "tasks.pruneConfirm"
  | "tasks.pruneMissingIdentity"
  | "tasks.pruneReplaced"
  // Error state
  | "error.title"
  | "error.retry"
  // Footer
  | "footer.stats"
  | "footer.projects.one"
  | "footer.projects.other"
  | "footer.ofTotal"
  | "footer.sessions.one"
  | "footer.sessions.other"
  | "footer.refresh"
  | "footer.refreshTitle"
  | "footer.loadMore"
  | "footer.loadMoreTitle"
  | "footer.createProject"
  | "footer.pruneAll"
  | "footer.pruneAllConfirm.one"
  | "footer.pruneAllConfirm.other"
  | "footer.noPrunable"
  | "footer.pruneChanged.one"
  | "footer.pruneChanged.other"
  // Project modal additions
  | "projectModal.createTitle"
  | "projectModal.newBadge"
  | "projectModal.createSubmit"
  // Empty states
  | "empty.noResultsTitle"
  | "empty.noResultsQuery"
  | "empty.noSessionsTitle"
  | "empty.noSessionsAgent"
  | "empty.noSessionsFilter";

export type TranslationKey = MessageKey;
/** Base name of a message that has `.one` / `.other` variants, e.g. "project.sessionsCount". */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer Base}.one` ? Base : never) : never;
/**
 * Plural keys are addressed by their base name; the numeric `count` param selects the variant through
 * Intl.PluralRules (`<key>.one`, `<key>.other`), so "1 session" and "2 sessions" are both correct.
 */
export type Translator = (key: MessageKey | PluralKey, params?: Record<string, string | number>) => string;

const MESSAGES: Record<string, Record<MessageKey, string>> = {
  en: {
    "toolbar.switchToNative": "Switch to native view",
    "toolbar.switchToNativeTooltip": "Switch to OpenClaw's native session list. You come back with the Projects button in the sidebar.",
    "toggle.label": "Projects",
    "toggle.actionShow": "Show project view",
    "toggle.actionNative": "Back to the native view",
    "toggle.opening": "Switching view…",
    "toggle.stale": "This page only switches the session list. Nothing was changed.",
    "toggle.back": "Go back",
    "toolbar.showArchived": "Show archived",
    "toolbar.showArchivedTooltip": "Show archived and snoozed sessions, dimmed. They never count as active, unread or needing attention.",
    "toolbar.filterDirect": "Mine",
    "toolbar.filterAll": "All",
    "toolbar.filterActive": "Active",
    "toolbar.filterOlder": "Older",
    "toolbar.filterInternal": "Tasks",
    "toolbar.filterUnread": "Unread",
    "toolbar.filterGroup": "Filter sessions",
    "toolbar.filterDirectTooltip": "Mine (Direct operator chats)",
    "toolbar.filterAllTooltip": "All (All chats)",
    "toolbar.filterActiveTooltip": "Active (Chats with running tasks)",
    "toolbar.filterOlderTooltip": "Older (Inactive sessions from previous days to resume later)",
    "toolbar.filterInternalTooltip": "Delegated (Subagents and system tasks)",
    "toolbar.filterUnreadTooltip": "Unread (Chats with unread messages)",
    "toolbar.collapseAll": "Collapse all projects",
    "toolbar.expandAll": "Expand all projects",
    "catalog.status": "Project names: diagnostic",
    "catalog.unavailable": "Could not load projects (projects.list). Will retry on reconnect or refresh.",
    "catalog.terminal": "Could not load projects (projects.list: {code}). Not retried automatically; refresh after fixing access.",
    "catalog.aliasesAvailable": "Temporary configured name fallback available (labels only).",
    "catalog.aliasesUnavailable": "Temporary name fallback unavailable (project-sidebar.projectAliases).",
    "catalog.close": "Close diagnostic",

    "search.placeholder": "Search projects or sessions... (/)",
    "search.clear": "Clear search",

    "agentRail.ariaLabel": "Filter by agent",
    "agentRail.activeCount.one": "{count} active",
    "agentRail.activeCount.other": "{count} active",
    "agentRail.noActive": "No active tasks",
    "agentRail.clearFilterHint": "Click to clear filter",
    "agentRail.clickHint": "Click: Filter · Middle click: New session (/new)",
    "agentRail.roleLabel": "Role",
    "agentRail.specialtyLabel": "Specialty",
    "agentRail.statusActive": "1 active session",
    "agentRail.statusActivePlural": "{count} active sessions",
    "agentRail.statusInactive": "No active sessions",
    "agentRail.filterActiveSuffix": " (Filter applied)",
    "agentRail.clickFilter": "Click: Filter sessions",
    "agentRail.clickClearFilter": "Click: Clear filter",
    "agentRail.middleClickNew": "Middle-click: New session (/new)",
    "agentRail.toggleButton": "Agents",
    "agentRail.searchPlaceholder": "Search agent... (/)",
    "agentRail.selectedCount.one": "{count} agent selected",
    "agentRail.selectedCount.other": "{count} agents selected",
    "agentRail.noSelected": "No agents selected",
    "agentRail.clear": "Clear",
    "agentRail.createSession": "New session →",

    "sections.projects": "PROJECTS",
    "sections.agentWorkspaces": "AGENTS",

    "project.otherSessions": "Other sessions with {name}",
    "project.newSession": "New session in {name}",
    "project.newSessionWithAgent": "New session with {name}",
    "project.editProject": "Edit project {name}",
    "project.sessionsCount.one": "{count} session",
    "project.sessionsCount.other": "{count} sessions",
    "project.activeCount.one": "{count} active",
    "project.activeCount.other": "{count} active",

    "projectModal.title": "Edit Project",
    "projectModal.registeredBadge": "Registered in OpenClaw",
    "projectModal.inferredBadge": "Detected from sessions",
    "projectModal.nameLabel": "Project name",
    "projectModal.namePlaceholder": "Project name",
    "projectModal.pathLabel": "Directory / Path",
    "projectModal.pathPlaceholder": "/path/to/repo/or/dir",
    "projectModal.pathHintRegistered": "Path registered in OpenClaw to link checkouts and create worktrees.",
    "projectModal.pathHintInferred": "Local workspace or git repo path to register this project in OpenClaw.",
    "projectModal.unregister": "Unregister",
    "projectModal.unregisterConfirm": "Confirm unregister?",
    "projectModal.unregistering": "Unregistering…",
    "projectModal.cancel": "Cancel",
    "projectModal.saveChanges": "Save changes",
    "projectModal.registerInOpenClaw": "Register in OpenClaw",
    "projectModal.saving": "Saving…",

    "session.color": "Session color",
    "session.color.none": "No color",
    "session.color.red": "Red", "session.color.blue": "Blue",
    "session.color.green": "Green", "session.color.yellow": "Yellow",
    "session.color.purple": "Purple", "session.color.orange": "Orange",
    "session.color.pink": "Pink", "session.color.cyan": "Cyan",
    "session.pin": "Pin session to top",
    "session.unpin": "Unpin session",
    "session.pinnedTitle": "Pinned session",
    "session.archivedTitle": "Archived",
    "session.snoozedUntil": "Snoozed until {time}",
    "feedback.busy": "Operation in progress…",
    "feed.readRequired": "Sessions are unavailable: this connection lacks operator.read.",
    "project.editUnsupported": "This OpenClaw version has no safe way to edit registered projects. The existing registration was kept unchanged.",
    "project.notRegistered": "The project is no longer registered; refresh the list.",
    "permission.adminRequired": "Deleting sessions and transcripts requires the operator.admin permission.",
    "session.copyId": "Copy session ID",
    "session.copiedId": "ID copied!",
    "session.rename": "Rename session",
    "session.editHint": "Double click to edit",
    "session.saveRename": "Save name",
    "session.cancelRename": "Cancel",
    "session.expandDelegations": "Show delegated sessions",
    "session.collapseDelegations": "Hide delegated sessions",
    "session.delegationsCount.one": "{count} delegated",
    "session.delegationsCount.other": "{count} delegated",
    "session.delete": "Delete session",
    "session.deleteConfirm": "Confirm?",
    "session.deleteMissingIdentity": "The session identity could not be verified; nothing was deleted. Refresh and try again.",
    "session.moreOptions": "More options…",
    "session.copyAgentId": "Copy agent ID ({id})",

    "tasks.dividerLabel": "Tasks",
    "tasks.dividerTitle.one": "{count} task / subagent",
    "tasks.dividerTitle.other": "{count} tasks / subagents",
    "tasks.pruneTitleCount.one": "Clean {count} closed task",
    "tasks.pruneTitleCount.other": "Clean {count} closed tasks",
    "tasks.pruneTitle": "Clean closed tasks",
    "tasks.pruneConfirm": "Delete?",
    "tasks.pruneMissingIdentity": "identity could not be verified; nothing was deleted",
    "tasks.pruneReplaced": "replaced after confirmation; nothing was deleted",

    "error.title": "Error loading sessions",
    "error.retry": "Retry",

    "projectModal.createTitle": "Create Project",
    "projectModal.newBadge": "New",
    "projectModal.createSubmit": "Register project",

    "footer.stats": "{projects} · {sessions}",
    "footer.projects.one": "{count} project",
    "footer.projects.other": "{count} projects",
    "footer.ofTotal": " of {total}",
    "footer.sessions.one": "{label} session",
    "footer.sessions.other": "{label} sessions",
    "footer.refresh": "Refresh",
    "footer.refreshTitle": "Refresh sessions",
    "footer.loadMore": "Load more",
    "footer.loadMoreTitle": "Load more sessions",
    "footer.createProject": "Create new project",
    "footer.pruneAll": "Clean closed tasks & subagents",
    "footer.pruneAllConfirm.one": "Clean {count} closed task?",
    "footer.pruneAllConfirm.other": "Clean {count} closed tasks?",
    "footer.noPrunable": "No inactive tasks to clean",
    "footer.pruneChanged.one": "Closed tasks changed: click again to clean {count} task",
    "footer.pruneChanged.other": "Closed tasks changed: click again to clean {count} tasks",

    "empty.noResultsTitle": "No results",
    "empty.noResultsQuery": "No sessions found for \"{query}\"",
    "empty.noSessionsTitle": "No sessions",
    "empty.noSessionsAgent": "No sessions found for this agent with current filter.",
    "empty.noSessionsFilter": "No sessions match this filter.",
  },
  es: {
    "toolbar.switchToNative": "Cambiar a vista nativa",
    "toolbar.switchToNativeTooltip": "Cambia a la lista nativa de OpenClaw. Volvés con el botón Proyectos de la barra lateral.",
    "toggle.label": "Proyectos",
    "toggle.actionShow": "Mostrar vista de proyectos",
    "toggle.actionNative": "Volver a la vista nativa",
    "toggle.opening": "Cambiando de vista…",
    "toggle.stale": "Esta página solo cambia la lista de sesiones. No se modificó nada.",
    "toggle.back": "Volver",
    "toolbar.showArchived": "Mostrar archivadas",
    "toolbar.showArchivedTooltip": "Muestra las sesiones archivadas y pospuestas, atenuadas. Nunca cuentan como activas, no leídas ni con atención pendiente.",
    "toolbar.filterDirect": "Propios",
    "toolbar.filterAll": "Todos",
    "toolbar.filterActive": "Activos",
    "toolbar.filterOlder": "Viejas",
    "toolbar.filterInternal": "Tareas",
    "toolbar.filterUnread": "No leídos",
    "toolbar.filterGroup": "Filtrar sesiones",
    "toolbar.filterDirectTooltip": "Propios (Chats directos del operador)",
    "toolbar.filterAllTooltip": "Todos (Todos los chats)",
    "toolbar.filterActiveTooltip": "Activos (Chats con tareas en ejecución)",
    "toolbar.filterOlderTooltip": "Viejas (Sesiones inactivas o de días anteriores para retomar)",
    "toolbar.filterInternalTooltip": "Delegados (Subagentes y tareas automáticas)",
    "toolbar.filterUnreadTooltip": "No leídos (Chats con mensajes sin leer)",
    "toolbar.collapseAll": "Colapsar todos los proyectos",
    "toolbar.expandAll": "Expandir todos los proyectos",
    "catalog.status": "Nombres de proyectos: diagnóstico",
    "catalog.unavailable": "No se pudieron cargar proyectos (projects.list). Se reintentará al reconectar o actualizar.",
    "catalog.terminal": "No se pudieron cargar proyectos (projects.list: {code}). Sin reintento automático; actualice tras corregir el acceso.",
    "catalog.aliasesAvailable": "Respaldo temporal de nombres configurados disponible (sólo etiquetas).",
    "catalog.aliasesUnavailable": "Respaldo temporal de nombres no disponible (project-sidebar.projectAliases).",
    "catalog.close": "Cerrar diagnóstico",

    "search.placeholder": "Buscar proyectos o sesiones... (/)",
    "search.clear": "Limpiar búsqueda",

    "agentRail.ariaLabel": "Filtrar por agente",
    "agentRail.activeCount.one": "{count} activa",
    "agentRail.activeCount.other": "{count} activas",
    "agentRail.noActive": "Sin tareas activas",
    "agentRail.clearFilterHint": "Click para quitar filtro",
    "agentRail.clickHint": "Click: Filtrar · Click central: Nueva sesión (/new)",
    "agentRail.roleLabel": "Rol",
    "agentRail.specialtyLabel": "Especialidad",
    "agentRail.statusActive": "1 sesión activa",
    "agentRail.statusActivePlural": "{count} sesiones activas",
    "agentRail.statusInactive": "Sin sesiones activas",
    "agentRail.filterActiveSuffix": " (Filtro aplicado)",
    "agentRail.clickFilter": "Click: Filtrar sesiones",
    "agentRail.clickClearFilter": "Click: Quitar filtro",
    "agentRail.middleClickNew": "Click central: Nueva sesión (/new)",
    "agentRail.toggleButton": "Agentes",
    "agentRail.searchPlaceholder": "Buscar agente... (/)",
    "agentRail.selectedCount.one": "{count} agente seleccionado",
    "agentRail.selectedCount.other": "{count} agentes seleccionados",
    "agentRail.noSelected": "Sin agentes seleccionados",
    "agentRail.clear": "Limpiar",
    "agentRail.createSession": "Crear sesión →",

    "sections.projects": "PROYECTOS",
    "sections.agentWorkspaces": "AGENTES",

    "project.otherSessions": "Otras sesiones de {name}",
    "project.newSession": "Nueva sesión en {name}",
    "project.newSessionWithAgent": "Nueva sesión con {name}",
    "project.editProject": "Editar proyecto {name}",
    "project.sessionsCount.one": "{count} sesión",
    "project.sessionsCount.other": "{count} sesiones",
    "project.activeCount.one": "{count} activa",
    "project.activeCount.other": "{count} activas",

    "projectModal.title": "Editar Proyecto",
    "projectModal.registeredBadge": "Registrado en OpenClaw",
    "projectModal.inferredBadge": "Detectado de sesiones",
    "projectModal.nameLabel": "Nombre del proyecto",
    "projectModal.namePlaceholder": "Nombre del proyecto",
    "projectModal.pathLabel": "Ruta / Directorio (path)",
    "projectModal.pathPlaceholder": "/ruta/al/directorio/o/repo",
    "projectModal.pathHintRegistered": "Ruta registrada en OpenClaw para vincular checkout y crear worktrees.",
    "projectModal.pathHintInferred": "Ruta local del repositorio o workspace para registrar el proyecto en OpenClaw.",
    "projectModal.unregister": "Desregistrar",
    "projectModal.unregisterConfirm": "¿Confirmar?",
    "projectModal.unregistering": "Desregistrando…",
    "projectModal.cancel": "Cancelar",
    "projectModal.saveChanges": "Guardar cambios",
    "projectModal.registerInOpenClaw": "Registrar en OpenClaw",
    "projectModal.saving": "Guardando…",

    "session.color": "Color de sesión",
    "session.color.none": "Sin color",
    "session.color.red": "Rojo", "session.color.blue": "Azul",
    "session.color.green": "Verde", "session.color.yellow": "Amarillo",
    "session.color.purple": "Violeta", "session.color.orange": "Naranja",
    "session.color.pink": "Rosa", "session.color.cyan": "Cian",
    "session.pin": "Fijar sesión arriba",
    "session.unpin": "Desfijar sesión",
    "session.pinnedTitle": "Sesión fijada",
    "session.archivedTitle": "Archivada",
    "session.snoozedUntil": "Pospuesta hasta {time}",
    "feedback.busy": "Operación en curso…",
    "feed.readRequired": "Sesiones no disponibles: esta conexión no tiene operator.read.",
    "project.editUnsupported": "Esta versión de OpenClaw no ofrece edición segura de proyectos registrados. El registro existente se conservó sin cambios.",
    "project.notRegistered": "El proyecto ya no está registrado; actualice la lista.",
    "permission.adminRequired": "Eliminar sesiones y transcripciones requiere permiso operator.admin.",
    "session.copyId": "Copiar ID de sesión",
    "session.copiedId": "¡ID copiado!",
    "session.rename": "Renombrar sesión",
    "session.editHint": "Doble click para editar",
    "session.saveRename": "Guardar",
    "session.cancelRename": "Cancelar",
    "session.expandDelegations": "Ver delegaciones",
    "session.collapseDelegations": "Ocultar delegaciones",
    "session.delegationsCount.one": "{count} delegada",
    "session.delegationsCount.other": "{count} delegadas",
    "session.delete": "Eliminar sesión",
    "session.deleteConfirm": "¿Confirmar?",
    "session.deleteMissingIdentity": "No se pudo verificar la identidad de la sesión; no se eliminó nada. Actualizá e intentá de nuevo.",
    "session.moreOptions": "Más opciones…",
    "session.copyAgentId": "Copiar ID del agente ({id})",

    "tasks.dividerLabel": "Tareas",
    "tasks.dividerTitle.one": "{count} tarea / subagente",
    "tasks.dividerTitle.other": "{count} tareas / subagentes",
    "tasks.pruneTitleCount.one": "Limpiar {count} tarea cerrada",
    "tasks.pruneTitleCount.other": "Limpiar {count} tareas cerradas",
    "tasks.pruneTitle": "Limpiar tareas cerradas",
    "tasks.pruneConfirm": "¿Borrar?",
    "tasks.pruneMissingIdentity": "no se pudo verificar su identidad; no se eliminó nada",
    "tasks.pruneReplaced": "reemplazada después de la confirmación; no se eliminó nada",

    "error.title": "Error al cargar sesiones",
    "error.retry": "Reintentar",

    "projectModal.createTitle": "Crear Proyecto",
    "projectModal.newBadge": "Nuevo",
    "projectModal.createSubmit": "Registrar proyecto",

    "footer.stats": "{projects} · {sessions}",
    "footer.projects.one": "{count} proyecto",
    "footer.projects.other": "{count} proyectos",
    "footer.ofTotal": " de {total}",
    "footer.sessions.one": "{label} sesión",
    "footer.sessions.other": "{label} sesiones",
    "footer.refresh": "Refrescar",
    "footer.refreshTitle": "Refrescar sesiones",
    "footer.loadMore": "Cargar más",
    "footer.loadMoreTitle": "Cargar más sesiones",
    "footer.createProject": "Crear nuevo proyecto",
    "footer.pruneAll": "Limpiar subagentes y tareas cerradas",
    "footer.pruneAllConfirm.one": "¿Limpiar {count} tarea cerrada?",
    "footer.pruneAllConfirm.other": "¿Limpiar {count} tareas cerradas?",
    "footer.noPrunable": "No hay tareas inactivas para limpiar",
    "footer.pruneChanged.one": "Las tareas cerradas cambiaron: hacé clic de nuevo para limpiar {count} tarea",
    "footer.pruneChanged.other": "Las tareas cerradas cambiaron: hacé clic de nuevo para limpiar {count} tareas",

    "empty.noResultsTitle": "Sin resultados",
    "empty.noResultsQuery": "No se encontraron sesiones para \"{query}\"",
    "empty.noSessionsTitle": "Sin sesiones",
    "empty.noSessionsAgent": "No hay sesiones para este agente con el filtro actual.",
    "empty.noSessionsFilter": "No hay sesiones en este filtro.",
  },
};

export function createTranslator(locale?: string): Translator {
  const norm = (locale || "es").toLowerCase();
  const lang = norm.startsWith("en") ? "en" : "es";
  const dict = MESSAGES[lang] || MESSAGES.es;

  const rules = new Intl.PluralRules(lang);
  const resolve = (key: MessageKey | PluralKey, params?: Record<string, string | number>): MessageKey => {
    const count = params?.count;
    if (typeof count !== "number") return key as MessageKey;
    const specific = `${key}.${rules.select(count)}` as MessageKey;
    if (specific in MESSAGES.en) return specific;
    const other = `${key}.other` as MessageKey;
    return other in MESSAGES.en ? other : key as MessageKey;
  };

  return (requested, params) => {
    const key = resolve(requested, params);
    let text = dict[key] || MESSAGES.es[key] || MESSAGES.en[key] || key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return text;
  };
}
