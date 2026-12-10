import type { HeadingMark } from "./dom-text";

/** Heading path for a raw Markdown offset, ignoring headings inside code fences. */
export function headingPathFromSource(raw: string, rawOffset: number): string[] {
  const before = raw.slice(0, Math.max(0, rawOffset));
  const lines = before.split("\n");
  const stack: { level: number; text: string }[] = [];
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

export function headingPathFromMarks(headings: HeadingMark[], offset: number): string[] {
  const stack: HeadingMark[] = [];
  for (const heading of headings) {
    if (heading.start > offset) break;
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
    stack.push(heading);
  }
  return stack.map((item) => item.text).filter(Boolean).slice(-4);
}