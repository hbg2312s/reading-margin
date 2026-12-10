import type { CompressedIndex, HighlightColor, ResolvedRange } from "./types";

export interface PaintInput {
  id: string;
  color: HighlightColor;
  from: number;
  to: number;
  updatedAt: number;
}

export interface PaintRun {
  from: number;
  to: number;
  id: string;
  color: HighlightColor;
}

export function paintRuns(inputs: PaintInput[]): PaintRun[] {
  const valid = inputs
    .filter((item) => Number.isFinite(item.from) && Number.isFinite(item.to) && item.to > item.from)
    .sort((a, b) => a.from - b.from || a.to - b.to);
  if (!valid.length) return [];

  const points = new Set<number>();
  for (const item of valid) {
    points.add(item.from);
    points.add(item.to);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const runs: PaintRun[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;

    let top: PaintInput | null = null;
    for (const item of valid) {
      if (item.from > start) break;
      if (item.to <= start) continue;
      if (!top || item.updatedAt >= top.updatedAt || (item.updatedAt === top.updatedAt && item.to > top.to)) {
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

export function normRangeToRaw(index: CompressedIndex, range: ResolvedRange): { from: number; to: number } {
  const from = index.normToRaw[Math.max(0, Math.min(range.from, index.normToRaw.length - 1))];
  const to = index.normToRaw[Math.max(0, Math.min(range.to, index.normToRaw.length - 1))];
  return { from, to: Math.max(from, to) };
}

export function runsWithin(runs: PaintRun[], from: number, to: number): PaintRun[] {
  if (to <= from) return [];
  const result: PaintRun[] = [];
  for (const run of runs) {
    if (run.to <= from) continue;
    if (run.from >= to) break;
    result.push({
      from: Math.max(run.from, from),
      to: Math.min(run.to, to),
      id: run.id,
      color: run.color,
    });
  }
  return result;
}