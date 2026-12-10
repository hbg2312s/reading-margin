/** Normalizes a list of tags: trims, strips a leading "#", de-dupes, caps length. */
export function normalizeTags(input: string[] | undefined | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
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

/** Parses a comma / newline separated tag string into a normalized list. */
export function parseTags(text: string): string[] {
  return normalizeTags(String(text || "").split(/[,，\n]+/));
}

export function tagsToInput(tags: string[] | undefined | null): string {
  return normalizeTags(tags).join(", ");
}
