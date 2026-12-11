/* Generated from TypeScript source. Edit src/, not main.js. */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ReadingMarginPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian7 = require("obsidian");

// src/anchor.ts
var SPACE = /\s/;
function normalizeText(input) {
  return String(input || "").replace(/\s+/g, " ").trim();
}
function buildNormIndex(raw) {
  const text = String(raw || "");
  const chars = [];
  const normToRaw = [];
  const rawToNorm = new Array(text.length + 1).fill(0);
  let i = 0;
  let normPos = 0;
  while (i < text.length) {
    const char = text[i];
    if (SPACE.test(char)) {
      const start = i;
      while (i < text.length && SPACE.test(text[i])) {
        rawToNorm[i] = normPos;
        i++;
      }
      chars.push(" ");
      normToRaw.push(start);
      normPos++;
      continue;
    }
    rawToNorm[i] = normPos;
    chars.push(char);
    normToRaw.push(i);
    i++;
    normPos++;
  }
  rawToNorm[text.length] = normPos;
  normToRaw.push(text.length);
  return { raw: text, norm: chars.join(""), normToRaw, rawToNorm };
}
function occurrences(haystack2, needle, cap = 400) {
  const found = [];
  if (!needle) return found;
  let index = haystack2.indexOf(needle);
  while (index >= 0 && found.length < cap) {
    found.push(index);
    index = haystack2.indexOf(needle, index + 1);
  }
  return found;
}
var compactCache = /* @__PURE__ */ new WeakMap();
function compactIndexOf(index) {
  const cached = compactCache.get(index);
  if (cached) return cached;
  const compactChars = [];
  const compactToNorm = [];
  for (let i = 0; i < index.norm.length; i++) {
    if (!SPACE.test(index.norm[i])) {
      compactChars.push(index.norm[i]);
      compactToNorm.push(i);
    }
  }
  const built = { compact: compactChars.join(""), compactToNorm };
  compactCache.set(index, built);
  return built;
}
function commonPrefixLength(a, b) {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  return i;
}
function commonSuffixLength(a, b) {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a.charCodeAt(a.length - 1 - i) === b.charCodeAt(b.length - 1 - i)) i++;
  return i;
}
function scoreAt(index, from, to, anchor) {
  const prefix = (anchor.prefix || "").toLowerCase();
  const suffix = (anchor.suffix || "").toLowerCase();
  const beforeText = index.norm.slice(Math.max(0, from - prefix.length), from).toLowerCase();
  const afterText = index.norm.slice(to, to + suffix.length).toLowerCase();
  const distance = Math.abs(from - (anchor.offset || 0));
  return {
    before: prefix ? commonSuffixLength(beforeText, prefix) : 0,
    after: suffix ? commonPrefixLength(afterText, suffix) : 0,
    proximity: Math.max(0, 30 - distance / 40)
  };
}
function pickBest(index, candidates, quoteLength, anchor) {
  if (!candidates.length) return null;
  let best = null;
  for (const from of candidates) {
    const to = from + quoteLength;
    const context = scoreAt(index, from, to, anchor);
    const score = context.before * 3 + context.after * 3 + context.proximity;
    if (!best || score > best.score || score === best.score && Math.abs(from - anchor.offset) < Math.abs(best.from - anchor.offset)) {
      best = { from, score, before: context.before, after: context.after };
    }
  }
  if (!best) return null;
  const unique = candidates.length === 1;
  const contextLength = best.before + best.after;
  if (!unique && contextLength < 6) {
    const sorted = candidates.map((from) => ({ from, distance: Math.abs(from - anchor.offset) })).sort((a, b) => a.distance - b.distance);
    if (sorted.length > 1 && sorted[0].distance + 20 < sorted[1].distance) {
      return { from: sorted[0].from, to: sorted[0].from + quoteLength, score: best.score, method: "exact" };
    }
    return null;
  }
  return { from: best.from, to: best.from + quoteLength, score: best.score, method: "exact" };
}
function compactSearch(index, quote, anchor) {
  const { compact, compactToNorm } = compactIndexOf(index);
  const quoteCompact = quote.replace(/\s+/g, "");
  if (!quoteCompact) return null;
  const starts = occurrences(compact, quoteCompact);
  const unique = starts.length === 1;
  const ranges = [];
  for (const start of starts) {
    const normFrom = compactToNorm[start];
    const normTo = compactToNorm[start + quoteCompact.length - 1] + 1;
    const context = scoreAt(index, normFrom, normTo, anchor);
    const contextLength = context.before + context.after;
    if (unique || contextLength >= 4) {
      ranges.push({ from: normFrom, to: normTo, score: contextLength * 3 + context.proximity, method: "compact" });
    }
  }
  ranges.sort((a, b) => b.score - a.score);
  return ranges[0] || null;
}
function diceCoefficient(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = /* @__PURE__ */ new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const gram = a.slice(i, i + 2);
    bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const gram = b.slice(i, i + 2);
    const count = bigrams.get(gram) || 0;
    if (count > 0) {
      overlap++;
      bigrams.set(gram, count - 1);
    }
  }
  return 2 * overlap / (a.length + b.length - 2);
}
function fuzzySearch(index, quote, anchor, budget) {
  if (quote.length < 12) return null;
  const edges = [Math.min(10, Math.max(5, Math.floor(quote.length / 5))), 5, 3];
  let best = null;
  for (const edge of edges) {
    if (budget && budget.remaining <= 0) return best;
    if (edge >= quote.length - 2) continue;
    const head = quote.slice(0, edge);
    const tail = quote.slice(quote.length - edge);
    const headStarts = occurrences(index.norm, head);
    for (const from of headStarts) {
      if (budget) {
        if (budget.remaining <= 0) return best;
        budget.remaining--;
      }
      const tailIndex = index.norm.indexOf(tail, from + edge);
      if (tailIndex < 0) continue;
      const to = tailIndex + tail.length;
      const candidate = index.norm.slice(from, to);
      if (Math.abs(candidate.length - quote.length) > quote.length * 0.6) continue;
      const similarity = diceCoefficient(candidate.toLowerCase(), quote.toLowerCase());
      if (similarity < 0.62) continue;
      const context = scoreAt(index, from, to, anchor);
      const score = similarity * 100 + context.before + context.after;
      if (!best || score > best.score) {
        best = { from, to, score, method: "fuzzy" };
      }
    }
    if (best && best.score >= 100) break;
  }
  return best;
}
function findRange(index, anchor, budget) {
  const quote = normalizeText(anchor?.quote || "");
  if (!quote) return null;
  const candidates = occurrences(index.norm, quote);
  const exact = pickBest(index, candidates, quote.length, anchor);
  if (exact) return exact;
  const compact = compactSearch(index, quote, anchor);
  if (compact) return compact;
  return fuzzySearch(index, quote, anchor, budget);
}
function createAnchor(input) {
  const { rawDoc, heading } = input;
  const from = Math.max(0, Math.min(input.from, rawDoc.length));
  const to = Math.max(from, Math.min(input.to, rawDoc.length));
  const quote = normalizeText(rawDoc.slice(from, to));
  const before = normalizeText(rawDoc.slice(Math.max(0, from - 90), from));
  const after = normalizeText(rawDoc.slice(to, to + 90));
  return {
    quote,
    prefix: before.slice(-40),
    suffix: after.slice(0, 40),
    heading: Array.isArray(heading) ? heading.slice(-4) : [],
    offset: normalizeText(rawDoc.slice(0, from)).length,
    fromRaw: from,
    toRaw: to
  };
}

// src/export.ts
var import_obsidian = require("obsidian");

// src/paths.ts
function normalizeFolder(folder, fallback = "reading-margin") {
  const value = String(folder || "").trim().replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  return value || fallback;
}
function normalizeNotePath(path) {
  return String(path || "").replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+/, "");
}
function sidecarFolder(folder) {
  return `${normalizeFolder(folder)}/files`;
}
function sidecarPath(folder, notePath) {
  return `${sidecarFolder(folder)}/${normalizeNotePath(notePath)}.json`;
}
function baseName(path) {
  const normalized = normalizeNotePath(path);
  const name = normalized.slice(normalized.lastIndexOf("/") + 1);
  return name.replace(/\.md$/i, "");
}
function trashFolder(folder) {
  return `${normalizeFolder(folder)}/trash`;
}
function trashPath(folder, notePath, timestamp2 = Date.now()) {
  const normalized = normalizeNotePath(notePath).replace(/\//g, "__");
  return `${trashFolder(folder)}/${timestamp2}-${normalized}.json`;
}
function progressPath(folder) {
  return `${normalizeFolder(folder)}/progress.json`;
}
function progressFolder(folder) {
  return `${normalizeFolder(folder)}/progress`;
}
function progressPathFor(folder, notePath) {
  return `${progressFolder(folder)}/${normalizeNotePath(notePath)}.json`;
}

// src/export-markdown.ts
function pad(value) {
  return String(value).padStart(2, "0");
}
function timestamp(timestampValue = Date.now()) {
  const date = new Date(timestampValue);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function quoteLines(text) {
  return text.split("\n").map((line) => `> ${line}`).join("\n");
}
function buildExportFrontmatter(highlights, sourcePath) {
  const now = timestamp();
  return [
    "---",
    `source: "[[${sourcePath}]]"`,
    `highlights: ${highlights.length}`,
    `exported: ${now}`,
    "---"
  ].join("\n");
}
function buildExportBody(highlights, name, sourcePath, settings, labels) {
  const sorted = highlights.slice().sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
  const lines = [];
  lines.push(`# ${labels.title(name)}`);
  lines.push("");
  lines.push(`> ${labels.source}\uFF1A[[${sourcePath}]] \xB7 ${labels.count(sorted.length)}`);
  lines.push("");
  let currentGroup = "";
  for (const highlight of sorted) {
    const heading = (highlight.anchor.heading || []).join(" / ") || labels.body;
    if (heading !== currentGroup) {
      currentGroup = heading;
      lines.push(`## ${heading}`);
      lines.push("");
    }
    lines.push(`> [!quote] ${labels.color(highlight.color)}`);
    lines.push(quoteLines(highlight.anchor.quote));
    lines.push("");
    if ((highlight.tags || []).length) {
      lines.push(highlight.tags.map((tag) => `#${tag}`).join(" "));
      lines.push("");
    }
    if (settings.includeNoteInExport && highlight.note.trim()) {
      lines.push(highlight.note.trim());
      lines.push("");
    }
    if (highlight.id) {
      const label = labels.openInApp || "\u2197";
      lines.push(`[${label}](obsidian://reading-margin?path=${encodeURIComponent(sourcePath)}&id=${encodeURIComponent(highlight.id)})`);
      lines.push("");
    }
    lines.push(`<small>${timestamp(highlight.createdAt)}</small>`);
    lines.push("");
  }
  return lines.join("\n");
}
function buildExportMarkdown(highlights, name, sourcePath, settings, labels) {
  const frontmatter = buildExportFrontmatter(highlights, sourcePath);
  const body = buildExportBody(highlights, name, sourcePath, settings, labels);
  return `${frontmatter}

${body}`;
}
function highlightsClipboard(highlights, sourcePath, includeNote) {
  const sorted = highlights.slice().sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
  const blocks = sorted.map((highlight) => {
    const quote = highlight.anchor.quote.split("\n").map((line) => `> ${line}`).join("\n");
    const note = includeNote && highlight.note.trim() ? `

${highlight.note.trim()}` : "";
    return `${quote}${note}`;
  });
  return `>[!info] ${baseName(sourcePath)}

${blocks.join("\n\n")}`;
}

// src/export.ts
async function writeExportFile(app, folder, name, content) {
  const directory = (0, import_obsidian.normalizePath)(folder || "\u9605\u8BFB\u8FB9\u6CE8");
  const adapter = app.vault.adapter;
  if (!await adapter.exists(directory)) {
    try {
      await adapter.mkdir(directory);
    } catch {
    }
  }
  const safe = name.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim() || "\u6807\u6CE8";
  let target = (0, import_obsidian.normalizePath)(`${directory}/${safe}.md`);
  let counter = 2;
  while (await app.vault.adapter.exists(target)) {
    target = (0, import_obsidian.normalizePath)(`${directory}/${safe} ${counter}.md`);
    counter++;
  }
  return app.vault.create(target, content);
}

// src/ui.ts
var import_obsidian2 = require("obsidian");
function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}
function flash(element) {
  if (!element) return;
  element.classList.remove("rm-flash");
  void element.offsetWidth;
  element.classList.add("rm-flash");
  window.setTimeout(() => element.classList.remove("rm-flash"), 1500);
}
function formatDate(timestamp2, language) {
  const date = new Date(timestamp2);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleString(language === "zh" ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}
async function copyText(text) {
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
function positionFloating(element, rect, options = {}) {
  const gap = options.gap ?? 8;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = element.offsetWidth || 320;
  const height = element.offsetHeight || 160;
  const align = options.align ?? "center";
  let left = align === "start" ? rect.left : rect.left + (rect.right - rect.left) / 2 - width / 2;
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
var ConfirmModal = class extends import_obsidian2.Modal {
  constructor(app, title, message, confirmLabel, cancelLabel, onConfirm) {
    super(app);
    this.title = title;
    this.message = message;
    this.confirmLabel = confirmLabel;
    this.cancelLabel = cancelLabel;
    this.onConfirm = onConfirm;
  }
  onOpen() {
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
  onClose() {
    this.contentEl.empty();
  }
};

// src/live-render.ts
var import_view = require("@codemirror/view");
var import_state = require("@codemirror/state");
var import_obsidian3 = require("obsidian");

// src/paint.ts
function paintRuns(inputs) {
  const valid = inputs.filter((item) => Number.isFinite(item.from) && Number.isFinite(item.to) && item.to > item.from).sort((a, b) => a.from - b.from || a.to - b.to);
  if (!valid.length) return [];
  const points = /* @__PURE__ */ new Set();
  for (const item of valid) {
    points.add(item.from);
    points.add(item.to);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const runs = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    let top = null;
    for (const item of valid) {
      if (item.from > start) break;
      if (item.to <= start) continue;
      if (!top || item.updatedAt >= top.updatedAt || item.updatedAt === top.updatedAt && item.to > top.to) {
        top = item;
      }
    }
    if (!top) continue;
    const previous = runs[runs.length - 1];
    if (previous && previous.id === top.id && previous.to === start) {
      previous.to = end;
    } else {
      runs.push({ from: start, to: end, id: top.id, color: top.color });
    }
  }
  return runs;
}
function normRangeToRaw(index, range) {
  const from = index.normToRaw[Math.max(0, Math.min(range.from, index.normToRaw.length - 1))];
  const to = index.normToRaw[Math.max(0, Math.min(range.to, index.normToRaw.length - 1))];
  return { from, to: Math.max(from, to) };
}
function runsWithin(runs, from, to) {
  if (to <= from) return [];
  const result = [];
  for (const run of runs) {
    if (run.to <= from) continue;
    if (run.from >= to) break;
    result.push({
      from: Math.max(run.from, from),
      to: Math.min(run.to, to),
      id: run.id,
      color: run.color
    });
  }
  return result;
}

// src/source-index.ts
var ALNUM = /[A-Za-z0-9\u00C0-\u024F\u4E00-\u9FFF]/;
function appendChar(text, map, char, rawIndex) {
  text.push(char);
  map.push(rawIndex);
}
function buildSourceIndex(doc) {
  const raw = String(doc || "");
  const text = [];
  const map = [];
  const lines = raw.split("\n");
  let rawOffset = 0;
  const firstLine = (lines[0] || "").trim();
  let frontmatterEnd = 0;
  if (firstLine === "---") {
    frontmatterEnd = 1;
    for (let i = 1; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      frontmatterEnd = i + 1;
      if (trimmed === "---" || trimmed === "...") break;
    }
  }
  for (let i = 0; i < frontmatterEnd; i++) rawOffset += lines[i].length + 1;
  let inFence = false;
  for (let i = frontmatterEnd; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      inFence = !inFence;
      rawOffset += line.length + 1;
      continue;
    }
    if (inFence) {
      for (let c = 0; c < line.length; c++) appendChar(text, map, line[c], rawOffset + c);
      if (line.length) appendChar(text, map, "\n", rawOffset + line.length);
      rawOffset += line.length + 1;
      continue;
    }
    const trimmedLine = line.trim();
    const isRule = /^([-*_=]\s*){3,}$/.test(trimmedLine) || /^\|?[\s:|-]+\|?$/.test(trimmedLine) && trimmedLine.includes("-");
    if (!trimmedLine || isRule) {
      rawOffset += line.length + 1;
      continue;
    }
    let cursor = 0;
    while (cursor < line.length && line[cursor] === " ") cursor++;
    let changed = true;
    while (changed) {
      changed = false;
      const rest = line.slice(cursor);
      const heading = rest.match(/^#{1,6}\s+/);
      if (heading) {
        cursor += heading[0].length;
        changed = true;
        continue;
      }
      const quote = rest.match(/^>\s?/);
      if (quote) {
        cursor += quote[0].length;
        changed = true;
        continue;
      }
      const task = rest.match(/^\[[ xX]\]\s+/);
      if (task) {
        cursor += task[0].length;
        changed = true;
        continue;
      }
      const list = rest.match(/^(?:[-*+]|\d{1,3}[.)])\s+/);
      if (list) {
        cursor += list[0].length;
        changed = true;
      }
    }
    const lineStart = rawOffset + cursor;
    const lineEnd = rawOffset + line.length;
    let i2 = cursor;
    while (i2 < line.length) {
      const char = line[i2];
      const rawIndex = rawOffset + i2;
      if (char === "\\" && i2 + 1 < line.length) {
        appendChar(text, map, line[i2 + 1], rawOffset + i2 + 1);
        i2 += 2;
        continue;
      }
      if (char === "%" && line[i2 + 1] === "%") {
        const close = line.indexOf("%%", i2 + 2);
        i2 = close >= 0 ? close + 2 : line.length;
        continue;
      }
      if (char === "`") {
        i2++;
        while (i2 < line.length && line[i2] === "`") i2++;
        continue;
      }
      if (char === "$") {
        const close = line.indexOf("$", i2 + 1);
        if (close > i2 + 1) {
          i2 = close + 1;
          continue;
        }
      }
      if (char === "<") {
        const close = line.indexOf(">", i2 + 1);
        if (close > i2 + 1) {
          i2 = close + 1;
          continue;
        }
      }
      if (char === "!" && line[i2 + 1] === "[") {
        const open = i2 + 1;
        const close = line.indexOf("]]", open + 2);
        const altClose = line.indexOf("](", open + 2);
        if (altClose > 0) {
          const alt = line.slice(open + 2, altClose);
          const urlEnd = line.indexOf(")", altClose + 2);
          for (let k = 0; k < alt.length; k++) appendChar(text, map, alt[k], rawOffset + open + 2 + k);
          i2 = urlEnd > 0 ? urlEnd + 1 : line.length;
          continue;
        }
        if (close > 0) {
          i2 = close + 2;
          continue;
        }
      }
      if (char === "[" && line[i2 + 1] === "[") {
        const close = line.indexOf("]]", i2 + 2);
        if (close > 0) {
          const inner = line.slice(i2 + 2, close);
          const pipe = inner.indexOf("|");
          const label = pipe >= 0 ? inner.slice(pipe + 1) : inner;
          const labelStart = pipe >= 0 ? i2 + 2 + pipe + 1 : i2 + 2;
          for (let k = 0; k < label.length; k++) appendChar(text, map, label[k], rawOffset + labelStart + k);
          i2 = close + 2;
          continue;
        }
      }
      if (char === "[") {
        const close = line.indexOf("]", i2 + 1);
        if (close > 0 && line[close + 1] === "(") {
          const urlEnd = line.indexOf(")", close + 2);
          for (let k = i2 + 1; k < close; k++) appendChar(text, map, line[k], rawOffset + k);
          i2 = urlEnd > 0 ? urlEnd + 1 : close + 1;
          continue;
        }
      }
      if (char === "|") {
        i2++;
        continue;
      }
      if (char === "*" || char === "~" || char === "=" || char === "_") {
        let run = 0;
        while (i2 + run < line.length && line[i2 + run] === char) run++;
        const prev = i2 > 0 ? line[i2 - 1] : "";
        const next = i2 + run < line.length ? line[i2 + run] : "";
        let skip = false;
        if (char === "*") skip = true;
        else if (char === "~") skip = run >= 2;
        else if (char === "=") skip = run >= 2;
        else if (char === "_") skip = run >= 2 || !ALNUM.test(prev) || !ALNUM.test(next);
        if (skip) {
          i2 += run;
          continue;
        }
      }
      if (char === "^" && (i2 === 0 || /\s/.test(line[i2 - 1]))) {
        const rest = line.slice(i2 + 1);
        if (/^[A-Za-z0-9-]+$/.test(rest)) {
          i2 = line.length;
          continue;
        }
      }
      appendChar(text, map, char, rawIndex);
      i2++;
    }
    if (line.length) appendChar(text, map, "\n", lineEnd);
    rawOffset += line.length + 1;
  }
  const rawToText = new Array(raw.length + 1).fill(0);
  let pointer = 0;
  for (let i = 0; i <= raw.length; i++) {
    while (pointer < map.length && map[pointer] < i) pointer++;
    rawToText[i] = pointer;
  }
  rawToText[raw.length] = text.length;
  return { text: text.join(""), map, rawToText };
}
function rawOffsetToText(index, rawOffset) {
  const offset = Math.max(0, Math.min(rawOffset, index.rawToText.length - 1));
  return index.rawToText[offset];
}
function textOffsetToRaw(index, textOffset) {
  if (textOffset <= 0) return 0;
  if (textOffset >= index.text.length) return index.map.length ? index.map[index.map.length - 1] + 1 : 0;
  return index.map[Math.min(textOffset, index.map.length - 1)];
}

// src/live-render.ts
var liveRefreshEffect = import_state.StateEffect.define();
function buildDecorations(view, host, cache) {
  const builder = new import_state.RangeSetBuilder();
  let info = null;
  try {
    info = view.state.field(import_obsidian3.editorInfoField, false) || null;
  } catch {
    info = null;
  }
  const path = info?.file?.path;
  if (!path) return { decorations: builder.finish(), cache: null };
  const highlights = host.highlightsFor(path);
  if (!highlights) {
    host.requestHighlights(path);
    return { decorations: builder.finish(), cache: null };
  }
  const doc = view.state.doc.toString();
  const signature = highlights.map((highlight) => `${highlight.id}:${highlight.updatedAt}`).join("|");
  if (cache && cache.doc === doc && cache.path === path && cache.highlights === signature) {
    return { decorations: cache.decorations, cache };
  }
  if (!highlights.length) {
    const empty = builder.finish();
    return { decorations: empty, cache: { doc, path, highlights: signature, decorations: empty } };
  }
  const source = buildSourceIndex(doc);
  const norm = buildNormIndex(source.text);
  const budget = { remaining: 2e4 };
  const painted = paintRuns(
    highlights.map((highlight) => {
      const range = findRange(norm, highlight.anchor, budget);
      if (!range) return null;
      const raw = normRangeToRaw(norm, range);
      return { id: highlight.id, color: highlight.color, from: raw.from, to: raw.to, updatedAt: highlight.updatedAt };
    }).filter((item) => Boolean(item)).map((item) => ({
      ...item,
      from: textOffsetToRaw(source, item.from),
      to: textOffsetToRaw(source, item.to)
    })).filter((item) => item.to > item.from && item.to <= doc.length).sort((a, b) => a.from - b.from || a.to - b.to)
  );
  const noteById = new Map(highlights.map((highlight) => [highlight.id, highlight.note]));
  for (const run of painted) {
    builder.add(
      run.from,
      run.to,
      import_view.Decoration.mark({
        class: `rm-hl rm-c-${run.color}`,
        attributes: {
          "data-rm-id": run.id,
          ...noteById.get(run.id)?.trim() ? { "data-rm-has-note": "1" } : {}
        }
      })
    );
  }
  const decorations = builder.finish();
  return { decorations, cache: { doc, path, highlights: signature, decorations } };
}
function createLivePreviewExtension(host) {
  const extension = import_view.ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.cache = null;
        this.timer = null;
        const result = buildDecorations(view, host, null);
        this.decorations = result.decorations;
        this.cache = result.cache;
      }
      update(update) {
        const refresh = update.transactions.some(
          (transaction) => transaction.effects.some((effect) => effect.is(liveRefreshEffect))
        );
        if (refresh) {
          const result = buildDecorations(update.view, host, null);
          this.decorations = result.decorations;
          this.cache = result.cache;
          return;
        }
        if (update.docChanged) {
          if (this.timer != null) window.clearTimeout(this.timer);
          const view = update.view;
          this.timer = window.setTimeout(() => {
            this.timer = null;
            if (view.contentDOM?.isConnected) view.dispatch({ effects: liveRefreshEffect.of() });
          }, 180);
        }
      }
      destroy() {
        if (this.timer != null) window.clearTimeout(this.timer);
      }
    },
    { decorations: (value) => value.decorations }
  );
  const interactions = import_view.EditorView.domEventHandlers({
    click(event, view) {
      const target = event.target;
      const mark = target?.closest(".rm-hl[data-rm-id]");
      if (!mark) return false;
      const id = mark.dataset.rmId;
      if (!id) return false;
      const selection = view.state.selection.main;
      if (!selection.empty) return false;
      event.preventDefault();
      host.openHighlightPopover(id, mark);
      return true;
    }
  });
  return [extension, interactions];
}
function revealRangeInEditor(view, from, to) {
  const cm = view.editor.cm;
  if (!cm) return false;
  try {
    cm.dispatch({
      selection: { anchor: from, head: to },
      effects: import_view.EditorView.scrollIntoView(from, { y: "center" })
    });
    return true;
  } catch {
    return false;
  }
}

// src/tags.ts
function normalizeTags(input) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const raw of Array.isArray(input) ? input : []) {
    const tag = String(raw || "").trim().replace(/^#+/, "").trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag.slice(0, 30));
    if (out.length >= 20) break;
  }
  return out;
}
function parseTags(text) {
  return normalizeTags(String(text || "").split(/[,，\n]+/));
}
function tagsToInput(tags) {
  return normalizeTags(tags).join(", ");
}

