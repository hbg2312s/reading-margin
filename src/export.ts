import { App, TFile, normalizePath } from "obsidian";
export { buildExportMarkdown, highlightsClipboard, type ExportLabels } from "./export-markdown";

export async function writeExportFile(
  app: App,
  folder: string,
  name: string,
  content: string
): Promise<TFile> {
  const directory = normalizePath(folder || "阅读边注");
  const adapter = app.vault.adapter;
  if (!(await adapter.exists(directory))) {
    try {
      await adapter.mkdir(directory);
    } catch {
      // Concurrent creation is fine.
    }
  }
  const safe = name.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim() || "标注";
  let target = normalizePath(`${directory}/${safe}.md`);
  let counter = 2;
  while (await app.vault.adapter.exists(target)) {
    target = normalizePath(`${directory}/${safe} ${counter}.md`);
    counter++;
  }
  return app.vault.create(target, content);
}