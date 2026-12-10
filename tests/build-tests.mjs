import esbuild from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir("tests/.build", { recursive: true });

const modules = ["anchor", "paths", "sidecar-path", "source-index", "paint", "headings", "export-markdown", "store", "overlap", "tags", "merge", "library", "search"];
for (const name of modules) {
  await esbuild.build({
    entryPoints: [`src/${name}.ts`],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2021",
    outfile: `tests/.build/${name}.mjs`,
    logLevel: "warning",
  });
}