// src/overlap.ts
function sortByOffset(highlights) {
  return highlights.slice().sort((a, b) => {
    const left = a.anchor?.offset ?? 0;
    const right = b.anchor?.offset ?? 0;
    if (left !== right) return left - right;
    return a.createdAt - b.createdAt;
  });
}
function mergeNewHighlight(existing, incoming, docText, makeId) {
  const text = docText || "";
  const norm = buildNormIndex(text);
  const resolved = findRange(norm, incoming.anchor);
  const fallbackFrom = Math.max(0, Math.min(incoming.anchor?.offset ?? 0, norm.norm.length));
  const fallbackTo = Math.max(
    fallbackFrom,
    Math.min(fallbackFrom + normalizeText(incoming.anchor?.quote || "").length, norm.norm.length)
  );
  const nf = Math.min(resolved?.from ?? fallbackFrom, resolved?.to ?? fallbackTo);
  const nt = Math.max(resolved?.from ?? fallbackFrom, resolved?.to ?? fallbackTo);
  if (nt <= nf) {
    return { highlights: sortByOffset([...existing, incoming]), removedIds: [] };
  }
  const result = [];
  const removedIds = [];
  let incomingNote = incoming.note || "";
  const incomingTags = normalizeTags(incoming.tags);
  let incomingPinned = Boolean(incoming.pinned);
  for (const highlight of existing) {
    const range = findRange(norm, highlight.anchor);
    if (!range) {
      result.push(highlight);
      continue;
    }
    const rf = Math.min(range.from, range.to);
    const rt = Math.max(range.from, range.to);
    if (rt <= nf || rf >= nt) {
      result.push(highlight);
      continue;
    }
    removedIds.push(highlight.id);
    if (rf >= nf && rt <= nt) {
      if (highlight.note && highlight.note.trim()) {
        incomingNote = incomingNote ? `${incomingNote}

${highlight.note}` : highlight.note;
      }
      for (const tag of normalizeTags(highlight.tags)) {
        if (!incomingTags.some((existing2) => existing2.toLowerCase() === tag.toLowerCase())) {
          incomingTags.push(tag);
        }
      }
      if (highlight.pinned) incomingPinned = true;
      continue;
    }
    const pieces = [];
    if (rf < nf) pieces.push({ from: rf, to: nf });
    if (rt > nt) pieces.push({ from: nt, to: rt });
    let notePlaced = false;
    for (const piece of pieces) {
      if (piece.to <= piece.from) continue;
      const raw = normRangeToRaw(norm, { from: piece.from, to: piece.to, score: 0, method: "exact" });
      if (raw.to <= raw.from) continue;
      const anchor = createAnchor({
        rawDoc: text,
        from: raw.from,
        to: raw.to,
        heading: highlight.anchor.heading || []
      });
      if (!anchor.quote) continue;
      const note = !notePlaced && highlight.note ? highlight.note : "";
      if (note) notePlaced = true;
      result.push({
        ...highlight,
        id: makeId(),
        note,
        tags: normalizeTags(highlight.tags),
        pinned: Boolean(highlight.pinned),
        updatedAt: Date.now(),
        anchor
      });
    }
  }
  result.push({ ...incoming, note: incomingNote, tags: incomingTags, pinned: incomingPinned });
  return { highlights: sortByOffset(result), removedIds };
}

// src/types.ts
var HIGHLIGHT_COLORS = ["red", "yellow", "green", "blue", "purple"];
var DEFAULT_SETTINGS = {
  language: "auto",
  defaultColor: "red",
  colors: {
    red: "#f2555a",
    yellow: "#e9b949",
    green: "#35b56f",
    blue: "#4c8dff",
    purple: "#a76bdd"
  },
  fillOpacity: 0.3,
  style: "background",
  showSelectionToolbar: true,
  toolbarLayout: "horizontal",
  autoOpenSidebar: false,
  rememberPosition: true,
  continuousHighlight: false,
  sidebarDensity: "comfortable",
  sidebarFontSize: "normal",
  keepDeletedNotes: true,
  storageFolder: "reading-margin",
  exportFolder: "\u9605\u8BFB\u8FB9\u6CE8",
  includeNoteInExport: true,
  openExportAfterCreate: true
};

// src/popover.ts
var HighlightPopover = class {
  constructor(host) {
    this.host = host;
    this.element = null;
    this.current = null;
    this.timer = null;
    this.deleteArmed = 0;
    this.listeners = [];
    this.bind(document, "pointerdown", (event) => {
      if (!this.element) return;
      const target = event.target;
      if (this.element.contains(target)) return;
      if (this.current?.anchor?.contains(target)) return;
      this.close();
    }, true);
    this.bind(document, "keydown", (event) => {
      if (event.key === "Escape" && this.element) this.close();
    }, true);
    this.bind(document, "scroll", (event) => {
      if (!this.element) return;
      if (this.element.contains(event.target)) return;
      this.close();
    }, true);
  }
  bind(target, type, handler, capture) {
    target.addEventListener(type, handler, capture);
    this.listeners.push({ target, type, handler, capture });
  }
  destroy() {
    this.close();
    for (const listener of this.listeners) {
      listener.target.removeEventListener(listener.type, listener.handler, listener.capture);
    }
    this.listeners = [];
  }
  get isOpen() {
    return Boolean(this.element);
  }
  open(path, highlight, anchor, fallbackRect, focusNote = false) {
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
    const close = el("button", "rm-icon-button rm-popover-close", "\xD7");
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
    const tagsInput = el("input", "rm-popover-tags-input");
    tagsInput.type = "text";
    tagsInput.placeholder = this.host.translate("popover.tagsPlaceholder");
    tagsInput.value = tagsToInput(highlight.tags);
    const commitTags = () => {
      const current = this.current;
      if (!current) return;
      const tags = parseTags(tagsInput.value);
      const existing = (current.highlight.tags || []).join("\0");
      if (existing === tags.join("\0")) return;
      current.highlight.tags = tags;
      tagsInput.value = tagsToInput(tags);
      void this.host.updateHighlight(current.path, current.highlight.id, { tags });
    };
    tagsInput.addEventListener("blur", commitTags);
    let tagsTimer = null;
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
      date: formatDate(highlight.createdAt, this.host.getLanguage())
    }));
    footer.appendChild(meta);
    const actions = el("div", "rm-popover-actions");
    const copy = el("button", "rm-text-button", this.host.translate("popover.copyQuote"));
    copy.type = "button";
    copy.addEventListener("click", () => {
      const text = highlight.note ? `> ${highlight.anchor.quote}

${highlight.note}` : `> ${highlight.anchor.quote}`;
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
      this.deleteArmed = Date.now() + 3e3;
      remove.textContent = this.host.translate("popover.deleteConfirm");
      window.setTimeout(() => {
        if (remove.isConnected) remove.textContent = this.host.translate("popover.delete");
      }, 3e3);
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
  close() {
    if (this.timer != null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.element?.remove();
    this.element = null;
    this.current = null;
    this.deleteArmed = 0;
  }
  async saveNote(note) {
    const current = this.current;
    if (!current) return;
    if ((current.highlight.note || "") === note) return;
    current.highlight.note = note;
    await this.host.updateHighlight(current.path, current.highlight.id, { note });
  }
  async changeColor(color, container) {
    const current = this.current;
    if (!current) return;
    current.highlight.color = color;
    const dot = this.element?.querySelector(".rm-color-dot");
    if (dot) {
      dot.className = `rm-color-dot rm-c-${color}`;
      dot.style.setProperty("--rm-c", this.host.getSettings().colors[color]);
    }
    for (const button of Array.from(container.querySelectorAll(".rm-swatch"))) {
      button.classList.toggle("is-active", button.dataset.color === color);
    }
    await this.host.updateHighlight(current.path, current.highlight.id, { color });
  }
};

// src/dom-text.ts
var BLOCK_TAGS = /* @__PURE__ */ new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DETAILS",
  "DIV",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "FORM",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "HR",
  "LI",
  "MAIN",
  "NAV",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "SUMMARY",
  "TABLE",
  "TBODY",
  "TD",
  "TFOOT",
  "TH",
  "THEAD",
  "TR",
  "UL"
]);
var SKIP_SELECTOR = [
  "script",
  "style",
  ".math",
  ".mermaid",
  ".rm-ui",
  ".rm-popover",
  ".rm-pill",
  ".rm-sidebar",
  ".frontmatter",
  ".metadata-container",
  ".copy-code-button",
  ".code-block-flair",
  ".code-block-title",
  ".collapse-indicator",
  ".heading-collapse-indicator",
  ".internal-embed",
  ".markdown-embed",
  ".tag",
  ".footnote-backref",
  ".cm-editor"
].join(",");
function isSkipped(element) {
  try {
    return element.matches(SKIP_SELECTOR);
  } catch {
    return false;
  }
}
function collectDomText(root, previous) {
  const doc = root.ownerDocument;
  const parts = [];
  let length = 0;
  const segments = [];
  const headings = [];
  const push = (value) => {
    if (!value) return;
    parts.push(value);
    length += value.length;
  };
  const newline = () => {
    if (length > 0 && parts[parts.length - 1] !== "\n") push("\n");
  };
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue || "";
      if (!value) return;
      const text = node;
      segments.push({ node: text, start: length, end: length + value.length });
      push(value);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node;
    if (isSkipped(element)) return;
    if (element.tagName === "BR") {
      newline();
      return;
    }
    const tag = element.tagName;
    const block = BLOCK_TAGS.has(tag);
    const heading = /^H[1-6]$/.test(tag);
    if (block) newline();
    const headingStart = length;
    for (const child of Array.from(element.childNodes)) walk(child);
    if (heading) {
      headings.push({
        level: Number(tag[1]),
        text: normalizeText(element.textContent || ""),
        start: headingStart,
        end: length
      });
    }
    if (block) newline();
  };
  walk(root);
  const docText = parts.join("");
  const byNode = /* @__PURE__ */ new Map();
  for (const segment of segments) byNode.set(segment.node, segment);
  const norm = previous && previous.raw === docText ? previous : buildNormIndex(docText);
  return { docText, segments, headings, byNode, norm };
}
function headingPathAt(headings, offset) {
  const stack = [];
  for (const heading of headings) {
    if (heading.start > offset) break;
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
    stack.push(heading);
  }
  return stack.map((heading) => heading.text).filter(Boolean).slice(-4);
}
function rawOffsetOfPoint(root, index, node, offset) {
  if (node.nodeType === Node.TEXT_NODE) {
    const segment = index.byNode.get(node);
    if (segment) return Math.max(segment.start, Math.min(segment.start + offset, segment.end));
  }
  const doc = root.ownerDocument;
  const point = doc.createRange();
  try {
    point.setStart(node, Math.min(offset, node.nodeType === Node.TEXT_NODE ? (node.nodeValue || "").length : node.childNodes.length));
  } catch {
    return index.docText.length;
  }
  point.collapse(true);
  for (const segment of index.segments) {
    const start = doc.createRange();
    start.setStart(segment.node, 0);
    start.collapse(true);
    const comparison = point.compareBoundaryPoints(Range.START_TO_START, start);
    if (comparison <= 0) return segment.start;
  }
  return index.docText.length;
}
function unwrapMarks(container) {
  const marks = Array.from(container.querySelectorAll("mark.rm-hl"));
  const parents = /* @__PURE__ */ new Set();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    parents.add(parent);
    parent.replaceChild(container.ownerDocument.createTextNode(mark.textContent || ""), mark);
  }
  for (const parent of parents) parent.normalize();
}

// src/reading-render.ts
var normCache = /* @__PURE__ */ new WeakMap();
function renderReadingHighlights(container, highlights) {
  const doc = container.ownerDocument;
  unwrapMarks(container);
  const index = collectDomText(container, normCache.get(container));
  normCache.set(container, index.norm);
  const ranges = /* @__PURE__ */ new Map();
  const orphans = [];
  const inputs = [];
  const budget = { remaining: 2e4 };
  for (const highlight of highlights) {
    const found = findRange(index.norm, highlight.anchor, budget);
    if (!found) {
      orphans.push(highlight.id);
      continue;
    }
    const raw = normRangeToRaw(index.norm, found);
    if (raw.to <= raw.from) {
      orphans.push(highlight.id);
      continue;
    }
    ranges.set(highlight.id, raw);
    inputs.push({ id: highlight.id, color: highlight.color, from: raw.from, to: raw.to, updatedAt: highlight.updatedAt });
  }
  const runs = paintRuns(inputs);
  if (!runs.length) {
    return { index, placed: 0, orphans, ranges };
  }
  const byId = new Map(highlights.map((highlight) => [highlight.id, highlight]));
  for (const segment of index.segments) {
    const text = segment.node.nodeValue || "";
    if (!text) continue;
    const local = runsWithin(runs, segment.start, segment.end);
    if (!local.length) continue;
    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    for (const run of local) {
      const start = Math.max(0, run.from - segment.start);
      const end = Math.min(text.length, run.to - segment.start);
      if (start < cursor || end <= start) continue;
      if (start > cursor) fragment.appendChild(doc.createTextNode(text.slice(cursor, start)));
      const mark = doc.createElement("mark");
      mark.className = `rm-hl rm-c-${run.color}`;
      mark.dataset.rmId = run.id;
      const highlight = byId.get(run.id);
      const note = highlight?.note?.trim();
      if (note) {
        mark.dataset.rmHasNote = "1";
        mark.setAttribute("title", note.length > 120 ? `${note.slice(0, 120)}\u2026` : note);
      }
      mark.textContent = text.slice(start, end);
      fragment.appendChild(mark);
      cursor = end;
    }
    if (cursor < text.length) fragment.appendChild(doc.createTextNode(text.slice(cursor)));
    segment.node.parentNode?.replaceChild(fragment, segment.node);
  }
  return { index, placed: ranges.size, orphans, ranges };
}
function findHighlightMark(container, id) {
  return container.querySelector(`.rm-hl[data-rm-id="${CSS.escape(id)}"]`);
}

// src/selection.ts
var import_obsidian4 = require("obsidian");

