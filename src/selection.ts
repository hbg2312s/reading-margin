import { App, MarkdownView, Platform, TFile } from "obsidian";
import { createAnchor } from "./anchor";
import { collectDomText, headingPathAt, rawOffsetOfPoint } from "./dom-text";
import { headingPathFromSource } from "./headings";
import { buildSourceIndex, rawOffsetToText } from "./source-index";
import { HIGHLIGHT_COLORS, type HighlightAnchor, type HighlightColor, type MarginSettings } from "./types";
import { el } from "./ui";

export interface SelectionCapture {
  file: TFile;
  mode: "reading" | "editor";
  anchor: HighlightAnchor;
  /** Text the anchor offsets were computed against (used for overlap merging). */
  docText: string;
  rect: { top: number; bottom: number; left: number; right: number };
}

export interface SelectionHost {
  app: App;
  getSettings(): MarginSettings;
  translate(key: string): string;
  colorLabel(color: HighlightColor): string;
  getActiveColor(): HighlightColor;
  createHighlightFromCapture(capture: SelectionCapture, color: HighlightColor, openNote: boolean): void;
  /** Returns true when the capture was consumed to re-anchor an orphan. */
  reanchorToCapture(capture: SelectionCapture): boolean;
  notify(message: string): void;
}

const isMobile = () => Platform.isMobile || window.innerWidth < 600;

function trimRange(text: string, from: number, to: number): { from: number; to: number } {
  let start = Math.max(0, Math.min(from, text.length));
  let end = Math.max(start, Math.min(to, text.length));
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { from: start, to: end };
}

function rangeRect(range: Range): { top: number; bottom: number; left: number; right: number } {
  const box = range.getBoundingClientRect();
  if (box && (box.width || box.height)) {
    return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
  }
  const rects = range.getClientRects();
  const first = rects[0];
  if (first) return { top: first.top, bottom: first.bottom, left: first.left, right: first.right };
  return { top: 0, bottom: 0, left: 0, right: 0 };
}

export class SelectionToolbar {
  private pill: HTMLElement | null = null;
  private capture: SelectionCapture | null = null;
  private timer: number | null = null;
  private suppressHideUntil = 0;
  private host: SelectionHost;
  private listeners: Array<{ target: EventTarget; type: string; handler: EventListener; capture: boolean }> = [];

