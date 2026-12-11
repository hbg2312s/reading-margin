import { App } from "obsidian";
import { HIGHLIGHT_COLORS, type Highlight, type HighlightColor, type MarginSettings } from "./types";
import { parseTags, tagsToInput } from "./tags";
import { copyText, el, formatDate, positionFloating } from "./ui";

export interface PopoverHost {
  app: App;
  getSettings(): MarginSettings;
  getLanguage(): string;
  translate(key: string, vars?: Record<string, string | number>): string;
  colorLabel(color: HighlightColor): string;
  updateHighlight(path: string, id: string, patch: Partial<Highlight>): Promise<void>;
  removeHighlight(path: string, id: string): Promise<void>;
  notify(message: string): void;
}

export class HighlightPopover {
  private element: HTMLElement | null = null;
  private current: { path: string; highlight: Highlight; anchor: HTMLElement | null } | null = null;
  private timer: number | null = null;
  private deleteArmed = 0;
  private listeners: Array<{ target: EventTarget; type: string; handler: EventListener; capture: boolean }> = [];

  constructor(private host: PopoverHost) {
    this.bind(document, "pointerdown", (event) => {
      if (!this.element) return;
      const target = event.target as Node;
      if (this.element.contains(target)) return;
      if (this.current?.anchor?.contains(target)) return;
      this.close();
    }, true);
    this.bind(document, "keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape" && this.element) this.close();
    }, true);
    this.bind(document, "scroll", (event) => {
      if (!this.element) return;
      if (this.element.contains(event.target as Node)) return;
      this.close();
    }, true);
  }

  private bind(target: EventTarget, type: string, handler: EventListener, capture: boolean): void {
    target.addEventListener(type, handler, capture);
    this.listeners.push({ target, type, handler, capture });
  }

  destroy(): void {
    this.close();
    for (const listener of this.listeners) {
      listener.target.removeEventListener(listener.type, listener.handler, listener.capture);
    }
    this.listeners = [];
  }

  get isOpen(): boolean {
    return Boolean(this.element);
  }

  open(path: string, highlight: Highlight, anchor: HTMLElement | null, fallbackRect?: DOMRect | { top: number; bottom: number; left: number; right: number }, focusNote = false): void {
    this.close();
    this.current = { path, highlight: { ...highlight }, anchor };
    const settings = this.host.getSettings();
    const mobile = document.body.classList.contains("is-mobile") || window.innerWidth < 600;
    const box = el("div", `rm-popover rm-ui${mobile ? " rm-popover-mobile" : ""}`);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", this.host.translate("popover.title"));

    const head = el("div", "rm-popover-head");
    const dot = el("span", `rm-color-dot rm-c-${highlight.color}`);
    dot.style.setProperty("--rm-c", settings.colors[highlight.color]);
    head.appendChild(dot);
    head.appendChild(el("span", "rm-popover-title", this.host.translate("popover.title")));
    const close = el("button", "rm-icon-button rm-popover-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", this.host.translate("popover.delete"));
    close.setAttribute("title", this.host.translate("popover.delete"));
    close.addEventListener("click", () => {
      const current = this.current;
      this.close();
      if (current) void this.host.removeHighlight(current.path, current.highlight.id);
    });
    head.appendChild(close);
    box.appendChild(head);

    const quote = el("blockquote", "rm-popover-quote", highlight.anchor.quote);
    box.appendChild(quote);

    const textarea = el("textarea", "rm-popover-note");
    textarea.value = highlight.note || "";
    textarea.placeholder = this.host.translate("popover.placeholder");
    textarea.rows = 3;
    textarea.addEventListener("input", () => {
      if (this.timer != null) window.clearTimeout(this.timer);
      const value = textarea.value;
      this.timer = window.setTimeout(() => {
        this.timer = null;
        void this.saveNote(value);
      }, 500);
    });
    textarea.addEventListener("blur", () => {
      if (this.timer != null) {
        window.clearTimeout(this.timer);
        this.timer = null;
        void this.saveNote(textarea.value);
      }
    });
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        this.close();
      }
    });
    box.appendChild(textarea);

    const colors = el("div", "rm-popover-colors");
    for (const color of HIGHLIGHT_COLORS) {
      const button = el("button", "rm-swatch");
      button.type = "button";
      button.dataset.color = color;
      button.style.setProperty("--rm-c", settings.colors[color]);
      button.setAttribute("title", this.host.colorLabel(color));
      button.setAttribute("aria-label", this.host.colorLabel(color));
      if (color === highlight.color) button.classList.add("is-active");
      button.appendChild(el("span", "rm-swatch-dot"));
      button.addEventListener("click", () => {
        void this.changeColor(color, colors);
      });
      colors.appendChild(button);
    }
    box.appendChild(colors);

    const tagsRow = el("label", "rm-popover-tags");
    tagsRow.appendChild(el("span", "rm-popover-tags-label", this.host.translate("popover.tags")));
    const tagsInput = el("input", "rm-popover-tags-input") as HTMLInputElement;
    tagsInput.type = "text";
    tagsInput.placeholder = this.host.translate("popover.tagsPlaceholder");
    tagsInput.value = tagsToInput(highlight.tags);
    const commitTags = () => {
      const current = this.current;
      if (!current) return;
      const tags = parseTags(tagsInput.value);
      const existing = (current.highlight.tags || []).join("\u0000");
      if (existing === tags.join("\u0000")) return;
      current.highlight.tags = tags;
      tagsInput.value = tagsToInput(tags);
      void this.host.updateHighlight(current.path, current.highlight.id, { tags });
    };
    tagsInput.addEventListener("blur", commitTags);
    let tagsTimer: number | null = null;
    tagsInput.addEventListener("input", () => {
      if (tagsTimer != null) window.clearTimeout(tagsTimer);
      tagsTimer = window.setTimeout(() => {
        tagsTimer = null;
        commitTags();
      }, 500);
    });
    tagsInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        tagsInput.blur();
      } else if (event.key === "Escape") {
        event.stopPropagation();
        this.close();
      }
    });
    tagsRow.appendChild(tagsInput);
    box.appendChild(tagsRow);

    const footer = el("div", "rm-popover-foot");
    const meta = el("span", "rm-popover-meta", this.host.translate("popover.created", {
      date: formatDate(highlight.createdAt, this.host.getLanguage()),
    }));
    footer.appendChild(meta);

    const actions = el("div", "rm-popover-actions");
    const copy = el("button", "rm-text-button", this.host.translate("popover.copyQuote"));
    copy.type = "button";
    copy.addEventListener("click", () => {
      const text = highlight.note ? `> ${highlight.anchor.quote}\n\n${highlight.note}` : `> ${highlight.anchor.quote}`;
      void copyText(text).then((ok) => ok && this.host.notify(this.host.translate("notice.copied")));
    });
    actions.appendChild(copy);

    const remove = el("button", "rm-text-button rm-danger", this.host.translate("popover.delete"));
    remove.type = "button";
    remove.addEventListener("click", () => {
      if (Date.now() < this.deleteArmed) {
        const current = this.current;
        this.close();
        if (current) void this.host.removeHighlight(current.path, current.highlight.id);
        return;
      }
      this.deleteArmed = Date.now() + 3000;
      remove.textContent = this.host.translate("popover.deleteConfirm");
      window.setTimeout(() => {
        if (remove.isConnected) remove.textContent = this.host.translate("popover.delete");
      }, 3000);
    });
    actions.appendChild(remove);
    footer.appendChild(actions);
    box.appendChild(footer);

    document.body.appendChild(box);
    this.element = box;

    if (mobile) {
      box.style.left = "0";
      box.style.right = "0";
      box.style.bottom = "0";
    } else {
      const rect = anchor?.getBoundingClientRect?.() || fallbackRect;
      if (rect) positionFloating(box, rect, { prefer: "below", align: "center" });
      else {
        box.style.left = `${Math.max(8, window.innerWidth / 2 - 170)}px`;
        box.style.top = "120px";
      }
    }

    window.setTimeout(() => {
      if (this.element === box && focusNote) textarea.focus({ preventScroll: true });
    }, 30);
  }

  close(): void {
    if (this.timer != null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.element?.remove();
    this.element = null;
    this.current = null;
    this.deleteArmed = 0;
  }

  private async saveNote(note: string): Promise<void> {
    const current = this.current;
    if (!current) return;
    if ((current.highlight.note || "") === note) return;
    current.highlight.note = note;
    await this.host.updateHighlight(current.path, current.highlight.id, { note });
  }

  private async changeColor(color: HighlightColor, container: HTMLElement): Promise<void> {
    const current = this.current;
    if (!current) return;
    current.highlight.color = color;
    const dot = this.element?.querySelector<HTMLElement>(".rm-color-dot");
    if (dot) {
      dot.className = `rm-color-dot rm-c-${color}`;
      dot.style.setProperty("--rm-c", this.host.getSettings().colors[color]);
    }
    for (const button of Array.from(container.querySelectorAll<HTMLElement>(".rm-swatch"))) {
      button.classList.toggle("is-active", button.dataset.color === color);
    }
    await this.host.updateHighlight(current.path, current.highlight.id, { color });
  }
}