// src/headings.ts
function headingPathFromSource(raw, rawOffset) {
  const before = raw.slice(0, Math.max(0, rawOffset));
  const lines = before.split("\n");
  const stack = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const level = match[1].length;
    const text = match[2].replace(/\*\*|__|`|==/g, "").trim();
    if (!text) continue;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    stack.push({ level, text });
  }
  return stack.map((item) => item.text).slice(-4);
}

// src/selection.ts
var isMobile = () => import_obsidian4.Platform.isMobile || window.innerWidth < 600;
function trimRange(text, from, to) {
  let start = Math.max(0, Math.min(from, text.length));
  let end = Math.max(start, Math.min(to, text.length));
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { from: start, to: end };
}
function rangeRect(range) {
  const box = range.getBoundingClientRect();
  if (box && (box.width || box.height)) {
    return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
  }
  const rects = range.getClientRects();
  const first = rects[0];
  if (first) return { top: first.top, bottom: first.bottom, left: first.left, right: first.right };
  return { top: 0, bottom: 0, left: 0, right: 0 };
}
var SelectionToolbar = class {
  constructor(host) {
    this.pill = null;
    this.capture = null;
    this.timer = null;
    this.suppressHideUntil = 0;
    this.listeners = [];
    this.host = host;
    const onChange = () => this.onSelectionChange();
    this.bind(document, "selectionchange", onChange, true);
    this.bind(document, "mouseup", onChange, true);
    this.bind(document, "touchend", onChange, true);
    this.bind(document, "keyup", onChange, true);
    this.bind(document, "pointerdown", (event) => {
      if (this.pill?.contains(event.target)) this.suppressHideUntil = Date.now() + 600;
    }, true);
    this.bind(document, "scroll", (event) => {
      if (this.pill?.contains(event.target)) return;
      if (Date.now() < this.suppressHideUntil) return;
      this.hide();
    }, true);
    this.bind(document, "keydown", (event) => {
      if (event.key === "Escape") this.hide();
    }, true);
    this.bind(window, "resize", () => this.hide(), false);
  }
  bind(target, type, handler, capture) {
    target.addEventListener(type, handler, capture);
    this.listeners.push({ target, type, handler, capture });
  }
  destroy() {
    this.hide();
    for (const listener of this.listeners) {
      listener.target.removeEventListener(listener.type, listener.handler, listener.capture);
    }
    this.listeners = [];
  }
  get current() {
    return this.capture;
  }
  captureNow() {
    const capture = this.buildCapture();
    if (capture) {
      this.capture = capture;
      this.show(capture);
    } else {
      this.host.notify(this.host.translate("notice.noSelection"));
    }
    return capture;
  }
  captureSilently() {
    const capture = this.buildCapture();
    if (capture) this.capture = capture;
    return capture;
  }
  hide() {
    this.pill?.remove();
    this.pill = null;
    this.capture = null;
  }
  onSelectionChange() {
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
        this.hidePillOnly();
        this.suppressHideUntil = Date.now() + 900;
        this.host.createHighlightFromCapture(capture, this.host.getActiveColor(), false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
        }
        this.capture = null;
        return;
      }
      if (!settings.showSelectionToolbar) return;
      this.capture = capture;
      this.show(capture);
    }, delay);
  }
  activeMarkdownView() {
    const view = this.host.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
    if (!view || !view.file) return null;
    return view;
  }
  buildCapture() {
    const view = this.activeMarkdownView();
    if (!view || !view.file) return null;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    if (!view.containerEl.contains(range.commonAncestorContainer)) return null;
    if (range.commonAncestorContainer.closest?.(".rm-ui, .rm-popover, .rm-sidebar, .rm-pill")) return null;
    const mode = view.getMode();
    if (mode === "preview") {
      const preview = view.containerEl.querySelector(".markdown-preview-view");
      if (!preview || !preview.contains(range.commonAncestorContainer)) return null;
      const index = collectDomText(preview);
      const rawFrom2 = rawOffsetOfPoint(preview, index, range.startContainer, range.startOffset);
      const rawTo2 = rawOffsetOfPoint(preview, index, range.endContainer, range.endOffset);
      const trimmed2 = trimRange(index.docText, rawFrom2, rawTo2);
      if (trimmed2.to <= trimmed2.from) return null;
      const anchor2 = createAnchor({
        rawDoc: index.docText,
        from: trimmed2.from,
        to: trimmed2.to,
        heading: headingPathAt(index.headings, trimmed2.from)
      });
      if (!anchor2.quote) return null;
      return { file: view.file, mode: "reading", anchor: anchor2, docText: index.docText, rect: rangeRect(range) };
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
      heading: headingPathFromSource(rawDoc, rawFrom)
    });
    if (!anchor.quote) return null;
    const rect = rangeRect(range);
    const fallback = rect.bottom !== rect.top || rect.right !== rect.left ? rect : (() => {
      const box = view.containerEl.getBoundingClientRect();
      return { top: box.top + box.height / 2, bottom: box.top + box.height / 2, left: box.left + box.width / 2, right: box.left + box.width / 2 };
    })();
    return { file: view.file, mode: "editor", anchor, docText: source.text, rect: fallback };
  }
  show(capture) {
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
      close.textContent = "\xD7";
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
  hidePillOnly() {
    this.pill?.remove();
    this.pill = null;
  }
  apply(color, openNote) {
    const capture = this.capture;
    if (!capture) {
      this.host.notify(this.host.translate("notice.noSelection"));
      return;
    }
    this.hide();
    this.host.createHighlightFromCapture(capture, color, openNote);
  }
};

// src/settings-tab.ts
var import_obsidian5 = require("obsidian");
var MarginSettingTab = class extends import_obsidian5.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  async save() {
    await this.plugin.saveSettings();
    this.plugin.applyThemeVars();
    await this.plugin.refreshAllViews(true);
  }
  display() {
    const { containerEl } = this;
    const t = (key, vars) => this.plugin.t(key, vars);
    containerEl.empty();
    containerEl.addClass("rm-settings");
    containerEl.createEl("h2", { text: t("settings.tab") });
    containerEl.createEl("div", { text: `v${this.plugin.manifest?.version ?? "?"}`, cls: "rm-settings-version" });
    containerEl.createEl("h3", { text: t("settings.appearance") });
    new import_obsidian5.Setting(containerEl).setName(t("settings.defaultColor")).setDesc(t("settings.defaultColorDesc")).addDropdown((dropdown) => {
      for (const color of HIGHLIGHT_COLORS) {
        dropdown.addOption(color, this.plugin.translator.colorLabel(color));
      }
      dropdown.setValue(this.plugin.settings.defaultColor);
      dropdown.onChange(async (value) => {
        this.plugin.settings.defaultColor = value;
        await this.save();
      });
    });
    for (const color of HIGHLIGHT_COLORS) {
      new import_obsidian5.Setting(containerEl).setName(this.plugin.translator.colorLabel(color)).addColorPicker(
        (picker) => picker.setValue(this.plugin.settings.colors[color]).onChange(async (value) => {
          this.plugin.settings.colors[color] = value;
          await this.save();
        })
      );
    }
    new import_obsidian5.Setting(containerEl).setName(t("settings.opacity")).setDesc(t("settings.opacityDesc")).addSlider(
      (slider) => slider.setLimits(0.1, 0.65, 0.05).setValue(this.plugin.settings.fillOpacity).setDynamicTooltip().onChange(async (value) => {
        this.plugin.settings.fillOpacity = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.style")).addDropdown(
      (dropdown) => dropdown.addOption("background", t("settings.styleBackground")).addOption("underline", t("settings.styleUnderline")).setValue(this.plugin.settings.style).onChange(async (value) => {
        this.plugin.settings.style = value;
        await this.save();
      })
    );
    containerEl.createEl("h3", { text: t("settings.interaction") });
    new import_obsidian5.Setting(containerEl).setName(t("settings.toolbar")).setDesc(t("settings.toolbarDesc")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.showSelectionToolbar).onChange(async (value) => {
        this.plugin.settings.showSelectionToolbar = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.toolbarLayout")).addDropdown(
      (dropdown) => dropdown.addOption("horizontal", t("settings.toolbarHorizontal")).addOption("vertical", t("settings.toolbarVertical")).setValue(this.plugin.settings.toolbarLayout).onChange(async (value) => {
        this.plugin.settings.toolbarLayout = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.autoSidebar")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.autoOpenSidebar).onChange(async (value) => {
        this.plugin.settings.autoOpenSidebar = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.position")).setDesc(t("settings.positionDesc")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.rememberPosition).onChange(async (value) => {
        this.plugin.settings.rememberPosition = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.continuous")).setDesc(t("settings.continuousDesc")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.continuousHighlight).onChange(async (value) => {
        this.plugin.settings.continuousHighlight = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.density")).addDropdown(
      (dropdown) => dropdown.addOption("comfortable", t("settings.densityComfortable")).addOption("compact", t("settings.densityCompact")).setValue(this.plugin.settings.sidebarDensity).onChange(async (value) => {
        this.plugin.settings.sidebarDensity = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.fontSize")).addDropdown(
      (dropdown) => dropdown.addOption("small", t("settings.fontSmall")).addOption("normal", t("settings.fontNormal")).addOption("large", t("settings.fontLarge")).setValue(this.plugin.settings.sidebarFontSize).onChange(async (value) => {
        this.plugin.settings.sidebarFontSize = value;
        await this.save();
      })
    );
    containerEl.createEl("h3", { text: t("settings.storage") });
    new import_obsidian5.Setting(containerEl).setName(t("settings.storageFolder")).setDesc(t("settings.storageFolderDesc")).addText(
      (text) => text.setPlaceholder("reading-margin").setValue(this.plugin.settings.storageFolder).onChange(async (value) => {
        const previous = this.plugin.settings.storageFolder;
        const folder = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
        this.plugin.settings.storageFolder = folder || "reading-margin";
        await this.save();
        if (previous !== this.plugin.settings.storageFolder) this.plugin.resetStore();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.exportFolder")).setDesc(t("settings.exportFolderDesc")).addText(
      (text) => text.setPlaceholder("\u9605\u8BFB\u8FB9\u6CE8").setValue(this.plugin.settings.exportFolder).onChange(async (value) => {
        this.plugin.settings.exportFolder = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") || "\u9605\u8BFB\u8FB9\u6CE8";
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.includeNote")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.includeNoteInExport).onChange(async (value) => {
        this.plugin.settings.includeNoteInExport = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.openExport")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.openExportAfterCreate).onChange(async (value) => {
        this.plugin.settings.openExportAfterCreate = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.keepDeleted")).setDesc(t("settings.keepDeletedDesc")).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.keepDeletedNotes).onChange(async (value) => {
        this.plugin.settings.keepDeletedNotes = value;
        await this.save();
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.data")).setDesc(t("settings.copyPathDesc")).addButton(
      (button) => button.setButtonText(t("settings.copyPath")).onClick(async () => {
        const path = `${this.plugin.settings.storageFolder}/files`;
        try {
          await navigator.clipboard.writeText(path);
          this.plugin.notify(t("notice.dataPathCopied"));
        } catch {
          this.plugin.notify(path);
        }
      })
    );
    new import_obsidian5.Setting(containerEl).setName(t("settings.language")).addDropdown(
      (dropdown) => dropdown.addOption("auto", t("settings.languageAuto")).addOption("zh", t("settings.languageZh")).addOption("en", t("settings.languageEn")).setValue(this.plugin.settings.language).onChange(async (value) => {
        this.plugin.settings.language = value;
        await this.save();
        this.display();
      })
    );
    containerEl.createEl("p", { text: t("settings.privacy"), cls: "rm-settings-note" });
    containerEl.createEl("p", { text: t("settings.aboutDesc"), cls: "rm-settings-note" });
  }
};

// src/sidebar-view.ts
var import_obsidian6 = require("obsidian");

// src/library.ts
function matchesQuery(path, title, entries, query) {
  if (!query) return true;
  if (title.toLowerCase().includes(query) || path.toLowerCase().includes(query)) return true;
  for (const entry of entries) {
    const highlight = entry.highlight;
    if ((highlight.anchor?.quote || "").toLowerCase().includes(query) || (highlight.note || "").toLowerCase().includes(query) || (highlight.tags || []).some((tag) => tag.toLowerCase().includes(query))) {
      return true;
    }
  }
  return false;
}
function buildLibrary(entries, progress = {}, options = {}) {
  const byPath = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const list = byPath.get(entry.source);
    if (list) list.push(entry);
    else byPath.set(entry.source, [entry]);
  }
  const query = (options.query || "").trim().toLowerCase();
  const notes = [];
  for (const [path, list] of byPath) {
    const title = baseName(path) || path;
    if (query && !matchesQuery(path, title, list, query)) continue;
    let lastUpdated = 0;
    let noteCount = 0;
    for (const entry of list) {
      const highlight = entry.highlight;
      if ((highlight.updatedAt || 0) > lastUpdated) lastUpdated = highlight.updatedAt || 0;
      if ((highlight.note || "").trim()) noteCount++;
    }
    const record = progress[path] || null;
    if (options.onlyNotes && noteCount === 0) continue;
    notes.push({
      path,
      title,
      highlightCount: list.length,
      noteCount,
      lastUpdated,
      progress: record && Number.isFinite(record.ratio) ? record.ratio : null,
      lastRead: record ? record.updatedAt : null
    });
  }
  const sort = options.sort || "recent";
  notes.sort((a, b) => {
    if (sort === "count") {
      if (b.highlightCount !== a.highlightCount) return b.highlightCount - a.highlightCount;
      return b.lastUpdated - a.lastUpdated;
    }
    if (sort === "progress") {
      const aProgress = a.progress == null ? -1 : a.progress;
      const bProgress = b.progress == null ? -1 : b.progress;
      if (bProgress !== aProgress) return bProgress - aProgress;
      return b.lastUpdated - a.lastUpdated;
    }
    if (sort === "title") {
      return a.title.localeCompare(b.title);
    }
    const aRead = a.lastRead || 0;
    const bRead = b.lastRead || 0;
    if (bRead !== aRead) return bRead - aRead;
    return b.lastUpdated - a.lastUpdated;
  });
  return notes;
}

// src/search.ts
var COLOR_KEYS = new Set(HIGHLIGHT_COLORS);
function parseSearch(raw) {
  const trimmed = (raw || "").trim();
  const query = { raw: trimmed, regex: null, regexError: null, text: "", tags: [], colors: [] };
  if (!trimmed) return query;
  if (trimmed.length >= 2 && trimmed.startsWith("/")) {
    const lastSlash = trimmed.lastIndexOf("/");
    if (lastSlash > 0) {
      const pattern = trimmed.slice(1, lastSlash);
      const flags = trimmed.slice(lastSlash + 1).replace(/[^gimsuyd]/g, "");
      if (pattern) {
        try {
          query.regex = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
          return query;
        } catch (error) {
          query.regexError = String(error?.message || error);
        }
      }
    }
  }
  const words = [];
  for (const token of trimmed.split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase();
    if (lower.startsWith("tag:") && lower.length > 4) {
      query.tags.push(lower.slice(4));
      continue;
    }
    if (lower.startsWith("color:") || lower.startsWith("c:")) {
      const value = lower.slice(lower.startsWith("color:") ? 6 : 2);
      if (COLOR_KEYS.has(value)) query.colors.push(value);
      continue;
    }
    words.push(lower);
  }
  query.text = words.join(" ");
  return query;
}
function haystack(highlight, source) {
  const tags = (highlight.tags || []).join(" ");
  const heading = (highlight.anchor?.heading || []).join(" ");
  return `${highlight.anchor?.quote || ""} ${highlight.note || ""} ${heading} ${tags} ${source || ""}`.toLowerCase();
}
function matchesSearch(query, highlight, source) {
  if (query.tags.length) {
    const tags = (highlight.tags || []).map((tag) => tag.toLowerCase());
    if (!query.tags.every((tag) => tags.includes(tag))) return false;
  }
  if (query.colors.length && !query.colors.includes(highlight.color)) return false;
  if (query.regex) {
    query.regex.lastIndex = 0;
    return query.regex.test(haystack(highlight, source));
  }
  if (!query.text) return true;
  return haystack(highlight, source).includes(query.text);
}
function mergeRanges(ranges) {
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ start: range.start, end: range.end });
  }
  return merged;
}
function findMatches(text, query) {
  const ranges = [];
  if (!text) return ranges;
  if (query.regex) {
    const flags = query.regex.flags.includes("g") ? query.regex.flags : query.regex.flags + "g";
    let re;
    try {
      re = new RegExp(query.regex.source, flags);
    } catch {
      return ranges;
    }
    let match;
    let guard = 0;
    while ((match = re.exec(text)) && guard++ < 500) {
      if (match[0].length) ranges.push({ start: match.index, end: match.index + match[0].length });
      if (match.index === re.lastIndex) re.lastIndex++;
    }
    return mergeRanges(ranges);
  }
  if (!query.text) return ranges;
  const lower = text.toLowerCase();
  for (const term of query.text.split(" ").filter(Boolean)) {
    let index = lower.indexOf(term);
    let guard = 0;
    while (index >= 0 && guard++ < 500) {
      ranges.push({ start: index, end: index + term.length });
      index = lower.indexOf(term, index + term.length);
    }
  }
  return mergeRanges(ranges);
}

// src/sidebar-view.ts
var MARGIN_SIDEBAR_VIEW = "reading-margin-sidebar";
var MarginSidebarView = class extends import_obsidian6.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.filePath = null;
    this.tab = "current";
    this.query = "";
    this.filter = "all";
    this.sort = "position";
    this.collapsed = /* @__PURE__ */ new Set();
    this.editingId = null;
    this.refreshToken = 0;
    this.listEl = null;
    this.countEl = null;
    this.filtersEl = null;
    this.tagFilter = null;
    this.selectMode = false;
    this.selected = /* @__PURE__ */ new Map();
    this.batchBar = null;
    this.renderLimit = 80;
    this.excerptCache = /* @__PURE__ */ new Map();
    this.searchCache = null;
    this.excerptLoading = /* @__PURE__ */ new Map();
    this.libraryProgress = {};
    this.librarySort = "recent";
    this.libraryOnlyNotes = false;
    this.plugin = plugin;
  }
  getViewType() {
    return MARGIN_SIDEBAR_VIEW;
  }
  getDisplayText() {
    return this.plugin.t("sidebar.title");
  }
  getIcon() {
    return "highlighter";
  }
  async onOpen() {
    this.contentEl.addClass("rm-sidebar");
    this.applyAppearance();
    this.filePath = this.plugin.activeFilePath();
    await this.refresh();
  }
  applyAppearance() {
    const el2 = this.contentEl;
    el2.classList.toggle("rm-density-compact", this.plugin.settings.sidebarDensity === "compact");
    el2.classList.remove("rm-font-small", "rm-font-normal", "rm-font-large");
    el2.classList.add(`rm-font-${this.plugin.settings.sidebarFontSize}`);
  }
  async onClose() {
    this.contentEl.empty();
  }
  setFilePath(path) {
    if (this.filePath === path) return;
    this.filePath = path;
    this.editingId = null;
    this.selected.clear();
    this.tagFilter = null;
    this.renderLimit = 80;
    void this.refresh();
  }
  async refresh() {
    const token = ++this.refreshToken;
    this.applyAppearance();
    this.excerptCache.clear();
    let current = [];
    let all = [];
    if (this.filePath) {
      const data = await this.plugin.store.load(this.filePath);
      current = data ? data.highlights.slice() : [];
    }
    if (this.tab === "all" || this.tab === "library") all = await this.plugin.store.scanAll();
    if (this.tab === "library") {
      const sources = Array.from(new Set(all.map((entry) => entry.source)));
      const progress = {};
      await Promise.all(
        sources.map(async (source) => {
          const record = await this.plugin.store.position(source);
          if (record) progress[source] = record;
        })
      );
      this.libraryProgress = progress;
    }
    if (token !== this.refreshToken) return;
    current.sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
    const allHighlights = this.tab === "current" ? current : all.map((entry) => entry.highlight);
    const count = this.tab === "current" ? current.length : this.tab === "library" ? new Set(all.map((entry) => entry.source)).size : all.length;
    const notes = allHighlights.filter((highlight) => highlight.note.trim()).length;
    const header = this.buildHeader(count, notes);
    this.contentEl.empty();
    this.contentEl.appendChild(header);
    this.listEl = this.contentEl.createDiv({ cls: "rm-sidebar-list" });
    this.renderList(current, all);
    this.batchBar = document.createElement("div");
    this.batchBar.className = "rm-batch";
    this.contentEl.appendChild(this.batchBar);
    this.updateBatchBar();
  }
  buildHeader(count, notes) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const head = document.createElement("div");
    head.className = "rm-sidebar-head";
    const titleRow = document.createElement("div");
    titleRow.className = "rm-sidebar-title-row";
    const title = document.createElement("span");
    title.className = "rm-sidebar-title";
    if (this.tab === "all") {
      title.textContent = t("sidebar.tab.all");
      title.setAttribute("title", t("sidebar.tab.all"));
    } else if (this.tab === "library") {
      title.textContent = t("sidebar.tab.library");
      title.setAttribute("title", t("sidebar.tab.library"));
    } else {
      title.textContent = this.filePath ? baseName(this.filePath) || t("sidebar.untitled") : t("sidebar.title");
      title.setAttribute("title", this.filePath || t("sidebar.title"));
    }
    titleRow.appendChild(title);
    this.countEl = document.createElement("span");
    this.countEl.className = "rm-count";
    if (this.tab === "library") {
      this.countEl.textContent = t("sidebar.library.count", { count });
    } else {
      this.countEl.textContent = notes ? t("sidebar.countWithNotes", { count, notes }) : t("sidebar.count", { count });
    }
    const spacer = document.createElement("span");
    spacer.className = "rm-spacer";
    titleRow.appendChild(spacer);
    titleRow.appendChild(this.countEl);
    const more = this.headerButton("more-horizontal", t("sidebar.more"));
    more.addEventListener("click", (event) => this.showHeaderMenu(event));
    titleRow.appendChild(more);
    head.appendChild(titleRow);
    const segmented = document.createElement("div");
    segmented.className = "rm-segmented";
    const currentTab = document.createElement("button");
    currentTab.type = "button";
    currentTab.className = "rm-segment";
    currentTab.textContent = t("sidebar.tab.current");
    currentTab.classList.toggle("is-active", this.tab === "current");
    currentTab.addEventListener("click", () => {
      this.tab = "current";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.renderLimit = 80;
      void this.refresh();
    });
    const allTab = document.createElement("button");
    allTab.type = "button";
    allTab.className = "rm-segment";
    allTab.textContent = t("sidebar.tab.all");
    allTab.classList.toggle("is-active", this.tab === "all");
    allTab.addEventListener("click", () => {
      this.tab = "all";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.renderLimit = 80;
      void this.refresh();
    });
    segmented.appendChild(currentTab);
    segmented.appendChild(allTab);
    const libraryTab = document.createElement("button");
    libraryTab.type = "button";
    libraryTab.className = "rm-segment";
    libraryTab.textContent = t("sidebar.tab.library");
    libraryTab.classList.toggle("is-active", this.tab === "library");
    libraryTab.addEventListener("click", () => {
      this.tab = "library";
      this.editingId = null;
      this.selected.clear();
      this.tagFilter = null;
      this.filter = "all";
      this.renderLimit = 80;
      void this.refresh();
    });
    segmented.appendChild(libraryTab);
    head.appendChild(segmented);
    const searchBox = document.createElement("label");
    searchBox.className = "rm-search-box";
    const searchIcon = document.createElement("span");
    searchIcon.className = "rm-search-icon";
    (0, import_obsidian6.setIcon)(searchIcon, "search");
    searchBox.appendChild(searchIcon);
    const search = document.createElement("input");
    search.type = "search";
    search.className = "rm-search";
    search.placeholder = t("sidebar.search");
    search.value = this.query;
    search.addEventListener("input", () => {
      this.query = search.value;
      this.renderLimit = 80;
      this.renderListOnly();
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        search.value = "";
        this.query = "";
        this.renderLimit = 80;
        this.renderListOnly();
      }
    });
    searchBox.appendChild(search);
    head.appendChild(searchBox);
    this.filtersEl = document.createElement("div");
    this.filtersEl.className = "rm-filters";
    head.appendChild(this.filtersEl);
    this.renderFilters();
    return head;
  }
  headerButton(icon, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-icon-button";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    (0, import_obsidian6.setIcon)(button, icon);
    return button;
  }
  showHeaderMenu(event) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const menu = new import_obsidian6.Menu();
    menu.addItem(
      (item) => item.setTitle(this.selectMode ? t("sidebar.exitSelect") : t("sidebar.selectMode")).setIcon("check-square").setChecked(this.selectMode).onClick(() => this.toggleSelectMode())
    );
    menu.addSeparator();
    if (this.tab === "current" && this.filePath) {
      menu.addItem(
        (item) => item.setTitle(t("sidebar.export")).setIcon("arrow-down-to-line").onClick(() => void this.plugin.exportCurrentNote())
      );
    }
    menu.addItem(
      (item) => item.setTitle(t("sidebar.refresh")).setIcon("arrow-clockwise").onClick(() => void this.plugin.refreshAllViews(true))
    );
    menu.addSeparator();
    const sorts = ["position", "newest", "oldest"];
    for (const sort of sorts) {
      menu.addItem(
        (item) => item.setTitle(t(`sidebar.sort.${sort}`)).setChecked(this.sort === sort).onClick(() => {
          this.sort = sort;
          this.renderLimit = 80;
          this.renderListOnly();
        })
      );
    }
    menu.addSeparator();
    menu.addItem(
      (item) => item.setTitle(this.plugin.marksVisible ? t("sidebar.hideMarks") : t("sidebar.showMarks")).setIcon(this.plugin.marksVisible ? "eye-off" : "eye").onClick(() => this.plugin.toggleMarksVisible())
    );
    menu.addItem(
      (item) => item.setTitle(this.plugin.focusMode ? t("sidebar.exitFocusMode") : t("sidebar.focusMode")).setIcon("focus").setChecked(this.plugin.focusMode).onClick(() => this.plugin.toggleFocusMode())
    );
    menu.addSeparator();
    for (const density of ["comfortable", "compact"]) {
      menu.addItem(
        (item) => item.setTitle(density === "compact" ? t("settings.densityCompact") : t("settings.densityComfortable")).setChecked(this.plugin.settings.sidebarDensity === density).onClick(async () => {
          this.plugin.settings.sidebarDensity = density;
          await this.plugin.saveSettings();
          this.applyAppearance();
          this.renderListOnly();
        })
      );
    }
    if (this.tab === "current" && this.filePath) {
      menu.addSeparator();
      menu.addItem(
        (item) => item.setTitle(t("sidebar.clear")).setIcon("trash-2").onClick(() => {
          new ConfirmModal(
            this.app,
            t("sidebar.clear"),
            t("sidebar.clearConfirm"),
            t("sidebar.delete"),
            t("sidebar.cancel"),
            () => void this.plugin.clearCurrentNote()
          ).open();
        })
      );
    }
    menu.addSeparator();
    menu.addItem(
      (item) => item.setTitle(t("sidebar.settings")).setIcon("settings").onClick(() => this.plugin.openSettingsTab())
    );
    menu.showAtMouseEvent(event);
  }
  dataForFilters() {
    const counts = /* @__PURE__ */ new Map();
    const highlights = this.tab === "all" ? this.plugin.store.getScanned().map((entry) => entry.highlight) : this.plugin.store.highlightsFor(this.filePath || "") || [];
    let notes = 0;
    let orphans = 0;
    for (const highlight of highlights) {
      counts.set(highlight.color, (counts.get(highlight.color) || 0) + 1);
      if (highlight.note.trim()) notes++;
      if (this.tab === "current" && this.plugin.isOrphan(this.filePath || "", highlight.id)) orphans++;
    }
    return {
      colors: HIGHLIGHT_COLORS.map((color) => ({ color, count: counts.get(color) || 0 })),
      notes,
      orphans
    };
  }
  renderFilters() {
    if (!this.filtersEl) return;
    this.filtersEl.empty();
    if (this.tab === "library") {
      this.renderLibraryControls();
      return;
    }
    const t = (key, vars) => this.plugin.t(key, vars);
    const counts = this.dataForFilters();
    if (this.filter === "notes" && !counts.notes) this.filter = "all";
    if (this.filter === "orphan" && !counts.orphans) this.filter = "all";
    const selectedColor = counts.colors.find((entry) => entry.color === this.filter);
    if (selectedColor && !selectedColor.count) this.filter = "all";
    const addFilter = (label, value, className = "") => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `rm-filter${className}`;
      chip.textContent = label;
      chip.classList.toggle("is-active", this.filter === value);
      chip.addEventListener("click", () => {
        this.filter = this.filter === value && value !== "all" ? "all" : value;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl?.appendChild(chip);
    };
    const total = counts.colors.reduce((sum, entry) => sum + entry.count, 0);
    addFilter(`${t("sidebar.filter.all")} ${total}`, "all");
    if (counts.notes) addFilter(`${t("sidebar.filter.notes")} ${counts.notes}`, "notes");
    for (const { color, count } of counts.colors) {
      if (!count) continue;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "rm-filter rm-filter-color";
      chip.style.setProperty("--rm-c", this.plugin.settings.colors[color]);
      chip.classList.toggle("is-active", this.filter === color);
      const dot = document.createElement("span");
      dot.className = "rm-color-dot";
      dot.style.setProperty("--rm-c", this.plugin.settings.colors[color]);
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(String(count)));
      chip.setAttribute("title", this.plugin.translator.colorLabel(color));
      chip.addEventListener("click", () => {
        this.filter = this.filter === color ? "all" : color;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl.appendChild(chip);
    }
    if (counts.orphans) addFilter(`${t("sidebar.filter.orphan")} ${counts.orphans}`, "orphan", " rm-filter-warning");
    if (this.tagFilter) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "rm-filter rm-filter-tag is-active";
      chip.textContent = `#${this.tagFilter} \xD7`;
      chip.setAttribute("title", t("sidebar.tagFilter"));
      chip.addEventListener("click", () => {
        this.tagFilter = null;
        this.renderLimit = 80;
        this.renderFilters();
        this.renderListOnly();
      });
      this.filtersEl.appendChild(chip);
    }
  }
  renderListOnly() {
    if (!this.listEl) return;
    const current = this.plugin.store.highlightsFor(this.filePath || "") || [];
    const all = this.tab === "all" || this.tab === "library" ? this.plugin.store.getScanned() : [];
    this.renderList(current, all);
    this.updateBatchBar();
  }
  matches(highlight, source) {
    if (this.filter === "notes" && !highlight.note.trim()) return false;
    if (this.filter === "orphan") {
      const path = source || this.filePath || "";
      if (!this.plugin.isOrphan(path, highlight.id)) return false;
    }
    if (this.filter !== "all" && this.filter !== "notes" && this.filter !== "orphan" && highlight.color !== this.filter) {
      return false;
    }
    const tags = (highlight.tags || []).map((tag) => tag.toLowerCase());
    if (this.tagFilter && !tags.includes(this.tagFilter.toLowerCase())) return false;
    return matchesSearch(this.currentSearch(), highlight, source);
  }
  currentSearch() {
    const raw = this.query.trim();
    if (this.searchCache && this.searchCache.raw === raw) return this.searchCache.query;
    const query = parseSearch(raw);
    this.searchCache = { raw, query };
    return query;
  }
  renderQuote(element, text) {
    const query = this.currentSearch();
    const ranges = query.raw ? findMatches(text, query) : [];
    if (!ranges.length) {
      element.textContent = text;
      return;
    }
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const range of ranges) {
      if (range.start > cursor) fragment.appendChild(document.createTextNode(text.slice(cursor, range.start)));
      const hit = document.createElement("span");
      hit.className = "rm-hit";
      hit.textContent = text.slice(range.start, range.end);
      fragment.appendChild(hit);
      cursor = range.end;
    }
    if (cursor < text.length) fragment.appendChild(document.createTextNode(text.slice(cursor)));
    element.appendChild(fragment);
  }
  sortHighlights(highlights) {
    const copy = highlights.slice();
    copy.sort((a, b) => {
      const pinned = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinned !== 0) return pinned;
      if (this.sort === "newest") return b.createdAt - a.createdAt;
      if (this.sort === "oldest") return a.createdAt - b.createdAt;
      return (a.anchor.offset || 0) - (b.anchor.offset || 0);
    });
    return copy;
  }
  sortEntries(entries) {
    const copy = entries.slice();
    copy.sort((a, b) => {
      const pinned = (b.highlight.pinned ? 1 : 0) - (a.highlight.pinned ? 1 : 0);
      if (pinned !== 0) return pinned;
      if (this.sort === "newest") return b.highlight.createdAt - a.highlight.createdAt;
      if (this.sort === "oldest") return a.highlight.createdAt - b.highlight.createdAt;
      return (a.highlight.anchor.offset || 0) - (b.highlight.anchor.offset || 0);
    });
    return copy;
  }
  renderList(current, all) {
    const list = this.listEl;
    if (!list) return;
    list.empty();
    const t = (key, vars) => this.plugin.t(key, vars);
    if (this.tab === "library") {
      this.renderLibrary(list, all);
      return;
    }
    if (this.tab === "current") {
      if (!this.filePath) {
        list.appendChild(this.emptyState(t("sidebar.noFile")));
        return;
      }
      const full2 = this.sortHighlights(current.filter((highlight) => this.matches(highlight)));
      if (!full2.length) {
        list.appendChild(this.emptyState(current.length ? t("sidebar.empty.filter") : t("sidebar.empty.current")));
        return;
      }
      const visible2 = full2.slice(0, this.renderLimit);
      if (this.sort !== "position") {
        for (const highlight of visible2) {
          list.appendChild(this.renderItem(highlight, this.filePath, true, true));
        }
      } else {
        this.renderCurrentGroups(list, visible2, full2);
      }
      this.appendLoadMore(list, full2.length - visible2.length);
      return;
    }
    const full = all.filter((entry) => this.matches(entry.highlight, entry.source));
    if (!full.length) {
      list.appendChild(this.emptyState(all.length ? t("sidebar.empty.filter") : t("sidebar.empty.all")));
      return;
    }
    const visible = full.slice(0, this.renderLimit);
    const fullCounts = this.countBySource(full);
    for (const [source, entries] of this.groupBySource(visible)) {
      const key = `all|${source}`;
      const articleGroup = document.createElement("div");
      articleGroup.className = "rm-article";
      articleGroup.appendChild(this.groupHeader(baseName(source) || source, key, fullCounts.get(source) || entries.length, true));
      if (!this.collapsed.has(key)) {
        const groupItems = document.createElement("div");
        groupItems.className = "rm-article-items";
        for (const entry of this.sortEntries(entries)) {
          groupItems.appendChild(this.renderItem(entry.highlight, entry.source, false, false));
        }
        articleGroup.appendChild(groupItems);
      }
      list.appendChild(articleGroup);
    }
    this.appendLoadMore(list, full.length - visible.length);
  }
  renderLibrary(list, all) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const notes = buildLibrary(all, this.libraryProgress, {
      query: this.query,
      sort: this.librarySort,
      onlyNotes: this.libraryOnlyNotes
    });
    if (!notes.length) {
      list.appendChild(this.emptyState(all.length ? t("sidebar.empty.filter") : t("sidebar.library.empty")));
      return;
    }
    for (const note of notes) list.appendChild(this.renderLibraryRow(note));
  }
  renderLibraryControls() {
    if (!this.filtersEl) return;
    const t = (key, vars) => this.plugin.t(key, vars);
    const select = document.createElement("select");
    select.className = "rm-library-sort";
    const options = [
      ["recent", "sidebar.library.sort.recent"],
      ["count", "sidebar.library.sort.count"],
      ["progress", "sidebar.library.sort.progress"],
      ["title", "sidebar.library.sort.title"]
    ];
    for (const [value, key] of options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = t(key);
      option.selected = this.librarySort === value;
      select.appendChild(option);
    }
    select.addEventListener("change", () => {
      this.librarySort = select.value;
      this.renderListOnly();
    });
    this.filtersEl.appendChild(select);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "rm-filter";
    chip.textContent = t("sidebar.library.onlyNotes");
    chip.classList.toggle("is-active", this.libraryOnlyNotes);
    chip.addEventListener("click", () => {
      this.libraryOnlyNotes = !this.libraryOnlyNotes;
      this.renderFilters();
      this.renderListOnly();
    });
    this.filtersEl.appendChild(chip);
  }
  renderLibraryRow(note) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const row = document.createElement("div");
    row.className = "rm-library-note";
    row.dataset.path = note.path;
    const title = document.createElement("div");
    title.className = "rm-library-title";
    title.textContent = note.title;
    title.setAttribute("title", note.path);
    row.appendChild(title);
    const meta = document.createElement("div");
    meta.className = "rm-library-meta";
    meta.textContent = t("sidebar.library.meta", { count: note.highlightCount, notes: note.noteCount });
    row.appendChild(meta);
    const bar = document.createElement("div");
    bar.className = "rm-library-bar";
    const fill = document.createElement("span");
    fill.className = "rm-library-bar-fill";
    const percent = note.progress != null ? Math.round(note.progress * 100) : 0;
    fill.style.width = `${percent}%`;
    bar.appendChild(fill);
    row.appendChild(bar);
    const foot = document.createElement("div");
    foot.className = "rm-library-foot";
    const progressLabel = document.createElement("span");
    progressLabel.className = "rm-library-progress";
    progressLabel.textContent = note.progress != null ? t("sidebar.library.progress", { percent }) : t("sidebar.library.never");
    foot.appendChild(progressLabel);
    if (note.lastRead) {
      const readLabel = document.createElement("span");
      readLabel.className = "rm-library-read";
      readLabel.textContent = t("sidebar.library.lastRead", { date: formatDate(note.lastRead, this.plugin.settings.language) });
      foot.appendChild(readLabel);
    }
    row.appendChild(foot);
    row.addEventListener("click", () => {
      void this.plugin.openFile(note.path);
    });
    return row;
  }
  groupBySource(entries) {
    const groups = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const list = groups.get(entry.source);
      if (list) list.push(entry);
      else groups.set(entry.source, [entry]);
    }
    return groups;
  }
  countBySource(entries) {
    const counts = /* @__PURE__ */ new Map();
    for (const entry of entries) counts.set(entry.source, (counts.get(entry.source) || 0) + 1);
    return counts;
  }
  appendLoadMore(list, remaining) {
    if (remaining <= 0) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-load-more";
    button.textContent = this.plugin.t("sidebar.loadMore", { count: remaining });
    button.addEventListener("click", () => {
      this.renderLimit += 80;
      this.renderListOnly();
    });
    list.appendChild(button);
  }
  renderCurrentGroups(list, highlights, fullForCounts = highlights) {
    const counts = /* @__PURE__ */ new Map();
    for (const highlight of fullForCounts) {
      const heading = (highlight.anchor.heading || []).slice(-1)[0] || this.plugin.t("sidebar.noHeading");
      counts.set(heading, (counts.get(heading) || 0) + 1);
    }
    const groups = /* @__PURE__ */ new Map();
    for (const highlight of highlights) {
      const heading = (highlight.anchor.heading || []).slice(-1)[0] || this.plugin.t("sidebar.noHeading");
      const listForHeading = groups.get(heading);
      if (listForHeading) listForHeading.push(highlight);
      else groups.set(heading, [highlight]);
    }
    for (const [heading, entries] of groups) {
      const key = `${this.filePath}|${heading}`;
      list.appendChild(this.groupHeader(heading, key, counts.get(heading) ?? entries.length));
      if (this.collapsed.has(key)) continue;
      for (const highlight of entries) {
        list.appendChild(this.renderItem(highlight, this.filePath || "", true, false));
      }
    }
  }
  groupHeader(label, key, count, article = false) {
    const group = document.createElement("div");
    group.className = article ? "rm-group rm-group-article" : "rm-group";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "rm-group-toggle";
    const chevron = document.createElement("span");
    chevron.className = "rm-group-chevron";
    (0, import_obsidian6.setIcon)(chevron, this.collapsed.has(key) ? "chevron-right" : "chevron-down");
    toggle.appendChild(chevron);
    if (article) {
      const icon = document.createElement("span");
      icon.className = "rm-group-icon";
      (0, import_obsidian6.setIcon)(icon, "file-text");
      toggle.appendChild(icon);
    }
    const text = document.createElement("span");
    text.className = "rm-group-text";
    text.textContent = label;
    if (article) text.setAttribute("title", label);
    toggle.appendChild(text);
    const amount = document.createElement("span");
    amount.className = "rm-group-count";
    amount.textContent = String(count);
    toggle.appendChild(amount);
    toggle.addEventListener("click", () => {
      if (this.collapsed.has(key)) this.collapsed.delete(key);
      else this.collapsed.add(key);
      this.renderListOnly();
    });
    group.appendChild(toggle);
    return group;
  }
  renderItem(highlight, source, current, showHeading = false) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const item = document.createElement("div");
    item.className = "rm-item";
    item.dataset.id = highlight.id;
    item.dataset.source = source;
    item.style.setProperty("--rm-c", this.plugin.settings.colors[highlight.color]);
    if (this.selectMode) {
      const check = document.createElement("span");
      check.className = "rm-item-check";
      check.setAttribute("aria-hidden", "true");
      if (this.selected.has(highlight.id)) {
        check.classList.add("is-on");
        item.classList.add("is-selected");
      }
      item.appendChild(check);
    }
    const color = document.createElement("span");
    color.className = "rm-item-color";
    color.setAttribute("aria-hidden", "true");
    item.appendChild(color);
    if (this.editingId === highlight.id) {
      item.appendChild(this.renderEditor(highlight, source));
      return item;
    }
    const body = document.createElement("div");
    body.className = "rm-item-body";
    body.addEventListener("click", (event) => {
      if (this.selectMode) {
        this.toggleSelected(highlight.id, source);
        return;
      }
      if (event.target?.closest("a")) return;
      void this.plugin.jumpToHighlight(source, highlight.id);
    });
    const quote = document.createElement("div");
    quote.className = "rm-item-quote";
    this.renderQuote(quote, highlight.anchor.quote);
    body.appendChild(quote);
    if (!this.query.trim()) void this.fillQuoteExcerpt(quote, source, highlight, item);
    if (highlight.note.trim()) {
      const note = document.createElement("div");
      note.className = "rm-item-note";
      note.addEventListener("click", (event) => {
        if (event.target?.closest("a")) event.stopPropagation();
      });
      body.appendChild(note);
      void import_obsidian6.MarkdownRenderer.render(this.app, highlight.note, note, source, this).catch(() => {
        note.textContent = highlight.note;
      });
    }
    if ((highlight.tags || []).length) {
      const tagsRow = document.createElement("div");
      tagsRow.className = "rm-item-tags";
      for (const tag of highlight.tags || []) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "rm-tag";
        chip.textContent = `#${tag}`;
        chip.addEventListener("click", (event) => {
          event.stopPropagation();
          this.setTagFilter(tag);
        });
        tagsRow.appendChild(chip);
      }
      body.appendChild(tagsRow);
    }
    const meta = document.createElement("div");
    meta.className = "rm-item-meta";
    if (highlight.pinned) {
      item.classList.add("is-pinned");
      const pin = document.createElement("span");
      pin.className = "rm-item-pin";
      (0, import_obsidian6.setIcon)(pin, "pin");
      pin.setAttribute("aria-label", t("sidebar.pinned"));
      meta.appendChild(pin);
    }
    if (!current) {
      const file = document.createElement("button");
      file.type = "button";
      file.className = "rm-item-file rm-item-file-link";
      file.textContent = baseName(source) || source;
      file.setAttribute("title", t("sidebar.jump"));
      file.setAttribute("aria-label", `${t("sidebar.jump")} \xB7 ${baseName(source) || source}`);
      file.addEventListener("click", (event) => {
        event.stopPropagation();
        void this.plugin.jumpToHighlight(source, highlight.id);
      });
      meta.appendChild(file);
    }
    if (this.plugin.isOrphan(source, highlight.id)) {
      const orphan = document.createElement("span");
      orphan.className = "rm-badge rm-badge-action";
      orphan.textContent = t("sidebar.orphan");
      orphan.setAttribute("title", t("sidebar.reanchor"));
      orphan.addEventListener("click", (event) => {
        event.stopPropagation();
        this.plugin.beginReanchor(source, highlight.id);
      });
      meta.appendChild(orphan);
      item.classList.add("is-orphan");
    }
    const heading = (highlight.anchor.heading || []).slice(-1)[0];
    if ((!current || showHeading) && heading) {
      const label = document.createElement("span");
      label.className = "rm-item-heading";
      label.textContent = heading;
      meta.appendChild(label);
    }
    const date = document.createElement("span");
    date.textContent = formatDate(highlight.createdAt, this.plugin.translator.lang);
    meta.appendChild(date);
    body.appendChild(meta);
    item.appendChild(body);
    const more = this.actionButton("more-horizontal", t("sidebar.actions"));
    more.classList.add("rm-item-more");
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      this.showItemMenu(event, highlight, source);
    });
    item.appendChild(more);
    item.addEventListener("mouseenter", () => {
      if (current) this.plugin.hoverHighlight(source, highlight.id, true);
    });
    item.addEventListener("mouseleave", () => {
      if (current) this.plugin.hoverHighlight(source, highlight.id, false);
    });
    item.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.showItemMenu(event, highlight, source);
    });
    let pressTimer = null;
    const clearPress = () => {
      if (pressTimer != null) {
        window.clearTimeout(pressTimer);
        pressTimer = null;
      }
    };
    item.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) return;
      clearPress();
      pressTimer = window.setTimeout(() => {
        pressTimer = null;
        const rect = item.getBoundingClientRect();
        this.showItemMenuAt({ x: rect.left + 16, y: rect.top + 16 }, highlight, source);
      }, 500);
    }, { passive: true });
    item.addEventListener("touchmove", clearPress, { passive: true });
    item.addEventListener("touchend", clearPress);
    item.addEventListener("touchcancel", clearPress);
    window.setTimeout(() => this.setupQuoteExpansion(item, quote), 0);
    return item;
  }
  async getSource(path) {
    const cached = this.excerptCache.get(path);
    if (cached) return cached;
    const pending = this.excerptLoading.get(path);
    if (pending) return pending;
    const promise = (async () => {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof import_obsidian6.TFile)) return null;
      try {
        const raw = await this.app.vault.cachedRead(file);
        const source = buildSourceIndex(raw);
        const norm = buildNormIndex(source.text);
        const entry = { raw, source, norm };
        this.excerptCache.set(path, entry);
        return entry;
      } catch {
        return null;
      }
    })();
    this.excerptLoading.set(path, promise);
    try {
      return await promise;
    } finally {
      this.excerptLoading.delete(path);
    }
  }
  /** Re-slices the original Markdown for a highlight so its formatting and
   *  line breaks survive in the sidebar (the anchor only holds plain text). */
  async excerptMarkdown(path, anchor) {
    const entry = await this.getSource(path);
    if (!entry) return anchor.quote;
    const range = findRange(entry.norm, anchor);
    if (!range) return anchor.quote;
    const textRange = normRangeToRaw(entry.norm, range);
    const from = textOffsetToRaw(entry.source, textRange.from);
    const to = textOffsetToRaw(entry.source, textRange.to);
    const slice = entry.raw.slice(from, to).trim();
    return slice || anchor.quote;
  }
  async fillQuoteExcerpt(quote, source, highlight, item) {
    const markdown = await this.excerptMarkdown(source, highlight.anchor);
    if (!quote.isConnected) return;
    if (!markdown || markdown === highlight.anchor.quote) return;
    quote.empty();
    try {
      await import_obsidian6.MarkdownRenderer.render(this.app, markdown, quote, source, this);
      this.stripStrayMarkers(quote);
      quote.classList.add("rm-quote-md");
    } catch {
      quote.textContent = markdown;
    }
    if (!quote.isConnected) return;
    this.setupQuoteExpansion(item, quote);
  }
  /** Unbalanced emphasis markers (a selection cut inside **bold**) render as
   *  literal text; drop them so the excerpt stays clean. */
  stripStrayMarkers(el2) {
    const walker = document.createTreeWalker(el2, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node = walker.nextNode();
    while (node) {
      if (/\*\*|__|~~/.test(node.nodeValue || "")) nodes.push(node);
      node = walker.nextNode();
    }
    for (const text of nodes) {
      text.nodeValue = (text.nodeValue || "").replace(/\*\*|__|~~/g, "");
    }
  }
  setupQuoteExpansion(item, quote) {
    if (!quote.isConnected) return;
    if (this.selectMode) return;
    if (item.querySelector(".rm-item-expand")) return;
    if (quote.scrollHeight <= quote.clientHeight + 1) return;
    const t = (key) => this.plugin.t(key);
    item.classList.add("has-overflow");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "rm-item-expand";
    toggle.textContent = t("sidebar.expand");
    const setExpanded = (expanded) => {
      quote.classList.toggle("is-expanded", expanded);
      item.classList.toggle("is-expanded", expanded);
      toggle.textContent = expanded ? t("sidebar.collapse") : t("sidebar.expand");
    };
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      setExpanded(!quote.classList.contains("is-expanded"));
    });
    quote.after(toggle);
  }
  buildItemMenu(highlight, source) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const menu = new import_obsidian6.Menu();
    menu.addItem(
      (item) => item.setTitle(t("sidebar.jump")).setIcon("crosshair").onClick(() => void this.plugin.jumpToHighlight(source, highlight.id))
    );
    if (this.plugin.isOrphan(source, highlight.id)) {
      menu.addItem(
        (item) => item.setTitle(t("sidebar.reanchor")).setIcon("locate").onClick(() => this.plugin.beginReanchor(source, highlight.id))
      );
    }
    menu.addItem(
      (item) => item.setTitle(highlight.pinned ? t("sidebar.unpin") : t("sidebar.pin")).setIcon("pin").onClick(() => void this.plugin.updateHighlight(source, highlight.id, { pinned: !highlight.pinned }))
    );
    menu.addItem(
      (item) => item.setTitle(highlight.note.trim() ? t("sidebar.edit") : t("sidebar.addNote")).setIcon("pencil").onClick(() => {
        this.editingId = highlight.id;
        this.renderListOnly();
        const target = this.listEl?.querySelector(
          `[data-id="${CSS.escape(highlight.id)}"] textarea`
        );
        target?.focus();
      })
    );
    menu.addItem(
      (item) => item.setTitle(t("sidebar.copy")).setIcon("copy").onClick(() => {
        const text = highlight.note.trim() ? `> ${highlight.anchor.quote}

${highlight.note.trim()}` : `> ${highlight.anchor.quote}`;
        void copyText(text).then((ok) => {
          if (ok) this.plugin.notify(t("notice.copied"));
        });
      })
    );
    menu.addSeparator();
    for (const color of HIGHLIGHT_COLORS) {
      menu.addItem(
        (item) => item.setTitle(this.plugin.translator.colorLabel(color)).setChecked(highlight.color === color).onClick(() => void this.plugin.updateHighlight(source, highlight.id, { color }))
      );
    }
    menu.addSeparator();
    menu.addItem(
      (item) => item.setTitle(t("sidebar.delete")).setIcon("trash-2").onClick(() => {
        new ConfirmModal(
          this.app,
          t("sidebar.delete"),
          t("sidebar.deleteBody"),
          t("sidebar.delete"),
          t("sidebar.cancel"),
          () => void this.plugin.deleteHighlight(source, highlight.id)
        ).open();
      })
    );
    return menu;
  }
  showItemMenu(event, highlight, source) {
    this.buildItemMenu(highlight, source).showAtMouseEvent(event);
  }
  showItemMenuAt(pos, highlight, source) {
    this.buildItemMenu(highlight, source).showAtPosition(pos);
  }
  renderEditor(highlight, source) {
    const t = (key, vars) => this.plugin.t(key, vars);
    const editor = document.createElement("div");
    editor.className = "rm-item-editor";
    const textarea = document.createElement("textarea");
    textarea.value = highlight.note || "";
    textarea.placeholder = t("sidebar.notePlaceholder");
    textarea.rows = 4;
    editor.appendChild(textarea);
    const row = document.createElement("div");
    row.className = "rm-item-editor-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "rm-text-button";
    cancel.textContent = t("sidebar.cancel");
    const save = document.createElement("button");
    save.type = "button";
    save.className = "rm-text-button rm-primary";
    save.textContent = t("sidebar.save");
    row.appendChild(cancel);
    row.appendChild(save);
    editor.appendChild(row);
    const commit = async () => {
      const note = textarea.value;
      this.editingId = null;
      await this.plugin.updateHighlight(source, highlight.id, { note });
      await this.refresh();
    };
    save.addEventListener("click", (event) => {
      event.stopPropagation();
      void commit();
    });
    cancel.addEventListener("click", (event) => {
      event.stopPropagation();
      this.editingId = null;
      this.renderListOnly();
    });
    textarea.addEventListener("click", (event) => event.stopPropagation());
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.editingId = null;
        this.renderListOnly();
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void commit();
      }
    });
    return editor;
  }
  actionButton(icon, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-icon-button";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
    (0, import_obsidian6.setIcon)(button, icon);
    return button;
  }
  emptyState(text) {
    const empty = document.createElement("div");
    empty.className = "rm-empty";
    const icon = document.createElement("div");
    icon.className = "rm-empty-icon";
    (0, import_obsidian6.setIcon)(icon, "highlighter");
    empty.appendChild(icon);
    const message = document.createElement("p");
    message.textContent = text;
    empty.appendChild(message);
    return empty;
  }
  toggleSelectMode() {
    this.selectMode = !this.selectMode;
    if (!this.selectMode) this.selected.clear();
    void this.refresh();
  }
  toggleSelected(id, source) {
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.set(id, source);
    const item = this.listEl?.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (item) {
      const on = this.selected.has(id);
      item.classList.toggle("is-selected", on);
      item.querySelector(".rm-item-check")?.classList.toggle("is-on", on);
    }
    this.updateBatchBar();
  }
  setTagFilter(tag) {
    this.tagFilter = this.tagFilter === tag ? null : tag;
    this.renderFilters();
    this.renderListOnly();
  }
  batchButton(label, onClick, variant = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `rm-batch-btn${variant ? ` ${variant}` : ""}`;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }
  updateBatchBar() {
    const bar = this.batchBar;
    if (!bar) return;
    bar.empty();
    if (!this.selectMode) {
      bar.classList.add("is-hidden");
      return;
    }
    bar.classList.remove("is-hidden");
    const t = (key, vars) => this.plugin.t(key, vars);
    const info = document.createElement("span");
    info.className = "rm-batch-count";
    info.textContent = t("sidebar.batch.count", { count: this.selected.size });
    bar.appendChild(info);
    const spacer = document.createElement("span");
    spacer.className = "rm-spacer";
    bar.appendChild(spacer);
    bar.appendChild(this.batchButton(t("sidebar.batch.all"), () => this.batchSelectAll()));
    bar.appendChild(this.batchButton(t("sidebar.batch.color"), () => this.batchColorMenu(bar)));
    bar.appendChild(this.batchButton(t("sidebar.batch.copy"), () => void this.batchCopy()));
    if (this.tab === "current" && this.filePath) {
      bar.appendChild(this.batchButton(t("sidebar.batch.export"), () => void this.batchExport()));
    }
    bar.appendChild(this.batchButton(t("sidebar.batch.delete"), () => this.batchDeleteConfirm(), "rm-batch-danger"));
    bar.appendChild(this.batchButton(t("sidebar.batch.clear"), () => {
      this.selected.clear();
      this.renderListOnly();
    }));
  }
  batchSelectAll() {
    const entries = [];
    if (this.tab === "current") {
      if (this.filePath) {
        for (const highlight of this.plugin.store.highlightsFor(this.filePath) || []) {
          if (this.matches(highlight)) entries.push({ id: highlight.id, source: this.filePath });
        }
      }
    } else {
      for (const entry of this.plugin.store.getScanned()) {
        if (this.matches(entry.highlight, entry.source)) entries.push({ id: entry.highlight.id, source: entry.source });
      }
    }
    const allSelected = entries.length > 0 && entries.every((entry) => this.selected.has(entry.id));
    this.selected.clear();
    if (!allSelected) for (const entry of entries) this.selected.set(entry.id, entry.source);
    this.renderListOnly();
  }
  groupedSelection() {
    const groups = /* @__PURE__ */ new Map();
    for (const [id, source] of this.selected) {
      const set = groups.get(source);
      if (set) set.add(id);
      else groups.set(source, /* @__PURE__ */ new Set([id]));
    }
    return groups;
  }
  async batchCopy() {
    const t = (key, vars) => this.plugin.t(key, vars);
    if (!this.selected.size) {
      this.plugin.notify(t("sidebar.noSelectionHint"));
      return;
    }
    const groups = this.groupedSelection();
    const parts = [];
    for (const [source, ids] of groups) {
      const data = await this.plugin.store.load(source);
      const list = (data?.highlights || []).filter((highlight) => ids.has(highlight.id));
      if (!list.length) continue;
      if (groups.size > 1) parts.push(`## ${baseName(source)}`);
      parts.push(highlightsClipboard(list, source, true));
    }
    const ok = await copyText(parts.join("\n\n"));
    this.plugin.notify(ok ? t("notice.copied") : t("notice.failed"));
  }
  async batchExport() {
    const t = (key, vars) => this.plugin.t(key, vars);
    const path = this.filePath;
    if (!path || !this.selected.size) {
      this.plugin.notify(t("sidebar.noSelectionHint"));
      return;
    }
    const data = await this.plugin.store.load(path);
    const list = (data?.highlights || []).filter((highlight) => this.selected.has(highlight.id));
    await this.plugin.exportHighlights(path, list);
  }
  batchDeleteConfirm() {
    const t = (key, vars) => this.plugin.t(key, vars);
    if (!this.selected.size) {
      this.plugin.notify(t("sidebar.noSelectionHint"));
      return;
    }
    new ConfirmModal(
      this.app,
      t("sidebar.batch.delete"),
      t("sidebar.batch.deleteConfirm", { count: this.selected.size }),
      t("sidebar.batch.delete"),
      t("sidebar.cancel"),
      () => void this.batchDelete()
    ).open();
  }
  async batchDelete() {
    const entries = [];
    for (const [id, source] of this.selected) entries.push({ path: source, id });
    this.selected.clear();
    await this.plugin.deleteHighlights(entries);
  }
  batchColorMenu(anchor) {
    const menu = new import_obsidian6.Menu();
    for (const color of HIGHLIGHT_COLORS) {
      menu.addItem(
        (item) => item.setTitle(this.plugin.translator.colorLabel(color)).setIcon("circle").onClick(() => void this.batchColor(color))
      );
    }
    const rect = anchor.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.top });
  }
  async batchColor(color) {
    const groups = this.groupedSelection();
    this.plugin.store.beginHistoryGroup();
    try {
      for (const [source, ids] of groups) {
        const data = await this.plugin.store.load(source);
        if (!data) continue;
        const next = data.highlights.map(
          (highlight) => ids.has(highlight.id) ? { ...highlight, color, updatedAt: Date.now() } : highlight
        );
        await this.plugin.store.replaceAll(source, next);
      }
    } finally {
      this.plugin.store.endHistoryGroup();
    }
    this.selected.clear();
    await this.refresh();
  }
  scrollToItem(id) {
    const item = this.listEl?.querySelector(`[data-id="${CSS.escape(id)}"]`);
    item?.scrollIntoView({ block: "nearest" });
    flash(item);
  }
};