  constructor(host: SelectionHost) {
    this.host = host;
    const onChange = () => this.onSelectionChange();
    this.bind(document, "selectionchange", onChange, true);
    this.bind(document, "mouseup", onChange, true);
    this.bind(document, "touchend", onChange, true);
    this.bind(document, "keyup", onChange, true);
    this.bind(document, "pointerdown", (event) => {
      if (this.pill?.contains(event.target as Node)) this.suppressHideUntil = Date.now() + 600;
    }, true);
    this.bind(document, "scroll", (event) => {
      if (this.pill?.contains(event.target as Node)) return;
      if (Date.now() < this.suppressHideUntil) return;
      this.hide();
    }, true);
    this.bind(document, "keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape") this.hide();
    }, true);
    this.bind(window, "resize", () => this.hide(), false);
  }

  private bind(target: EventTarget, type: string, handler: EventListener, capture: boolean): void {
    target.addEventListener(type, handler, capture);
    this.listeners.push({ target, type, handler, capture });
  }

  destroy(): void {
    this.hide();
    for (const listener of this.listeners) {
      listener.target.removeEventListener(listener.type, listener.handler, listener.capture);
    }
    this.listeners = [];
  }

  get current(): SelectionCapture | null {
    return this.capture;
  }

  captureNow(): SelectionCapture | null {
    const capture = this.buildCapture();
    if (capture) {
      this.capture = capture;
      this.show(capture);
    } else {
      this.host.notify(this.host.translate("notice.noSelection"));
    }
    return capture;
  }

  captureSilently(): SelectionCapture | null {
    const capture = this.buildCapture();
    if (capture) this.capture = capture;
    return capture;
  }

  hide(): void {
    this.pill?.remove();
    this.pill = null;
    this.capture = null;
  }

  private onSelectionChange(): void {
    if (this.timer != null) window.clearTimeout(this.timer);
    const delay = isMobile() ? 320 : 70;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      if (Date.now() < this.suppressHideUntil) return;
      const selection = window.getSelection();
      const collapsed = !selection || selection.isCollapsed || !selection.rangeCount;
      if (collapsed) {
        this.hide();
        return;
      }
      const settings = this.host.getSettings();
      const capture = this.buildCapture();
      if (!capture) {
        this.hide();
        return;
      }
      if (this.host.reanchorToCapture(capture)) {
        this.hide();
        return;
      }
      if (settings.continuousHighlight) {
        // Continuous mode: highlight the fresh selection with the last colour,
        // then clear it so the same selection cannot trigger a second pass.
        this.hidePillOnly();
        this.suppressHideUntil = Date.now() + 900;
        this.host.createHighlightFromCapture(capture, this.host.getActiveColor(), false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Some WebViews reject clearing the selection; ignore.
        }
        this.capture = null;
        return;
      }
      if (!settings.showSelectionToolbar) return;
      this.capture = capture;
      this.show(capture);
    }, delay);
  }

  private activeMarkdownView(): MarkdownView | null {
    const view = this.host.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) return null;
    return view;
  }

  private buildCapture(): SelectionCapture | null {
    const view = this.activeMarkdownView();
    if (!view || !view.file) return null;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!view.containerEl.contains(range.commonAncestorContainer)) return null;
    if ((range.commonAncestorContainer as HTMLElement).closest?.(".rm-ui, .rm-popover, .rm-sidebar, .rm-pill")) return null;

    const mode = view.getMode();
    if (mode === "preview") {
      const preview = view.containerEl.querySelector<HTMLElement>(".markdown-preview-view");
      if (!preview || !preview.contains(range.commonAncestorContainer)) return null;
      const index = collectDomText(preview);
      const rawFrom = rawOffsetOfPoint(preview, index, range.startContainer, range.startOffset);
      const rawTo = rawOffsetOfPoint(preview, index, range.endContainer, range.endOffset);
      const trimmed = trimRange(index.docText, rawFrom, rawTo);
      if (trimmed.to <= trimmed.from) return null;
      const anchor = createAnchor({
        rawDoc: index.docText,
        from: trimmed.from,
        to: trimmed.to,
        heading: headingPathAt(index.headings, trimmed.from),
      });
      if (!anchor.quote) return null;
      return { file: view.file, mode: "reading", anchor, docText: index.docText, rect: rangeRect(range) };
    }

    const editor = view.editor;
    const selected = editor.getSelection();
    if (!selected || !selected.trim()) return null;
    const rawDoc = editor.getValue();
    const rawFrom = editor.posToOffset(editor.getCursor("from"));
    const rawTo = editor.posToOffset(editor.getCursor("to"));
    if (rawTo <= rawFrom) return null;
    const source = buildSourceIndex(rawDoc);
    const textFrom = rawOffsetToText(source, rawFrom);
    const textTo = rawOffsetToText(source, rawTo);
    const trimmed = trimRange(source.text, textFrom, textTo);
    if (trimmed.to <= trimmed.from) return null;
    const anchor = createAnchor({
      rawDoc: source.text,
      from: trimmed.from,
      to: trimmed.to,
      heading: headingPathFromSource(rawDoc, rawFrom),
    });
    if (!anchor.quote) return null;
    const rect = rangeRect(range);
    const fallback = rect.bottom !== rect.top || rect.right !== rect.left ? rect : (() => {
      const box = view.containerEl.getBoundingClientRect();
      return { top: box.top + box.height / 2, bottom: box.top + box.height / 2, left: box.left + box.width / 2, right: box.left + box.width / 2 };
    })();
    return { file: view.file, mode: "editor", anchor, docText: source.text, rect: fallback };
  }

  private show(capture: SelectionCapture): void {
    const settings = this.host.getSettings();
    if (!settings.showSelectionToolbar) return;
    this.hidePillOnly();
    const mobile = isMobile();
    const vertical = !mobile && settings.toolbarLayout === "vertical";
    const pill = el("div", `rm-pill rm-ui${mobile ? " rm-pill-mobile" : ""}${vertical ? " rm-pill-vertical" : ""}`);
    pill.setAttribute("role", "toolbar");
    pill.setAttribute("aria-label", this.host.translate("pill.highlight"));

    const colors = el("div", "rm-pill-colors");
    for (const color of HIGHLIGHT_COLORS) {
      const button = el("button", "rm-swatch");
      button.type = "button";
      button.dataset.color = color;
      button.style.setProperty("--rm-c", settings.colors[color]);
      button.setAttribute("aria-label", this.host.colorLabel(color));
      button.setAttribute("title", this.host.colorLabel(color));
      button.appendChild(el("span", "rm-swatch-dot"));
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.apply(color, false);
      });
      colors.appendChild(button);
    }
    pill.appendChild(colors);

    pill.appendChild(el("span", "rm-pill-sep"));
    const note = el("button", "rm-pill-action");
    note.type = "button";
    note.textContent = this.host.translate("pill.note");
    note.setAttribute("title", this.host.translate("pill.note"));
    note.addEventListener("click", (event) => {
      event.stopPropagation();
      this.apply(settings.defaultColor, true);
    });
    pill.appendChild(note);

    if (mobile) {
      const close = el("button", "rm-pill-action rm-pill-close");
      close.type = "button";
      close.textContent = "×";
      close.setAttribute("aria-label", this.host.translate("pill.cancel"));
      close.addEventListener("click", (event) => {
        event.stopPropagation();
        this.hide();
      });
      pill.appendChild(close);
    }

    document.body.appendChild(pill);
    this.pill = pill;

    if (mobile) {
      pill.style.left = "50%";
      pill.style.bottom = "calc(76px + env(safe-area-inset-bottom, 0px))";
      pill.style.transform = "translateX(-50%)";
    } else {
      const width = pill.offsetWidth || 260;
      const height = pill.offsetHeight || 44;
      let left = capture.rect.left + (capture.rect.right - capture.rect.left) / 2 - width / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      let top = capture.rect.top - height - 10;
      if (top < 8) top = capture.rect.bottom + 10;
      pill.style.left = `${Math.round(left)}px`;
      pill.style.top = `${Math.round(Math.min(top, window.innerHeight - height - 8))}px`;
    }
  }

  private hidePillOnly(): void {
    this.pill?.remove();
    this.pill = null;
  }

  private apply(color: HighlightColor, openNote: boolean): void {
    const capture = this.capture;
    if (!capture) {
      this.host.notify(this.host.translate("notice.noSelection"));
      return;
    }
    this.hide();
    this.host.createHighlightFromCapture(capture, color, openNote);
  }
}