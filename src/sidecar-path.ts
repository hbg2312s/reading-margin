import { normalizeFolder, normalizeNotePath } from "./paths";

export function notePathFromSidecar(folder: string, filePath: string): string | null {
  const prefix = `${normalizeFolder(folder)}/files/`;
  const path = normalizeNotePath(filePath);
  if (!path.startsWith(prefix) || !path.endsWith(".json")) return null;
  return normalizeNotePath(path.slice(prefix.length, -".json".length));
}