// src/store.ts
function emptyFile(path) {
  return { version: 1, source: normalizeNotePath(path), updatedAt: Date.now(), highlights: [] };
}
function sortHighlights(highlights) {
  return highlights.slice().sort((a, b) => {
    const left = a.anchor?.offset ?? 0;
    const right = b.anchor?.offset ?? 0;
    if (left !== right) return left - right;
    return a.createdAt - b.createdAt;
  });
}
var MarginStore = class {
  constructor(app, folder, keepDeleted, onChange) {
    this.app = app;
    this.folder = folder;
    this.keepDeleted = keepDeleted;
    this.cache = /* @__PURE__ */ new Map();
    this.loads = /* @__PURE__ */ new Map();
    this.progressCache = /* @__PURE__ */ new Map();
    this.progressKnown = /* @__PURE__ */ new Set();
    this.progressLoads = /* @__PURE__ */ new Map();
    this.progressDirty = /* @__PURE__ */ new Set();
    this.progressTimer = null;
    this.progressMigrated = null;
    this.allCache = null;
    this.recentWrites = /* @__PURE__ */ new Map();
    this.history = [];
    this.historyLimit = 60;
    this.historyTx = 0;
    this.historyTxCaptures = /* @__PURE__ */ new Map();
    this.onChange = onChange;
  }
  adapter() {
    return this.app.vault.adapter;
  }
  async ensureFolder(path) {
    const adapter = this.adapter();
    if (!await adapter.exists(path)) {
      try {
        await adapter.mkdir(path);
      } catch {
      }
    }
  }
  getCached(path) {
    return this.cache.get(normalizeNotePath(path)) ?? null;
  }
  isKnown(path) {
    return this.cache.has(normalizeNotePath(path));
  }
  highlightsFor(path) {
    const file = this.getCached(path);
    return file ? sortHighlights(file.highlights) : null;
  }
  async load(path, force = false) {
    const key = normalizeNotePath(path);
    if (!force && this.cache.has(key)) return this.cache.get(key) ?? null;
    const pending = this.loads.get(key);
    if (pending) return pending;
    const promise = (async () => {
      const target = sidecarPath(this.folder(), key);
      try {
        if (!await this.adapter().exists(target)) {
          this.cache.set(key, null);
          return null;
        }
        const content = await this.adapter().read(target);
        const parsed = JSON.parse(content);
        if (!parsed || !Array.isArray(parsed.highlights)) throw new Error("invalid sidecar");
        const normalized = {
          version: 1,
          source: normalizeNotePath(parsed.source || key),
          updatedAt: Number(parsed.updatedAt) || Date.now(),
          highlights: parsed.highlights.filter((highlight) => highlight && highlight.id && highlight.anchor).map((highlight) => ({
            ...highlight,
            color: highlight.color || "red",
            note: highlight.note || "",
            tags: normalizeTags(highlight.tags),
            pinned: Boolean(highlight.pinned)
          }))
        };
        this.cache.set(key, normalized);
        return normalized;
      } catch (error) {
        console.warn(`[Reading Margin] Could not read annotations for ${key}`, error);
        this.cache.set(key, null);
        return null;
      } finally {
        this.loads.delete(key);
      }
    })();
    this.loads.set(key, promise);
    return promise;
  }
  async save(path, data, backup = true) {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    await this.ensureFolder(this.folder());
    await this.ensureFolder(target.slice(0, target.lastIndexOf("/")));
    data.version = 1;
    data.source = key;
    data.updatedAt = Date.now();
    data.highlights = sortHighlights(data.highlights);
    this.cache.set(key, data);
    this.allCache = null;
    this.markWrite(key);
    const adapter = this.adapter();
    if (backup) {
      try {
        if (await adapter.exists(target)) {
          const previous = await adapter.read(target);
          if (previous) await adapter.write(`${target}.bak`, previous);
        }
      } catch {
      }
    }
    await adapter.write(target, JSON.stringify(data, null, 2));
    this.onChange(key);
  }
  recordHistory(path, before) {
    const key = normalizeNotePath(path);
    if (this.historyTx > 0) {
      if (!this.historyTxCaptures.has(key)) this.historyTxCaptures.set(key, before);
      return;
    }
    this.pushHistory([{ path: key, before }]);
  }
  /** Coalesces every mutation until endHistoryGroup into a single undo step. */
  beginHistoryGroup() {
    if (this.historyTx === 0) this.historyTxCaptures.clear();
    this.historyTx++;
  }
  endHistoryGroup() {
    if (this.historyTx === 0) return;
    this.historyTx--;
    if (this.historyTx > 0) return;
    if (this.historyTxCaptures.size) {
      this.pushHistory(Array.from(this.historyTxCaptures, ([path, before]) => ({ path, before })));
    }
    this.historyTxCaptures.clear();
  }
  pushHistory(changes) {
    this.history.push({ changes });
    if (this.history.length > this.historyLimit) this.history.shift();
  }
  canUndo() {
    return this.history.length > 0;
  }
  /** Restores the most recent change (one or more notes). Returns the touched paths. */
  async undo() {
    const entry = this.history.pop();
    if (!entry) return [];
    for (const change of entry.changes) await this.restoreRaw(change.path, change.before);
    for (const change of entry.changes) this.onChange(change.path);
    return entry.changes.map((change) => change.path);
  }
  async restoreRaw(path, highlights) {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    const adapter = this.adapter();
    this.allCache = null;
    this.markWrite(key);
    if (!highlights.length) {
      try {
        if (await adapter.exists(target)) await adapter.remove(target);
      } catch (error) {
        console.warn("[Reading Margin] Could not undo removal", error);
      }
      this.cache.set(key, null);
      return;
    }
    const file = { version: 1, source: key, updatedAt: Date.now(), highlights: sortHighlights(highlights) };
    this.cache.set(key, file);
    await this.ensureFolder(this.folder());
    await this.ensureFolder(target.slice(0, target.lastIndexOf("/")));
    await adapter.write(target, JSON.stringify(file, null, 2));
  }
  async add(path, highlight) {
    const file = await this.load(path) || emptyFile(path);
    const before = file.highlights.slice();
    file.highlights.push(highlight);
    this.recordHistory(path, before);
    await this.save(path, file);
  }
  /** Replaces the whole highlight list for a note (used by overlap merging). */
  async replaceAll(path, highlights) {
    const key = normalizeNotePath(path);
    const file = await this.load(path) || emptyFile(path);
    const before = file.highlights.slice();
    if (!highlights.length) {
      if (before.length) this.recordHistory(path, before);
      await this.removeSidecar(path);
      this.onChange(key);
      return;
    }
    file.highlights = highlights;
    this.recordHistory(path, before);
    await this.save(path, file);
  }
  async update(path, id, patch) {
    const file = await this.load(path);
    if (!file) return null;
    const index = file.highlights.findIndex((highlight) => highlight.id === id);
    if (index < 0) return null;
    const before = file.highlights.slice();
    const updated = { ...file.highlights[index], ...patch, updatedAt: Date.now() };
    file.highlights[index] = updated;
    this.recordHistory(path, before);
    await this.save(path, file);
    return updated;
  }
  async remove(path, id) {
    const file = await this.load(path);
    if (!file) return;
    const next = file.highlights.filter((highlight) => highlight.id !== id);
    if (next.length === file.highlights.length) return;
    const before = file.highlights.slice();
    if (!next.length) {
      this.recordHistory(path, before);
      await this.removeSidecar(path);
      this.onChange(normalizeNotePath(path));
      return;
    }
    file.highlights = next;
    this.recordHistory(path, before);
    await this.save(path, file);
  }
  async clear(path) {
    const file = await this.load(path);
    const before = file ? file.highlights.slice() : [];
    if (before.length) this.recordHistory(path, before);
    await this.removeSidecar(path);
    this.onChange(normalizeNotePath(path));
  }
  async removeSidecar(path) {
    const key = normalizeNotePath(path);
    const target = sidecarPath(this.folder(), key);
    const adapter = this.adapter();
    try {
      if (await adapter.exists(target)) {
        if (this.keepDeleted()) {
          await this.ensureFolder(`${this.folder()}/trash`);
          await adapter.rename(target, trashPath(this.folder(), key));
        } else {
          await adapter.remove(target);
        }
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not remove sidecar", error);
    }
    this.cache.delete(key);
    this.allCache = null;
    this.markWrite(key);
  }
  async handleRename(file, oldPath) {
    const oldKey = normalizeNotePath(oldPath);
    const newKey = normalizeNotePath(file.path);
    if (oldKey === newKey) return;
    await this.ensureProgressMigrated();
    const adapter = this.adapter();
    const oldSidecar = sidecarPath(this.folder(), oldKey);
    const newSidecar = sidecarPath(this.folder(), newKey);
    try {
      if (await adapter.exists(oldSidecar)) {
        await this.ensureFolder(newSidecar.slice(0, newSidecar.lastIndexOf("/")));
        await adapter.rename(oldSidecar, newSidecar);
        const loaded = this.cache.get(oldKey);
        this.cache.delete(oldKey);
        if (loaded) {
          loaded.source = newKey;
          this.cache.set(newKey, loaded);
          await this.save(newKey, loaded, false);
        }
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not move annotations after rename", error);
    }
    await this.renameProgress(oldKey, newKey);
    this.allCache = null;
  }
  async handleDelete(path) {
    await this.removeSidecar(path);
    await this.removeProgress(normalizeNotePath(path));
  }
  /**
   * Moves every file under `from` into `to` (used to leave the legacy hidden
   * `.reading-margin` folder, which Obsidian Sync never uploads). Existing
   * target files are kept; missing ones are renamed across.
   */
  async migrateFolder(from, to) {
    const adapter = this.adapter();
    const source = normalizeFolder(from, ".reading-margin");
    const target = normalizeFolder(to, "reading-margin");
    if (source === target) return false;
    try {
      if (!await adapter.exists(source)) return false;
    } catch {
      return false;
    }
    let moved = false;
    const walk = async (folder) => {
      const listing = await adapter.list(folder);
      for (const file of listing.files || []) {
        const rel = file.slice(source.length + 1);
        const dest = `${target}/${rel}`;
        const slash = dest.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(dest.slice(0, slash));
        try {
          if (!await adapter.exists(dest)) {
            await adapter.rename(file, dest);
            moved = true;
          }
        } catch (error) {
          console.warn(`[Reading Margin] Could not move ${file}`, error);
        }
      }
      for (const child of listing.folders || []) await walk(child);
    };
    try {
      await walk(source);
    } catch (error) {
      console.warn("[Reading Margin] Could not migrate annotation folder", error);
    }
    if (moved) this.clearCache();
    return moved;
  }
  async scanAll(force = false) {
    if (!force && this.allCache && Date.now() - this.allCache.at < 4e3) return this.allCache.entries;
    const root = `${this.folder()}/files`;
    const adapter = this.adapter();
    const files = [];
    const walk = async (folder) => {
      if (!await adapter.exists(folder)) return;
      const listing = await adapter.list(folder);
      for (const child of listing.files || []) {
        if (child.endsWith(".json") && !child.endsWith(".bak")) files.push(child);
      }
      for (const child of listing.folders || []) await walk(child);
    };
    try {
      await walk(root);
    } catch (error) {
      console.warn("[Reading Margin] Could not scan annotation folder", error);
    }
    const entries = [];
    for (const file of files) {
      const notePath = normalizeNotePath(file.slice(root.length + 1, -".json".length));
      const data = await this.load(notePath);
      if (!data) continue;
      for (const highlight of data.highlights) entries.push({ source: notePath, highlight });
    }
    entries.sort((a, b) => b.highlight.updatedAt - a.highlight.updatedAt);
    this.allCache = { at: Date.now(), entries };
    return entries;
  }
  invalidateAll() {
    this.allCache = null;
  }
  clearCache() {
    this.cache.clear();
    this.loads.clear();
    this.allCache = null;
  }
  clearNoteCache(path) {
    this.cache.delete(normalizeNotePath(path));
    this.allCache = null;
  }
  markWrite(path) {
    const key = normalizeNotePath(path);
    this.recentWrites.set(key, Date.now());
    if (this.recentWrites.size > 300) {
      const cutoff = Date.now() - 5e3;
      for (const [entry, at] of this.recentWrites) {
        if (at < cutoff) this.recentWrites.delete(entry);
      }
    }
  }
  wasRecentlyWritten(path) {
    const at = this.recentWrites.get(normalizeNotePath(path));
    return Boolean(at && Date.now() - at < 1800);
  }
  getScanned() {
    return this.allCache?.entries || [];
  }
  // ---------- Reading position (one file per note) ----------
  /**
   * Older builds kept every note's scroll ratio in a single `progress.json`.
   * Split it into per-note files once per session, so two devices editing
   * different notes no longer overwrite each other's position.
   */
  ensureProgressMigrated() {
    if (!this.progressMigrated) {
      this.progressMigrated = this.migrateProgressFile().catch((error) => {
        console.warn("[Reading Margin] Could not migrate reading positions", error);
      });
    }
    return this.progressMigrated;
  }
  async migrateProgressFile() {
    const adapter = this.adapter();
    const legacy = progressPath(this.folder());
    try {
      if (!await adapter.exists(legacy)) return;
    } catch {
      return;
    }
    let parsed = null;
    try {
      parsed = JSON.parse(await adapter.read(legacy));
    } catch (error) {
      console.warn("[Reading Margin] Could not read legacy reading positions", error);
    }
    const notes = parsed && parsed.notes && typeof parsed.notes === "object" ? parsed.notes : {};
    await this.ensureFolder(progressFolder(this.folder()));
    for (const [notePath, record] of Object.entries(notes)) {
      if (!record || !Number.isFinite(record.ratio)) continue;
      const key = normalizeNotePath(notePath);
      const target = progressPathFor(this.folder(), key);
      try {
        if (await adapter.exists(target)) continue;
        const slash = target.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(target.slice(0, slash));
        const file = {
          version: 1,
          source: key,
          ratio: Math.max(0, Math.min(1, Number(record.ratio))),
          updatedAt: Number(record.updatedAt) || Date.now()
        };
        await adapter.write(target, JSON.stringify(file, null, 2));
        this.progressCache.set(key, { ratio: file.ratio, updatedAt: file.updatedAt });
        this.progressKnown.add(key);
      } catch (error) {
        console.warn(`[Reading Margin] Could not migrate position for ${key}`, error);
      }
    }
    try {
      await adapter.remove(legacy);
    } catch {
    }
  }
  async readPositionFile(key) {
    if (this.progressKnown.has(key)) return this.progressCache.get(key) ?? null;
    const pending = this.progressLoads.get(key);
    if (pending) return pending;
    const promise = (async () => {
      const target = progressPathFor(this.folder(), key);
      try {
        if (!await this.adapter().exists(target)) return null;
        const parsed = JSON.parse(await this.adapter().read(target));
        if (!parsed || !Number.isFinite(parsed.ratio)) return null;
        const record = {
          ratio: Math.max(0, Math.min(1, Number(parsed.ratio))),
          updatedAt: Number(parsed.updatedAt) || Date.now()
        };
        this.progressCache.set(key, record);
        return record;
      } catch (error) {
        console.warn(`[Reading Margin] Could not read reading position for ${key}`, error);
        return null;
      } finally {
        this.progressKnown.add(key);
        this.progressLoads.delete(key);
      }
    })();
    this.progressLoads.set(key, promise);
    return promise;
  }
  async position(path) {
    await this.ensureProgressMigrated();
    return this.readPositionFile(normalizeNotePath(path));
  }
  async setPosition(path, ratio) {
    if (!Number.isFinite(ratio)) return;
    await this.ensureProgressMigrated();
    const key = normalizeNotePath(path);
    this.progressCache.set(key, {
      ratio: Math.max(0, Math.min(1, ratio)),
      updatedAt: Date.now()
    });
    this.progressKnown.add(key);
    this.progressDirty.add(key);
    if (this.progressTimer != null) window.clearTimeout(this.progressTimer);
    this.progressTimer = window.setTimeout(() => {
      this.progressTimer = null;
      void this.flushProgress();
    }, 700);
  }
  async flushProgress() {
    if (this.progressTimer != null) {
      window.clearTimeout(this.progressTimer);
      this.progressTimer = null;
    }
    await this.ensureProgressMigrated();
    if (!this.progressDirty.size) return;
    const keys = [...this.progressDirty];
    this.progressDirty.clear();
    const adapter = this.adapter();
    await this.ensureFolder(progressFolder(this.folder()));
    for (const key of keys) {
      const record = this.progressCache.get(key);
      if (!record) continue;
      const target = progressPathFor(this.folder(), key);
      const slash = target.lastIndexOf("/");
      try {
        if (slash > 0) await this.ensureFolder(target.slice(0, slash));
        const file = {
          version: 1,
          source: key,
          ratio: record.ratio,
          updatedAt: record.updatedAt
        };
        await adapter.write(target, JSON.stringify(file, null, 2));
      } catch (error) {
        console.warn(`[Reading Margin] Could not save reading position for ${key}`, error);
        this.progressDirty.add(key);
      }
    }
  }
  async renameProgress(oldKey, newKey) {
    const adapter = this.adapter();
    const oldTarget = progressPathFor(this.folder(), oldKey);
    const newTarget = progressPathFor(this.folder(), newKey);
    try {
      if (await adapter.exists(oldTarget)) {
        const slash = newTarget.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(newTarget.slice(0, slash));
        await adapter.rename(oldTarget, newTarget);
      }
    } catch (error) {
      console.warn("[Reading Margin] Could not move reading position after rename", error);
    }
    const record = this.progressCache.get(oldKey);
    this.progressCache.delete(oldKey);
    this.progressKnown.delete(oldKey);
    this.progressDirty.delete(oldKey);
    if (record) {
      this.progressCache.set(newKey, record);
      this.progressKnown.add(newKey);
    }
  }
  async removeProgress(key) {
    const target = progressPathFor(this.folder(), key);
    try {
      if (await this.adapter().exists(target)) await this.adapter().remove(target);
    } catch (error) {
      console.warn("[Reading Margin] Could not remove reading position", error);
    }
    this.progressCache.delete(key);
    this.progressDirty.delete(key);
    this.progressKnown.add(key);
  }
};

// src/sidecar-path.ts
function notePathFromSidecar(folder, filePath) {
  const prefix = `${normalizeFolder(folder)}/files/`;
  const path = normalizeNotePath(filePath);
  if (!path.startsWith(prefix) || !path.endsWith(".json")) return null;
  return normalizeNotePath(path.slice(prefix.length, -".json".length));
}

// src/i18n.ts
var ZH = {
  "plugin.name": "\u9605\u8BFB\u8FB9\u6CE8",
  "color.red": "\u91CD\u70B9",
  "color.yellow": "\u7591\u95EE",
  "color.green": "\u6982\u5FF5",
  "color.blue": "\u5F15\u7528",
  "color.purple": "\u7075\u611F",
  "pill.highlight": "\u6807\u8272",
  "pill.note": "\u65C1\u6CE8",
  "pill.copy": "\u590D\u5236",
  "pill.cancel": "\u9000\u51FA",
  "pill.hint": "\u9009\u4E2D\u6587\u5B57\u540E\u70B9\u989C\u8272",
  "sidebar.title": "\u9605\u8BFB\u8FB9\u6CE8",
  "sidebar.tab.current": "\u672C\u7BC7",
  "sidebar.tab.all": "\u5168\u5E93",
  "sidebar.tab.library": "\u4E66\u5E93",
  "sidebar.library.count": "{{count}} \u7BC7",
  "sidebar.library.empty": "\u8FD8\u6CA1\u6709\u5E26\u6807\u6CE8\u7684\u7B14\u8BB0\u3002",
  "sidebar.library.meta": "{{count}} \u5904\u6807\u6CE8 \xB7 {{notes}} \u6761\u65C1\u6CE8",
  "sidebar.library.progress": "\u8BFB\u8FC7 {{percent}}%",
  "sidebar.library.lastRead": "\u6700\u8FD1 {{date}}",
  "sidebar.library.never": "\u672A\u8BFB\u8FC7",
  "sidebar.library.onlyNotes": "\u53EA\u770B\u6709\u65C1\u6CE8",
  "sidebar.library.sort.recent": "\u6700\u8FD1\u9605\u8BFB",
  "sidebar.library.sort.count": "\u6807\u6CE8\u6570",
  "sidebar.library.sort.progress": "\u8FDB\u5EA6",
  "sidebar.library.sort.title": "\u540D\u79F0",
  "sidebar.search": "\u641C\u7D22\u6807\u6CE8\u6216\u65C1\u6CE8\u2026",
  "sidebar.empty.current": "\u5728\u6B63\u6587\u91CC\u9009\u4E2D\u4E00\u6BB5\u8BDD\uFF0C\u5C31\u80FD\u6807\u8272\u6216\u5199\u65C1\u6CE8\u3002",
  "sidebar.empty.all": "\u5168\u5E93\u8FD8\u6CA1\u6709\u4EFB\u4F55\u6807\u6CE8\u3002",
  "sidebar.empty.filter": "\u6CA1\u6709\u7B26\u5408\u7B5B\u9009\u7684\u6807\u6CE8\u3002",
  "sidebar.count": "{{count}} \u6761",
  "sidebar.filter.all": "\u5168\u90E8",
  "sidebar.export": "\u5BFC\u51FA",
  "sidebar.exportHint": "\u5BFC\u51FA\u672C\u7BC7\u6807\u6CE8\u4E3A Markdown",
  "sidebar.copy": "\u590D\u5236",
  "sidebar.copyHint": "\u590D\u5236\u5F15\u7528\u4E0E\u65C1\u6CE8",
  "sidebar.delete": "\u5220\u9664",
  "sidebar.deleteConfirm": "\u518D\u70B9\u4E00\u6B21\u5220\u9664",
  "sidebar.deleteBody": "\u6807\u6CE8\u4F1A\u79FB\u5230\u6570\u636E\u6587\u4EF6\u5939\u7684 trash \u5B50\u76EE\u5F55\uFF0C\u53EF\u4ECE\u90A3\u91CC\u627E\u56DE\u3002",
  "sidebar.addNote": "\u6DFB\u52A0\u65C1\u6CE8",
  "sidebar.actions": "\u66F4\u591A\u64CD\u4F5C",
  "sidebar.edit": "\u7F16\u8F91\u65C1\u6CE8",
  "sidebar.notePlaceholder": "\u5199\u4E0B\u60F3\u6CD5\uFF0C\u6216\u7559\u7A7A\u53EA\u6807\u8272\u2026",
  "sidebar.save": "\u4FDD\u5B58",
  "sidebar.cancel": "\u53D6\u6D88",
  "sidebar.orphan": "\u539F\u6587\u5DF2\u6539\u52A8\uFF0C\u6682\u65F6\u5B9A\u4F4D\u4E0D\u5230",
  "sidebar.reanchor": "\u91CD\u65B0\u5B9A\u4F4D",
  "sidebar.openFile": "\u6253\u5F00\u7B14\u8BB0",
  "sidebar.noFile": "\u6253\u5F00\u4E00\u7BC7\u7B14\u8BB0\u540E\uFF0C\u8FD9\u91CC\u4F1A\u5217\u51FA\u5B83\u7684\u6807\u6CE8\u3002",
  "sidebar.jump": "\u8DF3\u5230\u539F\u6587",
  "sidebar.expand": "\u5C55\u5F00\u5168\u6587",
  "sidebar.collapse": "\u6536\u8D77",
  "sidebar.clear": "\u6E05\u7A7A\u672C\u7BC7",
  "sidebar.clearConfirm": "\u786E\u8BA4\u6E05\u7A7A\u672C\u7BC7\u5168\u90E8\u6807\u6CE8\uFF1F",
  "sidebar.refresh": "\u5237\u65B0",
  "sidebar.settings": "\u8BBE\u7F6E",
  "sidebar.revealData": "\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939",
  "sidebar.untitled": "\u672A\u547D\u540D",
  "sidebar.noHeading": "\u6B63\u6587",
  "notice.highlighted": "\u5DF2\u6807\u6CE8 \xB7 {{color}}",
  "notice.merged": "\u5DF2\u8986\u76D6\u5408\u5E76 {{count}} \u6BB5\u91CD\u53E0\u6807\u6CE8",
  "notice.highlightRemoved": "\u5DF2\u5220\u9664\u6807\u6CE8",
  "notice.deleted": "\u5DF2\u5220\u9664 {{count}} \u6761\u6807\u6CE8",
  "notice.deletedOne": "\u5DF2\u5220\u9664\u6807\u6CE8",
  "notice.undone": "\u5DF2\u64A4\u9500\u5220\u9664 {{count}} \u6761",
  "notice.undoneStep": "\u5DF2\u64A4\u9500\u4E0A\u4E00\u6B65",
  "notice.reanchorStart": "\u8BF7\u5728\u7B14\u8BB0\u91CC\u9009\u4E2D\u65B0\u7684\u4F4D\u7F6E\uFF08Esc \u53D6\u6D88\uFF09",
  "notice.reanchorCancel": "\u5DF2\u53D6\u6D88\u91CD\u65B0\u5B9A\u4F4D",
  "notice.reanchored": "\u5DF2\u91CD\u65B0\u5B9A\u4F4D",
  "notice.reanchorWrongNote": "\u8BF7\u5728\u540C\u4E00\u7BC7\u7B14\u8BB0\u91CC\u9009\u4E2D\u4F4D\u7F6E",
  "notice.reanchorFail": "\u91CD\u65B0\u5B9A\u4F4D\u5931\u8D25",
  "notice.nothingToUndo": "\u6CA1\u6709\u53EF\u64A4\u9500\u7684\u5220\u9664",
  "action.undo": "\u64A4\u9500",
  "notice.copied": "\u5DF2\u590D\u5236\u5230\u526A\u8D34\u677F",
  "notice.noSelection": "\u5148\u9009\u4E2D\u4E00\u6BB5\u6587\u5B57",
  "notice.noHighlights": "\u8FD9\u7BC7\u7B14\u8BB0\u8FD8\u6CA1\u6709\u6807\u6CE8",
  "notice.noPosition": "\u8FD8\u6CA1\u6709\u9605\u8BFB\u8BB0\u5F55",
  "notice.exportEmpty": "\u8FD9\u7BC7\u7B14\u8BB0\u8FD8\u6CA1\u6709\u6807\u6CE8",
  "notice.exported": "\u5DF2\u5BFC\u51FA\u5230 {{path}}",
  "notice.orphans": "{{count}} \u6761\u6807\u6CE8\u5B9A\u4F4D\u4E0D\u5230\u539F\u6587\uFF0C\u539F\u6587\u53EF\u80FD\u5DF2\u88AB\u6539\u5199",
  "notice.storage": "\u6807\u6CE8\u4FDD\u5B58\u5728 {{folder}}\uFF0CMarkdown \u539F\u6587\u672A\u88AB\u4FEE\u6539\u3002",
  "notice.storageMigrated": "\u6807\u6CE8\u6570\u636E\u5DF2\u8FC1\u79FB\u5230 {{folder}}\uFF0C\u4EE5\u4FBF Obsidian \u5B98\u65B9\u540C\u6B65\u8DE8\u8BBE\u5907\u643A\u5E26\u3002",
  "notice.hiddenStorage": "\u5F53\u524D\u6807\u6CE8\u6587\u4EF6\u5939\u4EE5\u70B9\u5F00\u5934\uFF08\u9690\u85CF\uFF09\uFF0CObsidian \u5B98\u65B9\u540C\u6B65\u4E0D\u4F1A\u540C\u6B65\u5B83\uFF1B\u8BF7\u6539\u7528\u53EF\u89C1\u6587\u4EF6\u5939\u3002",
  "notice.dataPathCopied": "\u6570\u636E\u6587\u4EF6\u5939\u8DEF\u5F84\u5DF2\u590D\u5236",
  "notice.failed": "\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u5F00\u53D1\u8005\u63A7\u5236\u53F0",
  "popover.title": "\u65C1\u6CE8",
  "popover.placeholder": "\u5199\u70B9\u60F3\u6CD5\u2026",
  "popover.tags": "\u6807\u7B7E",
  "popover.tagsPlaceholder": "\u7528\u9017\u53F7\u5206\u9694\uFF0C\u5982\uFF1A\u8BBA\u8BC1, \u5F85\u590D\u4E60",
  "popover.saved": "\u5DF2\u4FDD\u5B58",
  "popover.delete": "\u5220\u9664",
  "popover.deleteConfirm": "\u786E\u8BA4\u5220\u9664",
  "popover.copyQuote": "\u590D\u5236\u5F15\u7528",
  "popover.created": "\u6807\u6CE8\u4E8E {{date}}",
  "export.title": "{{name}} \xB7 \u6807\u6CE8",
  "export.source": "\u6765\u6E90",
  "export.count": "{{count}} \u6761\u6807\u6CE8",
  "export.note": "\u65C1\u6CE8",
  "export.openInApp": "\u2197 \u56DE\u5230\u539F\u6587",
  "export.empty": "\uFF08\u65E0\u65C1\u6CE8\uFF09",
  "cmd.highlight": "\u6807\u8272\uFF1A\u9ED8\u8BA4\u989C\u8272",
  "cmd.red": "\u6807\u7EA2\uFF08\u91CD\u70B9\uFF09",
  "cmd.yellow": "\u6807\u9EC4\uFF08\u7591\u95EE\uFF09",
  "cmd.green": "\u6807\u7EFF\uFF08\u6982\u5FF5\uFF09",
  "cmd.blue": "\u6807\u84DD\uFF08\u5F15\u7528\uFF09",
  "cmd.purple": "\u6807\u7D2B\uFF08\u7075\u611F\uFF09",
  "cmd.sidebar": "\u6253\u5F00\u9605\u8BFB\u8FB9\u6CE8\u9762\u677F",
  "cmd.next": "\u8DF3\u5230\u4E0B\u4E00\u6761\u6807\u6CE8",
  "cmd.prev": "\u8DF3\u5230\u4E0A\u4E00\u6761\u6807\u6CE8",
  "cmd.export": "\u5BFC\u51FA\u672C\u7BC7\u6807\u6CE8",
  "cmd.copy": "\u590D\u5236\u672C\u7BC7\u6807\u6CE8",
  "cmd.clear": "\u6E05\u7A7A\u672C\u7BC7\u6807\u6CE8",
  "cmd.undoDelete": "\u64A4\u9500\u5220\u9664\u6807\u6CE8",
  "cmd.undo": "\u64A4\u9500\u4E0A\u4E00\u6B65",
  "cmd.position": "\u56DE\u5230\u4E0A\u6B21\u9605\u8BFB\u4F4D\u7F6E",
  "settings.tab": "\u9605\u8BFB\u8FB9\u6CE8",
  "settings.appearance": "\u5916\u89C2",
  "settings.defaultColor": "\u9ED8\u8BA4\u989C\u8272",
  "settings.defaultColorDesc": "\u9009\u4E2D\u6587\u5B57\u540E\u76F4\u63A5\u6309\u5FEB\u6377\u952E\u65F6\u4F7F\u7528\u7684\u989C\u8272\u3002",
  "settings.colors": "\u989C\u8272",
  "settings.colorsDesc": "\u4E94\u79CD\u6807\u6CE8\u8272\u7684\u663E\u793A\u989C\u8272\uFF0C\u6DF1\u6D45\u7531\u4E0B\u9762\u7684\u900F\u660E\u5EA6\u51B3\u5B9A\u3002",
  "settings.opacity": "\u586B\u5145\u6D53\u5EA6",
  "settings.opacityDesc": "\u80CC\u666F\u8272\u7684\u4E0D\u900F\u660E\u5EA6\u3002",
  "settings.style": "\u6807\u6CE8\u6837\u5F0F",
  "settings.styleBackground": "\u80CC\u666F\u8272",
  "settings.styleUnderline": "\u4E0B\u5212\u7EBF",
  "settings.interaction": "\u4EA4\u4E92",
  "settings.toolbar": "\u9009\u4E2D\u6587\u5B57\u65F6\u663E\u793A\u6D6E\u52A8\u5DE5\u5177\u6761",
  "settings.toolbarDesc": "\u5173\u95ED\u540E\u4ECD\u53EF\u7528\u547D\u4EE4\u6216\u5FEB\u6377\u952E\u6807\u8272\u3002",
  "settings.toolbarLayout": "\u5DE5\u5177\u6761\u6392\u5217",
  "settings.toolbarHorizontal": "\u6A2A\u5411",
  "settings.toolbarVertical": "\u7AD6\u5411",
  "settings.autoSidebar": "\u65B0\u5EFA\u6807\u6CE8\u540E\u6253\u5F00\u4FA7\u680F",
  "settings.position": "\u8BB0\u4F4F\u9605\u8BFB\u4F4D\u7F6E",
  "settings.positionDesc": "\u91CD\u65B0\u6253\u5F00\u957F\u6587\u65F6\u56DE\u5230\u4E0A\u6B21\u8BFB\u5230\u7684\u5730\u65B9\u3002",
  "settings.continuous": "\u8FDE\u7EED\u6807\u6CE8",
  "settings.continuousDesc": "\u5F00\u542F\u540E\uFF0C\u9009\u4E2D\u6587\u5B57\u4F1A\u76F4\u63A5\u7528\u6700\u8FD1\u4E00\u6B21\u989C\u8272\u6807\u6CE8\uFF0C\u9002\u5408\u8FDE\u7EED\u5212\u91CD\u70B9\uFF1B\u9ED8\u8BA4\u5173\u95ED\uFF0C\u907F\u514D\u8BEF\u6807\u3002",
  "settings.density": "\u4FA7\u680F\u5BC6\u5EA6",
  "settings.densityComfortable": "\u8212\u9002",
  "settings.densityCompact": "\u7D27\u51D1",
  "settings.fontSize": "\u4FA7\u680F\u5B57\u53F7",
  "settings.fontSmall": "\u5C0F",
  "settings.fontNormal": "\u6807\u51C6",
  "settings.fontLarge": "\u5927",
  "settings.storage": "\u5B58\u50A8",
  "settings.storageFolder": "\u6807\u6CE8\u6570\u636E\u6587\u4EF6\u5939",
  "settings.storageFolderDesc": "\u6807\u6CE8\u4FDD\u5B58\u5728\u5E93\u5185\u7684\u72EC\u7ACB JSON \u6587\u4EF6\u91CC\uFF0C\u4E0D\u4F1A\u5199\u8FDB Markdown \u539F\u6587\u3002\u5EFA\u8BAE\u968F\u5E93\u4E00\u8D77\u540C\u6B65\u3002",
  "settings.exportFolder": "\u5BFC\u51FA\u6587\u4EF6\u5939",
  "settings.exportFolderDesc": "\u5BFC\u51FA\u8BFB\u4E66\u7B14\u8BB0\u65F6\u65B0\u5EFA Markdown \u7684\u76EE\u5F55\u3002",
  "settings.includeNote": "\u5BFC\u51FA\u65F6\u5305\u542B\u65C1\u6CE8",
  "settings.openExport": "\u5BFC\u51FA\u540E\u6253\u5F00\u65B0\u7B14\u8BB0",
  "settings.keepDeleted": "\u5220\u9664\u7B14\u8BB0\u65F6\u4FDD\u7559\u6807\u6CE8",
  "settings.keepDeletedDesc": "\u628A\u5BF9\u5E94\u7684\u6807\u6CE8\u6587\u4EF6\u79FB\u5230\u6570\u636E\u6587\u4EF6\u5939\u7684 trash \u5B50\u76EE\u5F55\uFF0C\u800C\u4E0D\u662F\u76F4\u63A5\u5220\u9664\u3002",
  "settings.language": "\u754C\u9762\u8BED\u8A00",
  "settings.languageAuto": "\u8DDF\u968F Obsidian",
  "settings.languageZh": "\u4E2D\u6587",
  "settings.languageEn": "English",
  "settings.data": "\u6570\u636E",
  "settings.copyPath": "\u590D\u5236\u8DEF\u5F84",
  "settings.copyPathDesc": "\u7528\u4E8E\u5907\u4EFD\u6216\u52A0\u5165\u540C\u6B65\u767D\u540D\u5355\u3002",
  "settings.privacy": "\u6240\u6709\u6807\u6CE8\u53EA\u5B58\u5728\u4E8E\u672C\u5730\u5E93\u4E2D\uFF0C\u4E0D\u4E0A\u4F20\u4EFB\u4F55\u670D\u52A1\u5668\u3002",
  "settings.about": "\u5173\u4E8E",
  "settings.aboutDesc": "\u9605\u8BFB\u8FB9\u6CE8\u628A\u6807\u8272\u548C\u65C1\u6CE8\u653E\u5728\u5E93\u5185\u7684\u72EC\u7ACB\u6570\u636E\u6587\u4EF6\u91CC\uFF0C\u539F\u6587\u59CB\u7EC8\u662F\u666E\u901A Markdown\u3002\u624B\u673A\u7AEF\u540C\u6837\u53EF\u7528\uFF1A\u9009\u4E2D\u6587\u5B57\u540E\u70B9\u5DE5\u5177\u6761\uFF0C\u6216\u628A\u6807\u8272\u547D\u4EE4\u653E\u8FDB\u79FB\u52A8\u7AEF\u5DE5\u5177\u680F\u3002",
  "sidebar.countWithNotes": "{{count}} \u6761 \xB7 {{notes}} \u65C1\u6CE8",
  "sidebar.filter.notes": "\u6709\u65C1\u6CE8",
  "sidebar.filter.orphan": "\u5931\u6548",
  "sidebar.sort.position": "\u6309\u539F\u6587\u987A\u5E8F",
  "sidebar.sort.newest": "\u6700\u65B0\u5728\u5148",
  "sidebar.sort.oldest": "\u6700\u65E9\u5728\u5148",
  "sidebar.hideMarks": "\u9690\u85CF\u6B63\u6587\u6807\u6CE8",
  "sidebar.showMarks": "\u663E\u793A\u6B63\u6587\u6807\u6CE8",
  "sidebar.more": "\u66F4\u591A\u64CD\u4F5C",
  "sidebar.loadMore": "\u663E\u793A\u66F4\u591A\uFF08\u5269 {{count}} \u6761\uFF09",
  "sidebar.pin": "\u7F6E\u9876",
  "sidebar.unpin": "\u53D6\u6D88\u7F6E\u9876",
  "sidebar.pinned": "\u5DF2\u7F6E\u9876",
  "sidebar.focusMode": "\u8FDB\u5165\u4E13\u6CE8\u6A21\u5F0F",
  "sidebar.exitFocusMode": "\u9000\u51FA\u4E13\u6CE8\u6A21\u5F0F",
  "sidebar.selectMode": "\u591A\u9009",
  "sidebar.exitSelect": "\u9000\u51FA\u591A\u9009",
  "sidebar.batch.count": "\u5DF2\u9009 {{count}} \u6761",
  "sidebar.batch.all": "\u5168\u9009",
  "sidebar.batch.copy": "\u590D\u5236",
  "sidebar.batch.export": "\u5BFC\u51FA",
  "sidebar.batch.delete": "\u5220\u9664",
  "sidebar.batch.color": "\u6539\u8272",
  "sidebar.batch.clear": "\u6E05\u9664\u9009\u62E9",
  "sidebar.batch.deleteConfirm": "\u5220\u9664\u9009\u4E2D\u7684 {{count}} \u6761\u6807\u6CE8\uFF1F\u4F1A\u79FB\u5230 trash\uFF0C\u53EF\u4ECE\u90A3\u91CC\u627E\u56DE\u3002",
  "sidebar.tagFilter": "\u6807\u7B7E",
  "sidebar.noSelectionHint": "\u5148\u9009\u62E9\u6807\u6CE8",
  "cmd.toggleMarks": "\u663E\u793A/\u9690\u85CF\u6B63\u6587\u6807\u6CE8",
  "cmd.focus": "\u4E13\u6CE8\u6A21\u5F0F\uFF1A\u53EA\u7A81\u51FA\u6807\u6CE8"
};
var EN = {
  "plugin.name": "Reading Margin",
  "color.red": "Key",
  "color.yellow": "Question",
  "color.green": "Concept",
  "color.blue": "Quote",
  "color.purple": "Idea",
  "pill.highlight": "Highlight",
  "pill.note": "Note",
  "pill.copy": "Copy",
  "pill.cancel": "Close",
  "pill.hint": "Select text, then pick a color",
  "sidebar.title": "Reading Margin",
  "sidebar.tab.current": "This note",
  "sidebar.tab.all": "All notes",
  "sidebar.tab.library": "Library",
  "sidebar.library.count": "{{count}} notes",
  "sidebar.library.empty": "No annotated notes yet.",
  "sidebar.library.meta": "{{count}} highlights \xB7 {{notes}} notes",
  "sidebar.library.progress": "{{percent}}% read",
  "sidebar.library.lastRead": "Last {{date}}",
  "sidebar.library.never": "Not read",
  "sidebar.library.onlyNotes": "With notes",
  "sidebar.library.sort.recent": "Recent",
  "sidebar.library.sort.count": "Highlights",
  "sidebar.library.sort.progress": "Progress",
  "sidebar.library.sort.title": "Title",
  "sidebar.search": "Search passages or notes\u2026",
  "sidebar.empty.current": "Select a passage in the note to highlight it or add a margin note.",
  "sidebar.empty.all": "No highlights yet.",
  "sidebar.empty.filter": "Nothing matches this filter.",
  "sidebar.count": "{{count}}",
  "sidebar.filter.all": "All",
  "sidebar.export": "Export",
  "sidebar.exportHint": "Export this note's highlights as Markdown",
  "sidebar.copy": "Copy",
  "sidebar.copyHint": "Copy quotes and notes",
  "sidebar.delete": "Delete",
  "sidebar.deleteConfirm": "Click again to delete",
  "sidebar.deleteBody": "The annotation moves to the trash folder inside the data directory; it can be recovered there.",
  "sidebar.addNote": "Add note",
  "sidebar.actions": "More actions",
  "sidebar.edit": "Edit note",
  "sidebar.notePlaceholder": "Write a thought, or leave empty for a plain highlight\u2026",
  "sidebar.save": "Save",
  "sidebar.cancel": "Cancel",
  "sidebar.orphan": "The source changed; this passage cannot be located",
  "sidebar.reanchor": "Re-anchor",
  "sidebar.openFile": "Open note",
  "sidebar.noFile": "Open a note to see its highlights here.",
  "sidebar.jump": "Jump to passage",
  "sidebar.expand": "Show more",
  "sidebar.collapse": "Show less",
  "sidebar.clear": "Clear this note",
  "sidebar.clearConfirm": "Remove every highlight in this note?",
  "sidebar.refresh": "Refresh",
  "sidebar.settings": "Settings",
  "sidebar.revealData": "Open data folder",
  "sidebar.untitled": "Untitled",
  "sidebar.noHeading": "Body",
  "notice.highlighted": "Highlighted \xB7 {{color}}",
  "notice.merged": "Merged {{count}} overlapping highlight(s)",
  "notice.highlightRemoved": "Highlight deleted",
  "notice.deleted": "Deleted {{count}} highlights",
  "notice.deletedOne": "Highlight deleted",
  "notice.undone": "Restored {{count}} highlight(s)",
  "notice.undoneStep": "Undid the last change",
  "notice.reanchorStart": "Select the new passage in the note (Esc to cancel)",
  "notice.reanchorCancel": "Re-anchor cancelled",
  "notice.reanchored": "Re-anchored",
  "notice.reanchorWrongNote": "Select a passage in the same note",
  "notice.reanchorFail": "Could not re-anchor",
  "notice.nothingToUndo": "Nothing to undo",
  "action.undo": "Undo",
  "notice.copied": "Copied to clipboard",
  "notice.noSelection": "Select some text first",
  "notice.noHighlights": "This note has no highlights yet",
  "notice.noPosition": "No reading position saved yet",
  "notice.exportEmpty": "This note has no highlights yet",
  "notice.exported": "Exported to {{path}}",
  "notice.orphans": "{{count}} highlights could not be located; the source may have changed",
  "notice.storage": "Highlights live in {{folder}}. Your Markdown source is untouched.",
  "notice.storageMigrated": "Moved annotation data to {{folder}} so Obsidian Sync can carry it across devices.",
  "notice.hiddenStorage": "The annotation folder starts with a dot (hidden); Obsidian Sync will not upload it. Use a visible folder instead.",
  "notice.dataPathCopied": "Data folder path copied",
  "notice.failed": "Something went wrong; check the developer console",
  "popover.title": "Margin note",
  "popover.placeholder": "Write a thought\u2026",
  "popover.tags": "Tags",
  "popover.tagsPlaceholder": "Comma separated, e.g. argument, review",
  "popover.saved": "Saved",
  "popover.delete": "Delete",
  "popover.deleteConfirm": "Confirm delete",
  "popover.copyQuote": "Copy quote",
  "popover.created": "Highlighted {{date}}",
  "export.title": "{{name}} \xB7 Highlights",
  "export.source": "Source",
  "export.count": "{{count}} highlights",
  "export.note": "Note",
  "export.openInApp": "\u2197 Open in note",
  "export.empty": "(no note)",
  "cmd.highlight": "Highlight selection (default color)",
  "cmd.red": "Highlight red (key)",
  "cmd.yellow": "Highlight yellow (question)",
  "cmd.green": "Highlight green (concept)",
  "cmd.blue": "Highlight blue (quote)",
  "cmd.purple": "Highlight purple (idea)",
  "cmd.sidebar": "Open Reading Margin sidebar",
  "cmd.next": "Jump to next highlight",
  "cmd.prev": "Jump to previous highlight",
  "cmd.export": "Export highlights of this note",
  "cmd.copy": "Copy highlights of this note",
  "cmd.clear": "Clear highlights of this note",
  "cmd.undoDelete": "Undo last highlight deletion",
  "cmd.undo": "Undo last change",
  "cmd.position": "Return to last reading position",
  "settings.tab": "Reading Margin",
  "settings.appearance": "Appearance",
  "settings.defaultColor": "Default color",
  "settings.defaultColorDesc": "Used by the shortcut that highlights with one key press.",
  "settings.colors": "Colors",
  "settings.colorsDesc": "Display color for each type. Fill is controlled by opacity below.",
  "settings.opacity": "Fill opacity",
  "settings.opacityDesc": "Opacity of the highlight background.",
  "settings.style": "Highlight style",
  "settings.styleBackground": "Background",
  "settings.styleUnderline": "Underline",
  "settings.interaction": "Interaction",
  "settings.toolbar": "Show floating toolbar on selection",
  "settings.toolbarDesc": "You can still highlight with commands or shortcuts when this is off.",
  "settings.toolbarLayout": "Toolbar layout",
  "settings.toolbarHorizontal": "Horizontal",
  "settings.toolbarVertical": "Vertical",
  "settings.autoSidebar": "Open sidebar after a new highlight",
  "settings.position": "Remember reading position",
  "settings.positionDesc": "Return to where you stopped when reopening a long note.",
  "settings.continuous": "Continuous highlighting",
  "settings.continuousDesc": "When on, selecting text highlights it immediately with the last used colour. Off by default to avoid accidental marks.",
  "settings.density": "Sidebar density",
  "settings.densityComfortable": "Comfortable",
  "settings.densityCompact": "Compact",
  "settings.fontSize": "Sidebar font size",
  "settings.fontSmall": "Small",
  "settings.fontNormal": "Normal",
  "settings.fontLarge": "Large",
  "settings.storage": "Storage",
  "settings.storageFolder": "Annotation data folder",
  "settings.storageFolderDesc": "Annotations are separate JSON files inside the vault, never inside your Markdown. Keep this folder in sync with the vault.",
  "settings.exportFolder": "Export folder",
  "settings.exportFolderDesc": "Where exported reading notes are created.",
  "settings.includeNote": "Include notes in exports",
  "settings.openExport": "Open the exported note",
  "settings.keepDeleted": "Keep annotations when a note is deleted",
  "settings.keepDeletedDesc": "Move the matching sidecar into the trash subfolder instead of deleting it.",
  "settings.language": "Interface language",
  "settings.languageAuto": "Follow Obsidian",
  "settings.languageZh": "\u4E2D\u6587",
  "settings.languageEn": "English",
  "settings.data": "Data",
  "settings.copyPath": "Copy path",
  "settings.copyPathDesc": "For backups or sync allow-lists.",
  "settings.privacy": "Everything stays in your local vault. Nothing is uploaded.",
  "settings.about": "About",
  "settings.aboutDesc": "Reading Margin keeps highlights and margin notes in separate vault files, so your Markdown stays ordinary Markdown. On mobile, select text and use the toolbar, or add the highlight commands to the mobile toolbar.",
  "sidebar.countWithNotes": "{{count}} \xB7 {{notes}} notes",
  "sidebar.filter.notes": "Has note",
  "sidebar.filter.orphan": "Unanchored",
  "sidebar.sort.position": "Document order",
  "sidebar.sort.newest": "Newest first",
  "sidebar.sort.oldest": "Oldest first",
  "sidebar.hideMarks": "Hide highlights in text",
  "sidebar.showMarks": "Show highlights in text",
  "sidebar.more": "More actions",
  "sidebar.loadMore": "Show more ({{count}} left)",
  "sidebar.pin": "Pin to top",
  "sidebar.unpin": "Unpin",
  "sidebar.pinned": "Pinned",
  "sidebar.focusMode": "Enter focus mode",
  "sidebar.exitFocusMode": "Exit focus mode",
  "sidebar.selectMode": "Select",
  "sidebar.exitSelect": "Exit select",
  "sidebar.batch.count": "{{count}} selected",
  "sidebar.batch.all": "Select all",
  "sidebar.batch.copy": "Copy",
  "sidebar.batch.export": "Export",
  "sidebar.batch.delete": "Delete",
  "sidebar.batch.color": "Colour",
  "sidebar.batch.clear": "Clear",
  "sidebar.batch.deleteConfirm": "Delete the {{count}} selected highlights? They move to trash and can be recovered.",
  "sidebar.tagFilter": "Tag",
  "sidebar.noSelectionHint": "Select highlights first",
  "cmd.toggleMarks": "Show or hide highlights in text",
  "cmd.focus": "Focus mode: show only highlights"
};
var DICTS = { zh: ZH, en: EN };
function detectLanguage() {
  try {
    const stored = (window.localStorage.getItem("language") || "").toLowerCase();
    if (stored.startsWith("zh")) return "zh";
    if (stored.startsWith("en")) return "en";
  } catch {
  }
  return (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
}
var Translator = class {
  constructor(settings) {
    this.language = settings.language === "zh" ? "zh" : settings.language === "en" ? "en" : detectLanguage();
  }
  setSettings(settings) {
    this.language = settings.language === "zh" ? "zh" : settings.language === "en" ? "en" : detectLanguage();
  }
  get lang() {
    return this.language;
  }
  colorLabel(color) {
    return this.t(`color.${color}`);
  }
  t(key, vars) {
    const table = DICTS[this.language];
    const fallback = DICTS.en;
    let value = table[key] ?? fallback[key] ?? key;
    if (vars) {
      for (const [name, replacement] of Object.entries(vars)) {
        value = value.split(`{{${name}}}`).join(String(replacement));
      }
    }
    return value;
  }
};

// src/main.ts
function newId() {
  try {
    return crypto.randomUUID();
  } catch {
    return `hl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
function hexToRgb(hex) {
  const value = String(hex || "").trim();
  const short = value.match(/^#([0-9a-f]{3})$/i);
  if (short) {
    return {
      r: parseInt(short[1][0] + short[1][0], 16),
      g: parseInt(short[1][1] + short[1][1], 16),
      b: parseInt(short[1][2] + short[1][2], 16)
    };
  }
  const full = value.match(/^#?([0-9a-f]{6})$/i);
  if (full) {
    return {
      r: parseInt(full[1].slice(0, 2), 16),
      g: parseInt(full[1].slice(2, 4), 16),
      b: parseInt(full[1].slice(4, 6), 16)
    };
  }
  return null;
}
function rgba(hex, alpha, fallback) {
  const color = hexToRgb(hex) || hexToRgb(fallback);
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(alpha.toFixed(3))})`;
}
function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
var ReadingMarginPlugin = class extends import_obsidian7.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS, colors: { ...DEFAULT_SETTINGS.colors } };
    this.translator = new Translator(DEFAULT_SETTINGS);
    this.marksVisible = true;
    this.lastColor = "red";
    this.focusMode = false;
    this.previews = /* @__PURE__ */ new Map();
    this.orphanByPath = /* @__PURE__ */ new Map();
    this.scrollBound = /* @__PURE__ */ new WeakSet();
    this.scrollTimers = /* @__PURE__ */ new WeakMap();
    this.restored = /* @__PURE__ */ new WeakMap();
    this.lastMarkdownPath = null;
    this.reanchor = null;
  }
  t(key, vars) {
    return this.translator.t(key, vars);
  }
  colorLabel(color) {
    return this.translator.colorLabel(color);
  }
  notify(message) {
    new import_obsidian7.Notice(message, 2800);
  }
  async onload() {
    await this.loadSettings();
    const wasLegacyDefault = this.settings.storageFolder === ".reading-margin";
    if (wasLegacyDefault) this.settings.storageFolder = "reading-margin";
    this.translator = new Translator(this.settings);
    this.lastColor = this.settings.defaultColor;
    this.applyThemeVars();
    this.store = new MarginStore(
      this.app,
      () => this.settings.storageFolder,
      () => this.settings.keepDeletedNotes,
      (path) => this.onStoreChange(path)
    );
    const migrated = await this.store.migrateFolder(".reading-margin", this.settings.storageFolder);
    if (wasLegacyDefault) await this.saveSettings();
    if (migrated) this.notify(this.t("notice.storageMigrated", { folder: this.settings.storageFolder }));
    if (this.settings.storageFolder.startsWith(".")) this.notify(this.t("notice.hiddenStorage"));
    this.popover = new HighlightPopover({
      app: this.app,
      getSettings: () => this.settings,
      getLanguage: () => this.translator.lang,
      translate: (key, vars) => this.t(key, vars),
      colorLabel: (color) => this.colorLabel(color),
      updateHighlight: (path, id, patch) => this.updateHighlight(path, id, patch),
      removeHighlight: (path, id) => this.deleteHighlight(path, id),
      notify: (message) => this.notify(message)
    });
    this.selection = new SelectionToolbar({
      app: this.app,
      getSettings: () => this.settings,
      translate: (key) => this.t(key),
      colorLabel: (color) => this.colorLabel(color),
      getActiveColor: () => this.lastColor,
      createHighlightFromCapture: (capture, color, openNote) => void this.createHighlightFromCapture(capture, color, openNote),
      reanchorToCapture: (capture) => this.reanchorToCapture(capture),
      notify: (message) => this.notify(message)
    });
    this.registerView(MARGIN_SIDEBAR_VIEW, (leaf) => new MarginSidebarView(leaf, this));
    this.addRibbonIcon("highlighter", this.t("sidebar.title"), () => void this.openSidebar());
    this.addSettingTab(new MarginSettingTab(this.app, this));
    this.registerMarkdownPostProcessor((element, context) => this.onMarkdownRendered(element, context));
    this.registerEditorExtension(createLivePreviewExtension(this));
    this.registerDomEvent(document, "click", (event) => this.onDocumentClick(event));
    this.registerDomEvent(document, "keydown", (event) => {
      if (event.key === "Escape" && this.reanchor) this.cancelReanchor();
    });
    this.registerObsidianProtocolHandler("reading-margin", (params) => {
      const decode = (value) => {
        if (!value) return "";
        try {
          return decodeURIComponent(value);
        } catch {
          return value;
        }
      };
      const path = decode(params.path || params.file);
      const id = decode(params.id);
      if (path && id) void this.jumpToHighlight(path, id);
      else if (path) void this.openFile(path);
    });
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.onActiveLeafChange()));
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.onFileOpen(file)));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.onLayoutChange()));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (!(file instanceof import_obsidian7.TFile) || file.extension !== "md") return;
        void this.store.handleRename(file, oldPath).then(() => {
          this.orphanByPath.delete(oldPath);
          void this.refreshPreviews(file.path);
          this.refreshEditors(file.path);
          void this.refreshSidebar(file.path);
        });
      })
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof import_obsidian7.TFile && file.extension === "md") {
          void this.store.handleDelete(file.path).then(() => {
            this.orphanByPath.delete(file.path);
            void this.refreshSidebar(this.activeFilePath());
          });
          return;
        }
        this.onSidecarChanged(file.path);
      })
    );
    this.registerEvent(this.app.vault.on("modify", (file) => this.onSidecarChanged(file.path)));
    this.registerEvent(this.app.vault.on("create", (file) => this.onSidecarChanged(file.path)));
    this.registerCommands();
    this.app.workspace.onLayoutReady(() => {
      void this.refreshAllViews(true);
      this.onActiveLeafChange();
    });
  }
  onunload() {
    this.selection?.destroy();
    this.popover?.destroy();
    document.body.classList.remove("rm-hide-marks");
    document.body.classList.remove("rm-focus-mode");
    void this.store?.flushProgress();
  }
  toggleMarksVisible() {
    this.marksVisible = !this.marksVisible;
    document.body.classList.toggle("rm-hide-marks", !this.marksVisible);
    return this.marksVisible;
  }
  toggleFocusMode() {
    this.focusMode = !this.focusMode;
    document.body.classList.toggle("rm-focus-mode", this.focusMode);
    return this.focusMode;
  }
  openSettingsTab() {
    const setting = this.app.setting;
    if (!setting) return;
    setting.open();
    setting.openTabById(this.manifest.id);
  }
  registerCommands() {
    const add = (id, name, callback) => this.addCommand({ id: `reading-margin-${id}`, name, callback: () => void callback() });
    add("highlight", this.t("cmd.highlight"), () => this.highlightCurrentSelection(this.settings.defaultColor));
    for (const color of HIGHLIGHT_COLORS) {
      add(`highlight-${color}`, this.t(`cmd.${color}`), () => this.highlightCurrentSelection(color));
    }
    add("sidebar", this.t("cmd.sidebar"), () => this.openSidebar());
    add("next", this.t("cmd.next"), () => this.jumpRelative(1));
    add("prev", this.t("cmd.prev"), () => this.jumpRelative(-1));
    add("export", this.t("cmd.export"), () => this.exportCurrentNote());
    add("copy", this.t("cmd.copy"), () => this.copyCurrentHighlights());
    add("clear", this.t("cmd.clear"), () => this.clearCurrentNote());
    add("undo-delete", this.t("cmd.undo"), () => this.undoDelete());
    add("position", this.t("cmd.position"), () => this.returnToPosition());
    add("toggle-marks", this.t("cmd.toggleMarks"), () => {
      this.toggleMarksVisible();
    });
    add("focus", this.t("cmd.focus"), () => {
      this.toggleFocusMode();
    });
  }
  // ---------- Settings & theme ----------
  async loadSettings() {
    const data = await this.loadData();
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...data || {},
      colors: { ...DEFAULT_SETTINGS.colors, ...data && data.colors || {} }
    };
  }
  async saveSettings() {
    await this.saveData(this.settings);
    this.translator.setSettings(this.settings);
  }
  applyThemeVars() {
    const body = document.body;
    body.classList.add("rm-enabled");
    body.classList.toggle("rm-style-underline", this.settings.style === "underline");
    const alpha = Math.max(0.05, Math.min(0.9, this.settings.fillOpacity));
    body.style.setProperty("--rm-opacity", `${Math.round(alpha * 100)}%`);
    for (const color of HIGHLIGHT_COLORS) {
      const value = this.settings.colors[color] || DEFAULT_SETTINGS.colors[color];
      body.style.setProperty(`--rm-${color}`, value);
      body.style.setProperty(`--rm-${color}-fill`, rgba(value, alpha, DEFAULT_SETTINGS.colors[color]));
      body.style.setProperty(
        `--rm-${color}-fill-strong`,
        rgba(value, Math.min(1, alpha + 0.25), DEFAULT_SETTINGS.colors[color])
      );
    }
  }
  activeFilePath() {
    const view = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (view?.file?.path) this.lastMarkdownPath = view.file.path;
    return this.lastMarkdownPath;
  }
  // ---------- Reading view rendering ----------
  onMarkdownRendered(element, context) {
    const preview = element.closest(".markdown-preview-view");
    if (!preview) return;
    this.schedulePreview(preview, context.sourcePath);
  }
  schedulePreview(preview, path) {
    const state = this.ensurePreviewState(preview, path);
    state.path = path;
    if (state.timer != null) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => {
      state.timer = null;
      void this.renderPreview(preview, path);
    }, 30);
  }
  ensurePreviewState(preview, path) {
    let state = this.previews.get(preview);
    if (!state) {
      state = { path, timer: null, orphans: /* @__PURE__ */ new Set(), orphanTimer: null, token: 0 };
      this.previews.set(preview, state);
    }
    if (!this.scrollBound.has(preview)) {
      this.scrollBound.add(preview);
      preview.addEventListener("scroll", () => this.onPreviewScroll(preview), { passive: true });
    }
    return state;
  }
  async renderPreview(preview, path) {
    if (!preview.isConnected) {
      this.previews.delete(preview);
      return;
    }
    const state = this.ensurePreviewState(preview, path);
    state.path = path;
    const token = ++state.token;
    let highlights = this.store.highlightsFor(path);
    if (highlights === null) {
      if (!this.store.isKnown(path)) {
        const data = await this.store.load(path);
        if (token !== state.token || !preview.isConnected) return;
        highlights = data ? data.highlights : [];
      } else {
        highlights = [];
      }
    }
    if (token !== state.token || !preview.isConnected) return;
    const result = renderReadingHighlights(preview, highlights);
    if (result.index.docText.trim().length === 0) return;
    state.orphans = new Set(result.orphans);
    const next = state.orphans;
    const applyOrphans = () => {
      if (token !== state.token) return;
      const previous = this.orphanByPath.get(path) || /* @__PURE__ */ new Set();
      const changed = previous.size !== next.size || Array.from(next).some((id) => !previous.has(id));
      if (!next.size) this.orphanByPath.delete(path);
      else this.orphanByPath.set(path, next);
      if (changed) void this.getSidebarView()?.refresh();
    };
    if (state.orphanTimer != null) {
      window.clearTimeout(state.orphanTimer);
      state.orphanTimer = null;
    }
    if (!next.size) {
      applyOrphans();
    } else {
      state.orphanTimer = window.setTimeout(() => {
        state.orphanTimer = null;
        applyOrphans();
      }, 600);
    }
  }
  async refreshPreviews(path) {
    for (const [preview, state] of Array.from(this.previews.entries())) {
      if (!preview.isConnected) {
        this.previews.delete(preview);
        continue;
      }
      if (path && state.path !== path) continue;
      await this.renderPreview(preview, state.path);
    }
  }
  onLayoutChange() {
    void this.refreshVisiblePreviews();
  }
  async refreshVisiblePreviews() {
    const seen = /* @__PURE__ */ new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof import_obsidian7.MarkdownView) || !view.file) return;
      const preview = view.containerEl.querySelector(".markdown-preview-view");
      if (!preview) return;
      seen.add(preview);
      this.schedulePreview(preview, view.file.path);
      if (this.settings.rememberPosition && view.getMode() === "preview") this.restorePosition(preview, view.file.path);
    });
    for (const preview of Array.from(this.previews.keys())) {
      if (!seen.has(preview) && !preview.isConnected) this.previews.delete(preview);
    }
  }
  async refreshAllViews(force = false) {
    if (force) this.store.invalidateAll();
    this.applyThemeVars();
    await this.refreshPreviews();
    this.refreshEditors();
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }
  refreshEditors(path) {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof import_obsidian7.MarkdownView) || !view.file) return;
      if (path && view.file.path !== path) return;
      const cm = view.editor.cm;
      if (cm) {
        try {
          cm.dispatch({ effects: liveRefreshEffect.of(void 0) });
        } catch {
        }
      }
    });
  }
  onStoreChange(path) {
    if (path) {
      this.orphanByPath.delete(path);
      void this.refreshPreviews(path);
      this.refreshEditors(path);
    } else {
      void this.refreshPreviews();
      this.refreshEditors();
    }
    void this.refreshSidebar(path);
  }
  /** A sidecar changed outside this instance (sync, external editor, another window). */
  onSidecarChanged(filePath) {
    const notePath = notePathFromSidecar(this.settings.storageFolder, filePath);
    if (!notePath) return;
    if (this.store.wasRecentlyWritten(notePath)) return;
    this.store.clearNoteCache(notePath);
    this.orphanByPath.delete(notePath);
    void this.refreshPreviews(notePath);
    this.refreshEditors(notePath);
    void this.refreshSidebar(notePath);
  }
  resetStore() {
    this.store.clearCache();
    this.orphanByPath.clear();
    void this.refreshAllViews(true);
    void this.getSidebarView()?.refresh();
  }
  onDocumentClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const mark = target.closest(".rm-hl[data-rm-id]");
    if (!mark) return;
    if (mark.closest(".cm-editor")) return;
    if (mark.closest(".rm-ui")) return;
    const preview = mark.closest(".markdown-preview-view");
    if (!preview) return;
    const state = this.previews.get(preview);
    const path = state?.path || this.activeFilePath();
    const id = mark.dataset.rmId;
    if (!path || !id) return;
    void this.openPopoverById(path, id, mark);
    const sidebar = this.getSidebarView();
    if (sidebar) {
      sidebar.setFilePath(path);
      window.setTimeout(() => sidebar.scrollToItem(id), 220);
    }
  }
  async openPopoverById(path, id, anchor) {
    const data = await this.store.load(path);
    const highlight = data?.highlights.find((item) => item.id === id);
    if (!highlight) return;
    this.popover.open(path, highlight, anchor);
  }
  // ---------- Live preview host ----------
  highlightsFor(path) {
    return this.store.highlightsFor(path);
  }
  requestHighlights(path) {
    if (this.store.isKnown(path)) return;
    void this.store.load(path).then(() => this.refreshEditors(path));
  }
  openHighlightPopover(id, anchor) {
    const path = this.activeFilePath();
    if (!path) return;
    void this.openPopoverById(path, id, anchor);
  }
  // ---------- Creating / editing highlights ----------
  async highlightCurrentSelection(color) {
    const capture = this.selection.captureSilently();
    if (!capture) {
      this.notify(this.t("notice.noSelection"));
      return;
    }
    await this.createHighlightFromCapture(capture, color, false);
  }
  async createHighlightFromCapture(capture, color, openNote) {
    if (this.reanchorToCapture(capture)) return;
    const now = Date.now();
    this.lastColor = color;
    const incoming = {
      id: newId(),
      color,
      note: "",
      tags: [],
      createdAt: now,
      updatedAt: now,
      anchor: capture.anchor
    };
    let highlight = incoming;
    try {
      const existing = (await this.store.load(capture.file.path))?.highlights || [];
      const outcome = mergeNewHighlight(existing, incoming, capture.docText, newId);
      await this.store.replaceAll(capture.file.path, outcome.highlights);
      highlight = outcome.highlights.find((item) => item.id === incoming.id) || incoming;
      if (outcome.removedIds.length) {
        this.notify(this.t("notice.merged", { count: outcome.removedIds.length }));
      }
    } catch (error) {
      console.error("[Reading Margin] Could not save highlight", error);
      this.notify(this.t("notice.failed"));
      return;
    }
    this.notify(this.t("notice.highlighted", { color: this.colorLabel(color) }));
    if (openNote || this.settings.autoOpenSidebar) await this.openSidebar();
    if (openNote) {
      await sleep(120);
      const preview = capture.mode === "reading" ? this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView)?.containerEl.querySelector(".markdown-preview-view") : null;
      const mark = preview ? findHighlightMark(preview, highlight.id) : null;
      this.popover.open(capture.file.path, highlight, mark, capture.rect, true);
    }
  }
  /** Enters "re-anchor" mode: the next selection in `path` is moved onto `id`. */
  beginReanchor(path, id) {
    this.reanchor = { path, id };
    this.notify(this.t("notice.reanchorStart"));
  }
  cancelReanchor() {
    if (!this.reanchor) return;
    this.reanchor = null;
    this.notify(this.t("notice.reanchorCancel"));
  }
  /** Consumes a capture to move an orphaned highlight's anchor. Returns true if handled. */
  reanchorToCapture(capture) {
    const target = this.reanchor;
    if (!target) return false;
    if (capture.file.path !== target.path) {
      this.notify(this.t("notice.reanchorWrongNote"));
      return true;
    }
    this.reanchor = null;
    const path = target.path;
    const id = target.id;
    void this.store.update(path, id, { anchor: capture.anchor }).then((updated) => {
      if (!updated) {
        this.notify(this.t("notice.reanchorFail"));
        return;
      }
      this.orphanByPath.delete(path);
      this.notify(this.t("notice.reanchored"));
    });
    return true;
  }
  async updateHighlight(path, id, patch) {
    const updated = await this.store.update(path, id, patch);
    if (updated && patch.color) this.recolorMarks(path, id, patch.color);
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }
  /** Repaints existing marks of a highlight immediately so a colour change is
   *  visible in reading view / live preview without waiting for a full pass. */
  recolorMarks(path, id, color) {
    const alpha = Math.max(0.05, Math.min(0.9, this.settings.fillOpacity));
    const value = this.settings.colors[color] || DEFAULT_SETTINGS.colors[color];
    const fill = rgba(value, alpha, DEFAULT_SETTINGS.colors[color]);
    const strong = rgba(value, Math.min(1, alpha + 0.25), DEFAULT_SETTINGS.colors[color]);
    const paint = () => {
      this.app.workspace.iterateAllLeaves((leaf) => {
        const view = leaf.view;
        if (!(view instanceof import_obsidian7.MarkdownView) || view.file?.path !== path) return;
        const marks = view.containerEl.querySelectorAll(`.rm-hl[data-rm-id="${CSS.escape(id)}"]`);
        for (const mark of Array.from(marks)) {
          for (const other of HIGHLIGHT_COLORS) mark.classList.remove(`rm-c-${other}`);
          mark.classList.add(`rm-c-${color}`);
          mark.style.setProperty("--rm-c", value);
          mark.style.setProperty("--rm-c-fill", fill);
          mark.style.setProperty("--rm-c-fill-strong", strong);
        }
      });
    };
    paint();
    window.setTimeout(paint, 120);
    window.setTimeout(paint, 450);
  }
  async deleteHighlight(path, id) {
    await this.store.remove(path, id);
    this.showUndoNotice(this.t("notice.deletedOne"));
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }
  /** Deletes several highlights (sidebar batch mode) and records one undo step. */
  async deleteHighlights(entries) {
    const byPath = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const set = byPath.get(entry.path);
      if (set) set.add(entry.id);
      else byPath.set(entry.path, /* @__PURE__ */ new Set([entry.id]));
    }
    const removed = [];
    this.store.beginHistoryGroup();
    try {
      for (const [path, ids] of byPath) {
        const data = await this.store.load(path);
        if (!data) continue;
        for (const highlight of data.highlights) if (ids.has(highlight.id)) removed.push({ path, highlight });
        const next = data.highlights.filter((highlight) => !ids.has(highlight.id));
        await this.store.replaceAll(path, next);
      }
    } finally {
      this.store.endHistoryGroup();
    }
    if (removed.length) {
      this.showUndoNotice(this.t("notice.deleted", { count: removed.length }));
    } else {
      this.notify(this.t("notice.highlightRemoved"));
    }
    const sidebar = this.getSidebarView();
    if (sidebar) await sidebar.refresh();
  }
  async undoDelete() {
    const paths = await this.store.undo();
    if (!paths.length) {
      this.notify(this.t("notice.nothingToUndo"));
      return;
    }
    this.notify(this.t("notice.undoneStep"));
  }
  showUndoNotice(message) {
    const notice = new import_obsidian7.Notice(message, 8e3);
    const el2 = notice.containerEl || notice.noticeEl;
    if (!el2) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rm-undo-btn";
    button.textContent = this.t("action.undo");
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      notice.hide();
      void this.undoDelete();
    });
    el2.appendChild(button);
  }
  isOrphan(path, id) {
    return this.orphanByPath.get(path)?.has(id) || false;
  }
  hoverHighlight(path, id, on) {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (!(view instanceof import_obsidian7.MarkdownView) || view.file?.path !== path) return;
      for (const element of Array.from(view.containerEl.querySelectorAll(`[data-rm-id="${CSS.escape(id)}"]`))) {
        element.classList.toggle("rm-hover", on);
      }
    });
  }
  // ---------- Sidebar ----------
  async openSidebar() {
    const existing = this.getSidebarView();
    if (existing) {
      this.app.workspace.revealLeaf(existing.leaf);
      existing.setFilePath(this.activeFilePath());
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: MARGIN_SIDEBAR_VIEW, active: true });
    this.app.workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (view instanceof MarginSidebarView) view.setFilePath(this.activeFilePath());
  }
  getSidebarView() {
    for (const leaf of this.app.workspace.getLeavesOfType(MARGIN_SIDEBAR_VIEW)) {
      if (leaf.view instanceof MarginSidebarView) return leaf.view;
    }
    return null;
  }
  async refreshSidebar(path) {
    const sidebar = this.getSidebarView();
    if (!sidebar) return;
    sidebar.setFilePath(path);
    await sidebar.refresh();
  }
  onActiveLeafChange() {
    const path = this.activeFilePath();
    const sidebar = this.getSidebarView();
    if (sidebar) sidebar.setFilePath(path);
    this.selection?.hide();
    this.popover?.close();
    const view = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (view?.file && view.getMode() === "preview") {
      const preview = view.containerEl.querySelector(".markdown-preview-view");
      if (preview) {
        this.ensurePreviewState(preview, view.file.path);
        this.restorePosition(preview, view.file.path);
      }
    }
  }
  onFileOpen(file) {
    const path = file?.path ?? null;
    if (path) this.lastMarkdownPath = path;
    else this.lastMarkdownPath = null;
    const sidebar = this.getSidebarView();
    if (sidebar) sidebar.setFilePath(path);
    if (!path || !this.settings.rememberPosition) return;
    const view = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (!view || view.getMode() !== "preview") return;
    const preview = view.containerEl.querySelector(".markdown-preview-view");
    if (preview) {
      this.ensurePreviewState(preview, path);
      this.restorePosition(preview, path);
    }
  }
  // ---------- Reading position ----------
  onPreviewScroll(preview) {
    if (!this.settings.rememberPosition) return;
    const existing = this.scrollTimers.get(preview);
    if (existing != null) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      this.scrollTimers.delete(preview);
      const state = this.previews.get(preview);
      if (!state?.path) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max <= 0) return;
      void this.store.setPosition(state.path, preview.scrollTop / max);
    }, 600);
    this.scrollTimers.set(preview, timer);
  }
  restorePosition(preview, path) {
    if (!this.settings.rememberPosition) return;
    if (this.restored.get(preview) === path) return;
    this.restored.set(preview, path);
    const apply = async (attempt) => {
      if (!preview.isConnected) return;
      const position = await this.store.position(path);
      if (!position || position.ratio <= 0.02) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max < 200) {
        if (attempt < 3) window.setTimeout(() => {
          void apply(attempt + 1);
        }, 700);
        return;
      }
      preview.scrollTop = position.ratio * max;
      this.schedulePositionCorrection(preview, position.ratio);
    };
    window.setTimeout(() => {
      void apply(0);
    }, 500);
  }
  /**
   * Images load after the first restore, changing scrollHeight. Re-apply the
   * saved ratio when layout settles, but stop as soon as the reader scrolls.
   */
  schedulePositionCorrection(preview, ratio) {
    let done = false;
    const timers = [];
    const listeners = [];
    const cleanup = () => {
      if (done) return;
      done = true;
      for (const timer of timers) window.clearTimeout(timer);
      for (const listener of listeners) preview.removeEventListener(listener.type, listener.handler, true);
    };
    const correct = () => {
      if (done || !preview.isConnected) return;
      const max = preview.scrollHeight - preview.clientHeight;
      if (max <= 0) return;
      const want = ratio * max;
      if (Math.abs(preview.scrollTop - want) > 40) preview.scrollTop = want;
    };
    const add = (type, handler) => {
      preview.addEventListener(type, handler, true);
      listeners.push({ type, handler });
    };
    add("load", () => correct());
    add("wheel", () => cleanup());
    add("touchstart", () => cleanup());
    add("pointerdown", () => cleanup());
    timers.push(window.setTimeout(correct, 400));
    timers.push(window.setTimeout(correct, 1200));
    timers.push(window.setTimeout(cleanup, 4e3));
  }
  async returnToPosition() {
    const view = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    const preview = view?.containerEl.querySelector(".markdown-preview-view");
    if (!view?.file || !preview) {
      this.notify(this.t("notice.noPosition"));
      return;
    }
    const position = await this.store.position(view.file.path);
    if (!position) {
      this.notify(this.t("notice.noPosition"));
      return;
    }
    const max = preview.scrollHeight - preview.clientHeight;
    if (max > 0) preview.scrollTo({ top: position.ratio * max, behavior: "smooth" });
  }
  // ---------- Jumping ----------
  /**
   * Picks a markdown leaf for `path`. Clipped views (the sidebar has focus) make
   * `getActiveViewOfType` return null, so fall back to a leaf already showing the
   * note and then to the most recent leaf in the main area.
   */
  leafForFile(path) {
    if (path) {
      let found = null;
      this.app.workspace.iterateAllLeaves((leaf) => {
        if (leaf.view instanceof import_obsidian7.MarkdownView && leaf.view.file?.path === path) found = leaf;
      });
      if (found) return found;
    }
    const active = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (active) return active.leaf;
    return this.app.workspace.getMostRecentLeaf() ?? this.app.workspace.getLeaf(false);
  }
  async jumpToHighlight(path, id) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian7.TFile)) return;
    const leaf = this.leafForFile(path);
    if (!leaf) return;
    let activated = false;
    if (!(leaf.view instanceof import_obsidian7.MarkdownView) || leaf.view.file?.path !== path) {
      await leaf.openFile(file);
      activated = true;
    }
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
    if (import_obsidian7.Platform.isMobile) {
      try {
        this.app.workspace.rightSplit?.collapse?.();
      } catch {
      }
    }
    await sleep(activated ? 260 : 40);
    const view = leaf.view instanceof import_obsidian7.MarkdownView ? leaf.view : this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (!view || view.file?.path !== path) return;
    const data = await this.store.load(path);
    const highlight = data?.highlights.find((item) => item.id === id);
    if (!highlight) return;
    if (view.getMode() === "preview") {
      const preview = view.containerEl.querySelector(".markdown-preview-view");
      if (!preview) return;
      let mark = findHighlightMark(preview, id);
      for (let attempt = 0; attempt < 5 && !mark; attempt++) {
        await sleep(180);
        mark = findHighlightMark(preview, id);
        if (!mark && attempt === 1) await this.renderPreview(preview, path);
      }
      if (mark) {
        mark.scrollIntoView({ block: "center", behavior: "smooth" });
        flash(mark);
      } else if (this.isOrphan(path, id)) {
        this.notify(this.t("sidebar.orphan"));
      }
    } else {
      const raw = view.editor.getValue();
      const source = buildSourceIndex(raw);
      const norm = buildNormIndex(source.text);
      const range = findRange(norm, highlight.anchor);
      if (range) {
        const textRange = normRangeToRaw(norm, range);
        const from = textOffsetToRaw(source, textRange.from);
        const to = textOffsetToRaw(source, textRange.to);
        revealRangeInEditor(view, from, to);
      } else {
        this.notify(this.t("sidebar.orphan"));
      }
    }
    const sidebar = this.getSidebarView();
    if (sidebar) {
      sidebar.setFilePath(path);
      sidebar.scrollToItem(id);
    }
  }
  async jumpRelative(direction) {
    const path = this.activeFilePath();
    if (!path) return;
    const view = this.app.workspace.getActiveViewOfType(import_obsidian7.MarkdownView);
    if (!view) return;
    const preview = view.containerEl.querySelector(".markdown-preview-view");
    if (!preview) return;
    await this.renderPreview(preview, path);
    const marks = Array.from(preview.querySelectorAll("mark.rm-hl[data-rm-id]"));
    if (!marks.length) {
      this.notify(this.t("notice.noHighlights"));
      return;
    }
    const anchorTop = preview.getBoundingClientRect().top + 40;
    const sorted = marks.slice().sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const next = direction > 0 ? sorted.find((mark) => mark.getBoundingClientRect().top > anchorTop) : sorted.slice().reverse().find((mark) => mark.getBoundingClientRect().top < anchorTop - 20);
    if (next) {
      next.scrollIntoView({ block: "center", behavior: "smooth" });
      flash(next);
    }
  }
  async openFile(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof import_obsidian7.TFile)) return;
    const leaf = this.leafForFile(path);
    if (leaf) await leaf.openFile(file);
  }
  // ---------- Export & clipboard ----------
  async exportCurrentNote() {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    await this.exportHighlights(path, data?.highlights.slice() || []);
  }
  async exportHighlights(path, highlights) {
    if (!highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    const name = baseName(path) || this.t("sidebar.untitled");
    const labels = {
      title: (value) => this.t("export.title", { name: value }),
      source: this.t("export.source"),
      count: (value) => this.t("export.count", { count: value }),
      note: this.t("export.note"),
      color: (value) => this.colorLabel(value),
      body: this.t("sidebar.noHeading"),
      openInApp: this.t("export.openInApp")
    };
    const content = buildExportMarkdown(highlights, name, path, this.settings, labels);
    const file = await writeExportFile(this.app, this.settings.exportFolder, `${name} \u6807\u6CE8`, content);
    this.notify(this.t("notice.exported", { path: file.path }));
    if (this.settings.openExportAfterCreate) {
      const leaf = this.leafForFile(file.path);
      if (leaf) await leaf.openFile(file);
    }
  }
  async copyCurrentHighlights() {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    const highlights = data?.highlights || [];
    if (!highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    const ok = await copyText(highlightsClipboard(highlights, path, true));
    this.notify(ok ? this.t("notice.copied") : this.t("notice.failed"));
  }
  async clearCurrentNote() {
    const path = this.activeFilePath();
    if (!path) return;
    const data = await this.store.load(path);
    if (!data?.highlights.length) {
      this.notify(this.t("notice.exportEmpty"));
      return;
    }
    new ConfirmModal(
      this.app,
      this.t("sidebar.clear"),
      this.t("sidebar.clearConfirm"),
      this.t("sidebar.delete"),
      this.t("sidebar.cancel"),
      () => void this.store.clear(path).then(() => this.refreshSidebar(path))
    ).open();
  }
};
