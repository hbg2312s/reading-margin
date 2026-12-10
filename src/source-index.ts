export interface SourceIndex {
  text: string;
  /** Range in the raw Markdown for every character in `text`. */
  map: number[];
  /** Number of stripped characters before each raw offset. */
  rawToText: number[];
}

const ALNUM = /[A-Za-z0-9\u00C0-\u024F\u4E00-\u9FFF]/;

function appendChar(text: string[], map: number[], char: string, rawIndex: number): void {
  text.push(char);
  map.push(rawIndex);
}

export function buildSourceIndex(doc: string): SourceIndex {
  const raw = String(doc || "");
  const text: string[] = [];
  const map: number[] = [];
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
      // Keep the code itself (fenced blocks are annotatable) but drop the
      // fence lines and info string. Reading view renders the same text, so
      // anchors created in either mode resolve against each other.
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
    // Block prefixes: headings, quotes, lists and task boxes.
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
          // Embedded note or image: reading view shows no inline text.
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

export function rawOffsetToText(index: SourceIndex, rawOffset: number): number {
  const offset = Math.max(0, Math.min(rawOffset, index.rawToText.length - 1));
  return index.rawToText[offset];
}

export function textOffsetToRaw(index: SourceIndex, textOffset: number): number {
  if (textOffset <= 0) return 0;
  if (textOffset >= index.text.length) return index.map.length ? index.map[index.map.length - 1] + 1 : 0;
  return index.map[Math.min(textOffset, index.map.length - 1)];
}