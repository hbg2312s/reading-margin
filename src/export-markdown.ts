import { baseName } from "./paths";
import type { Highlight, MarginSettings } from "./types";

export interface ExportLabels {
  title: (name: string) => string;
  source: string;
  count: (count: number) => string;
  note: string;
  color: (key: string) => string;
  body: string;
  openInApp?: string;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function timestamp(timestampValue = Date.now()): string {
  const date = new Date(timestampValue);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function quoteLines(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

export function buildExportFrontmatter(highlights: Highlight[], sourcePath: string): string {
  const now = timestamp();
  return [
    "---",
    `source: "[[${sourcePath}]]"`,
    `highlights: ${highlights.length}`,
    `exported: ${now}`,
    "---",
  ].join("\n");
}

export function buildExportBody(
  highlights: Highlight[],
  name: string,
  sourcePath: string,
  settings: Pick<MarginSettings, "includeNoteInExport">,
  labels: ExportLabels
): string {
  const sorted = highlights.slice().sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
  const lines: string[] = [];
  lines.push(`# ${labels.title(name)}`);
  lines.push("");
  lines.push(`> ${labels.source}：[[${sourcePath}]] · ${labels.count(sorted.length)}`);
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
      lines.push(highlight.tags!.map((tag) => `#${tag}`).join(" "));
      lines.push("");
    }
    if (settings.includeNoteInExport && highlight.note.trim()) {
      lines.push(highlight.note.trim());
      lines.push("");
    }
    if (highlight.id) {
      const label = labels.openInApp || "↗";
      lines.push(`[${label}](obsidian://reading-margin?path=${encodeURIComponent(sourcePath)}&id=${encodeURIComponent(highlight.id)})`);
      lines.push("");
    }
    lines.push(`<small>${timestamp(highlight.createdAt)}</small>`);
    lines.push("");
  }

  return lines.join("\n");
}

export function buildExportMarkdown(
  highlights: Highlight[],
  name: string,
  sourcePath: string,
  settings: Pick<MarginSettings, "includeNoteInExport">,
  labels: ExportLabels
): string {
  const frontmatter = buildExportFrontmatter(highlights, sourcePath);
  const body = buildExportBody(highlights, name, sourcePath, settings, labels);
  return `${frontmatter}\n\n${body}`;
}

export function highlightsClipboard(
  highlights: Highlight[],
  sourcePath: string,
  includeNote: boolean
): string {
  const sorted = highlights.slice().sort((a, b) => (a.anchor.offset || 0) - (b.anchor.offset || 0));
  const blocks = sorted.map((highlight) => {
    const quote = highlight.anchor.quote
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const note = includeNote && highlight.note.trim() ? `\n\n${highlight.note.trim()}` : "";
    return `${quote}${note}`;
  });
  return `>[!info] ${baseName(sourcePath)}\n\n${blocks.join("\n\n")}`;
}