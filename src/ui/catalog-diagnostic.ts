import { type Translator } from "../i18n.ts";
import { closeActiveContextMenu, setActiveContextMenu } from "./context-menus/shared.ts";

/** Read-only detail using the shared fixed-overlay lifecycle (keyboard and touch). */
export function showCatalogDiagnostic(anchor: HTMLButtonElement, message: string, t: Translator): HTMLElement {
  closeActiveContextMenu();
  const detail = document.createElement("div");
  detail.className = "oc-context-menu oc-catalog-diagnostic";
  detail.setAttribute("role", "dialog");
  detail.setAttribute("aria-label", t("catalog.status"));
  const text = document.createElement("p");
  text.textContent = message;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "oc-context-item";
  close.textContent = t("catalog.close");
  detail.append(text, close);
  const width = Math.min(270, (window.innerWidth || 1024) - 20);
  const rect = anchor.getBoundingClientRect();
  detail.style.width = `${width}px`;
  detail.style.minWidth = "0";
  detail.style.left = `${Math.max(10, Math.min((window.innerWidth || 1024) - width - 10, rect.right - width))}px`;
  detail.style.top = `${rect.bottom + 4}px`;
  document.body.append(detail);
  const height = detail.getBoundingClientRect().height;
  detail.style.top = `${Math.max(10, Math.min(rect.bottom + 4, (window.innerHeight || 768) - height - 10))}px`;
  const dismiss = () => { closeActiveContextMenu(); anchor.focus({ preventScroll: true }); };
  close.onclick = dismiss;
  const outside = (event: Event) => {
    if (!detail.contains(event.target as Node) && !anchor.contains(event.target as Node)) closeActiveContextMenu();
  };
  const keyboard = (event: KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); dismiss(); }
    // This small dialog has one control; Tab returns to the ordinary toolbar.
    if (event.key === "Tab") { closeActiveContextMenu(); anchor.focus({ preventScroll: true }); }
  };
  document.addEventListener("pointerdown", outside);
  window.addEventListener("keydown", keyboard);
  setActiveContextMenu(() => {
    document.removeEventListener("pointerdown", outside);
    window.removeEventListener("keydown", keyboard);
    detail.remove();
  });
  anchor.setAttribute("aria-expanded", "true");
  close.focus({ preventScroll: true });
  return detail;
}
