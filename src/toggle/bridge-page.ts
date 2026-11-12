// Minimal content of the plugin-owned bridge page behind the sidebar "Projects" button, so it is never blank
// while the host navigates away. It only touches the container the host created for this page, never a host
// element. A stale entry (reached by back/forward, not by a click) also gets a way out: `onLeave` adds a button.
export function renderBridgeMessage(container: HTMLElement, text: string, leave?: { label: string; onLeave: () => void }): () => void {
  const message = document.createElement("p");
  message.className = "oc-project-reentry";
  message.setAttribute("role", "status");
  message.textContent = text;
  if (leave) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "oc-project-reentry-leave";
    button.textContent = leave.label;
    button.onclick = leave.onLeave;
    message.append(" ", button);
  }
  container.appendChild(message);
  return () => message.remove();
}
