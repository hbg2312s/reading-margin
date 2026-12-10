export function normalizeFolder(folder: string, fallback = "reading-margin"): string {
  const value = String(folder || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return value || fallback;
}

export function normalizeNotePath(path: string): string {
  return String(path || "")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+/, "");
}

export function sidecarFolder(folder: string): string {
  return `${normalizeFolder(folder)}/files`;
}

export function sidecarPath(folder: string, notePath: string): string {
  return `${sidecarFolder(folder)}/${normalizeNotePath(notePath)}.json`;
}

export function noteFolderOf(notePath: string): string {
  const path = normalizeNotePath(notePath);
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

export function baseName(path: string): string {
  const normalized = normalizeNotePath(path);
  const name = normalized.slice(normalized.lastIndexOf("/") + 1);
  return name.replace(/\.md$/i, "");
}

export function trashFolder(folder: string): string {
  return `${normalizeFolder(folder)}/trash`;
}

export function trashPath(folder: string, notePath: string, timestamp = Date.now()): string {
  const normalized = normalizeNotePath(notePath).replace(/\//g, "__");
  return `${trashFolder(folder)}/${timestamp}-${normalized}.json`;
}

/** Legacy single-file store for every note's reading position. */
export function progressPath(folder: string): string {
  return `${normalizeFolder(folder)}/progress.json`;
}

/** Folder holding one reading-position file per note. */
export function progressFolder(folder: string): string {
  return `${normalizeFolder(folder)}/progress`;
}

/** Per-note reading-position file, mirroring the note path. */
export function progressPathFor(folder: string, notePath: string): string {
  return `${progressFolder(folder)}/${normalizeNotePath(notePath)}.json`;
}

/** Reverses {@link progressPathFor}; null when the file is not a position file. */
export function notePathFromProgress(folder: string, filePath: string): string | null {
  const prefix = `${progressFolder(folder)}/`;
  const path = normalizeNotePath(filePath);
  if (!path.startsWith(prefix) || !path.endsWith(".json")) return null;
  return normalizeNotePath(path.slice(prefix.length, -".json".length));
}

export function isMarkdownPath(path: string): boolean {
  return /\.md$/i.test(String(path || ""));
}