/**
 * Tracks which rendered elements belong to which conversation so selection changes patch
 * classes in place instead of rebuilding the list.
 */
export class SelectionHighlight {
  private readonly sessionElements = new Map<string, HTMLElement[]>();
  private readonly mainHeaders = new Map<string, HTMLElement[]>();
  private highlighted = "";

  /** Re-index after the live tree changed, marking the current selection while at it. */
  public reindex(live: HTMLElement, selectedIdentity: string): void {
    this.sessionElements.clear();
    this.mainHeaders.clear();
    for (const element of live.querySelectorAll<HTMLElement>(".oc-session-card")) {
      const id = element.dataset.sessionIdentity!;
      const elements = this.sessionElements.get(id) || [];
      element.classList.toggle("is-selected", id === selectedIdentity);
      elements.push(element);
      this.sessionElements.set(id, elements);
    }
    for (const element of live.querySelectorAll<HTMLElement>("[data-main-session-identity]")) {
      const id = element.dataset.mainSessionIdentity!;
      const elements = this.mainHeaders.get(id) || [];
      element.classList.toggle("is-selected", id === selectedIdentity);
      markCurrent(element, id === selectedIdentity);
      elements.push(element);
      this.mainHeaders.set(id, elements);
    }
  }

  /** Forces the next `apply` to touch every indexed element. */
  public invalidate(): void {
    this.highlighted = "";
  }

  public apply(selectedIdentity: string): void {
    if (this.highlighted === selectedIdentity) return;
    for (const id of new Set([this.highlighted, selectedIdentity])) {
      const selected = id === selectedIdentity;
      for (const header of this.mainHeaders.get(id) || []) {
        header.classList.toggle("is-selected", selected);
        markCurrent(header, selected);
      }
      for (const card of this.sessionElements.get(id) || []) card.classList.toggle("is-selected", selected);
    }
    this.highlighted = selectedIdentity;
  }

  public clear(): void {
    this.sessionElements.clear();
    this.mainHeaders.clear();
  }
}

function markCurrent(header: HTMLElement, selected: boolean): void {
  const button = header.querySelector(".oc-agent-main-btn");
  if (selected) button?.setAttribute("aria-current", "page");
  else button?.removeAttribute("aria-current");
}
