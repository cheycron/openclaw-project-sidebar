import { type Translator } from "../i18n.ts";
import { SVG_BROOM, SVG_CHECK, setIconLabel } from "./icons.ts";

/**
 * Divider for internal / system sessions inside an agent or project.
 */
export function createInternalDivider(
  count: number,
  onPrune?: () => void,
  prunableCount?: number,
  onDisposer?: (dispose: () => void) => void,
  t?: Translator
): HTMLElement {
  const divider = document.createElement("div");
  divider.className = "oc-internal-divider";

  const label = document.createElement("span");
  label.className = "oc-internal-divider-label";
  label.textContent = t ? t("tasks.dividerLabel") : "Tareas";
  label.title = t ? t("tasks.dividerTitle", { count }) : `${count} tareas / subagentes`;
  divider.appendChild(label);

  if (onPrune && (prunableCount === undefined || prunableCount > 0)) {
    const pruneBtn = document.createElement("button");
    pruneBtn.type = "button";
    pruneBtn.className = "oc-prune-btn";
    pruneBtn.innerHTML = SVG_BROOM;
    pruneBtn.title = prunableCount !== undefined
      ? (t ? t("tasks.pruneTitleCount", { count: prunableCount }) : `Limpiar ${prunableCount} tareas cerradas`)
      : (t ? t("tasks.pruneTitle") : "Limpiar tareas cerradas");

    let confirming = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    onDisposer?.(() => { if (timer) clearTimeout(timer); });

    pruneBtn.onclick = (e) => {
      e.stopPropagation();
      if (!confirming) {
        confirming = true;
        pruneBtn.classList.add("is-confirming");
        setIconLabel(pruneBtn, SVG_CHECK, t ? t("tasks.pruneConfirm") : "Delete?");
        timer = setTimeout(() => {
          confirming = false;
          pruneBtn.classList.remove("is-confirming");
          pruneBtn.innerHTML = SVG_BROOM;
        }, 3500);
      } else {
        if (timer) clearTimeout(timer);
        confirming = false;
        pruneBtn.classList.remove("is-confirming");
        pruneBtn.innerHTML = SVG_BROOM;
        onPrune();
      }
    };

    divider.appendChild(pruneBtn);
  }

  return divider;
}
