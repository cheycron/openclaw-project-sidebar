import type { Translator } from "../../i18n.ts";
import { SVG_CLOSE, SVG_SEARCH } from "./icons.ts";

export interface SearchBarDeps {
  t: Translator;
  /** Called with the trimmed query after user edits (typing, Escape, clear button). */
  onQueryChange: (query: string) => void;
}

/** Search field with clear button; the owner keeps the query, this only reports user edits. */
export class SidebarSearch {
  public readonly element: HTMLElement;
  public readonly input: HTMLInputElement;
  private readonly clearBtn: HTMLButtonElement;

  constructor(private readonly deps: SearchBarDeps) {
    const { t } = deps;
    this.element = document.createElement("div");
    this.element.className = "oc-search-container";

    const wrapper = document.createElement("div");
    wrapper.className = "oc-search-wrapper";

    const icon = document.createElement("span");
    icon.className = "oc-search-icon";
    icon.innerHTML = SVG_SEARCH;

    this.input = document.createElement("input");
    this.input.type = "search";
    this.input.className = "oc-search-input";
    this.input.placeholder = t("search.placeholder");
    this.input.setAttribute("aria-label", t("search.placeholder"));

    this.clearBtn = document.createElement("button");
    this.clearBtn.type = "button";
    this.clearBtn.className = "oc-search-clear-btn";
    this.clearBtn.innerHTML = SVG_CLOSE;
    this.clearBtn.title = t("search.clear");
    this.clearBtn.style.display = "none";

    this.input.oninput = () => this.commit(this.input.value.trim());
    this.input.onkeydown = (event) => {
      if (event.key === "Escape") this.clear();
    };
    this.clearBtn.onclick = () => {
      this.clearBtn.style.display = "none";
      this.input.value = "";
      this.input.focus();
      deps.onQueryChange("");
    };

    wrapper.append(icon, this.input, this.clearBtn);
    this.element.append(wrapper);
  }

  /** Programmatic update (no change notification). */
  public setQuery(query: string): void {
    this.input.value = query;
    this.clearBtn.style.display = query ? "inline-flex" : "none";
  }

  public focus(options?: FocusOptions): void {
    this.input.focus(options);
  }

  private clear(): void {
    this.input.value = "";
    this.commit("");
  }

  private commit(query: string): void {
    this.clearBtn.style.display = query ? "inline-flex" : "none";
    this.deps.onQueryChange(query);
  }
}

/**
 * Global shortcut: '/' or Ctrl+K focuses the search input unless the user is already typing
 * somewhere. `isActive` gates on the view being mounted and presented.
 */
export function createSearchShortcut(search: SidebarSearch, isActive: () => boolean): (event: KeyboardEvent) => void {
  return (event) => {
    if (
      isActive() &&
      !(document.activeElement as HTMLElement | null)?.isContentEditable &&
      (event.key === "/" || (event.ctrlKey && event.key.toLowerCase() === "k")) &&
      document.activeElement !== search.input &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")
    ) {
      event.preventDefault();
      search.input.focus();
      search.input.select();
    }
  };
}
