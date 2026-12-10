import { App, Modal, setIcon } from "obsidian";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

export function iconButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
  const button = el("button", "rm-icon-button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.setAttribute("title", label);
  setIcon(button, icon);
  parent.appendChild(button);
  return button;
}

export function flash(element: Element | null): void {
  if (!element) return;
  element.classList.remove("rm-flash");
  // Force a restart so repeated jumps still animate.
  void (element as HTMLElement).offsetWidth;
  element.classList.add("rm-flash");
  window.setTimeout(() => element.classList.remove("rm-flash"), 1500);
}

export function formatDate(timestamp: number, language: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleString(language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = el("textarea", "rm-clipboard-helper");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function positionFloating(
  element: HTMLElement,
  rect: { top: number; bottom: number; left: number; right: number },
  options: { gap?: number; prefer?: "above" | "below"; align?: "center" | "start" } = {}
): void {
  const gap = options.gap ?? 8;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = element.offsetWidth || 320;
  const height = element.offsetHeight || 160;
  const align = options.align ?? "center";

  let left =
    align === "start"
      ? rect.left
      : rect.left + (rect.right - rect.left) / 2 - width / 2;
  left = Math.max(8, Math.min(left, viewportWidth - width - 8));

  const spaceAbove = rect.top;
  const spaceBelow = viewportHeight - rect.bottom;
  let above = options.prefer !== "below";
  if (above && spaceAbove < height + gap + 8 && spaceBelow > spaceAbove) above = false;
  if (!above && spaceBelow < height + gap + 8 && spaceAbove > spaceBelow) above = true;

  const top = above ? rect.top - height - gap : rect.bottom + gap;
  element.style.left = `${Math.round(left)}px`;
  element.style.top = `${Math.round(Math.max(8, Math.min(top, viewportHeight - height - 8)))}px`;
  element.dataset.side = above ? "above" : "below";
}

export class ConfirmModal extends Modal {
  constructor(
    app: App,
    private title: string,
    private message: string,
    private confirmLabel: string,
    private cancelLabel: string,
    private onConfirm: () => void
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.addClass("rm-confirm-modal");
    this.contentEl.createEl("h3", { text: this.title });
    this.contentEl.createEl("p", { text: this.message });
    const row = this.contentEl.createDiv({ cls: "rm-modal-actions" });
    const cancel = row.createEl("button", { text: this.cancelLabel });
    cancel.addEventListener("click", () => this.close());
    const confirm = row.createEl("button", { text: this.confirmLabel, cls: "mod-warning" });
    confirm.addEventListener("click", () => {
      this.close();
      this.onConfirm();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}