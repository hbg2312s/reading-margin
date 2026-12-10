import type { Highlight } from "./types";

/**
 * Groundwork for multi-device sync. Two devices that edit annotations for the
 * same note produce two sidecar files; Obsidian Sync keeps only the last writer
 * at file granularity. A plain last-write-wins loses the other device's edits,
 * including deletions (which would be silently resurrected).
 *
 * The model below is a three-way merge over a *base* snapshot (the last state
 * both devices agreed on), a *local* snapshot and a *remote* snapshot:
 *
 *   - a live highlight is `present` with its `updatedAt`;
 *   - a deletion is remembered as a `tombstone` (id -> deletedAt) so it can
 *     propagate instead of being resurrected by an older copy;
 *   - a side that never saw an id is `absent` — treated as "no opinion", so it
 *     never silently drops data that the base still had.
 *
 * This module is pure logic and is intentionally NOT wired into the store yet.
 * Wiring needs a persisted base snapshot and real two-device sync verification.
 */

export interface MergeSnapshot {
  highlights: Highlight[];
  /** id -> deletion timestamp (ms). Absent when a snapshot carries no tombstones. */
  tombstones?: Record<string, number>;
}

export type MergeState =
  | { kind: "present"; highlight: Highlight }
  | { kind: "deleted"; deletedAt: number }
  | { kind: "absent" };

export interface MergeConflict {
  id: string;
  base: MergeState;
  local: MergeState;
  remote: MergeState;
  chosen: "local" | "remote";
  /** Human-readable "present vs deleted" style description. */
  reason: string;
}

export interface MergeResult {
  highlights: Highlight[];
  tombstones: Record<string, number>;
  conflicts: MergeConflict[];
}

function stateOf(snapshot: MergeSnapshot, id: string): MergeState {
  const tombstoneAt = snapshot.tombstones?.[id];
  const highlight = snapshot.highlights.find((item) => item.id === id);
  if (highlight && tombstoneAt != null) {
    // Both present (e.g. deleted then re-added): the newer action wins.
    return highlight.updatedAt >= tombstoneAt
      ? { kind: "present", highlight }
      : { kind: "deleted", deletedAt: tombstoneAt };
  }
  if (highlight) return { kind: "present", highlight };
  if (tombstoneAt != null) return { kind: "deleted", deletedAt: tombstoneAt };
  return { kind: "absent" };
}

function sameTags(a?: string[], b?: string[]): boolean {
  const left = [...(a || [])].sort();
  const right = [...(b || [])].sort();
  return left.length === right.length && left.every((tag, index) => tag === right[index]);
}

function sameContent(a: Highlight, b: Highlight): boolean {
  return (
    a.color === b.color &&
    (a.note || "") === (b.note || "") &&
    Boolean(a.pinned) === Boolean(b.pinned) &&
    sameTags(a.tags, b.tags) &&
    (a.anchor?.quote || "") === (b.anchor?.quote || "")
  );
}

function sameState(a: MergeState, b: MergeState): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "present" && b.kind === "present") {
    return a.highlight.updatedAt === b.highlight.updatedAt && sameContent(a.highlight, b.highlight);
  }
  // Both absent, or both deleted (a deletion is a deletion regardless of time).
  return true;
}

function stateTime(state: MergeState): number {
  if (state.kind === "present") return state.highlight.updatedAt;
  if (state.kind === "deleted") return state.deletedAt;
  return Number.NEGATIVE_INFINITY;
}

function describe(state: MergeState): string {
  return state.kind;
}

/** Last-write-wins tie-breaking, biased toward keeping data over deleting it. */
function pickWinner(local: MergeState, remote: MergeState): { state: MergeState; chosen: "local" | "remote" } {
  const localTime = stateTime(local);
  const remoteTime = stateTime(remote);
  if (remoteTime > localTime) return { state: remote, chosen: "remote" };
  if (localTime > remoteTime) return { state: local, chosen: "local" };
  const localPresent = local.kind === "present";
  const remotePresent = remote.kind === "present";
  if (localPresent !== remotePresent) {
    return localPresent ? { state: local, chosen: "local" } : { state: remote, chosen: "remote" };
  }
  return { state: local, chosen: "local" };
}

function collectIds(base: MergeSnapshot, local: MergeSnapshot, remote: MergeSnapshot): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  const add = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };
  for (const item of base.highlights) add(item.id);
  for (const id of Object.keys(base.tombstones || {})) add(id);
  for (const item of local.highlights) add(item.id);
  for (const id of Object.keys(local.tombstones || {})) add(id);
  for (const item of remote.highlights) add(item.id);
  for (const id of Object.keys(remote.tombstones || {})) add(id);
  return ids;
}

/**
 * Merges three snapshots. `base` is the last agreed state (common ancestor).
 * Returns the unified highlight list, the tombstone map and any conflicts that
 * were resolved by last-write-wins (callers may surface these to the user).
 */
export function mergeSnapshots(base: MergeSnapshot, local: MergeSnapshot, remote: MergeSnapshot): MergeResult {
  const highlights: Highlight[] = [];
  const tombstones: Record<string, number> = {};
  const conflicts: MergeConflict[] = [];

  for (const id of collectIds(base, local, remote)) {
    const baseState = stateOf(base, id);
    const localState = stateOf(local, id);
    const remoteState = stateOf(remote, id);

    let chosen: MergeState;
    if (sameState(localState, remoteState)) {
      chosen = localState;
    } else if (sameState(localState, baseState)) {
      chosen = remoteState; // only the remote changed
    } else if (sameState(remoteState, baseState)) {
      chosen = localState; // only the local changed
    } else {
      const winner = pickWinner(localState, remoteState);
      chosen = winner.state;
      conflicts.push({
        id,
        base: baseState,
        local: localState,
        remote: remoteState,
        chosen: winner.chosen,
        reason: `${describe(localState)} vs ${describe(remoteState)}`,
      });
    }

    // Never let two "no opinion" sides drop something the base still had.
    if (
      chosen.kind === "absent" &&
      baseState.kind === "present" &&
      localState.kind !== "deleted" &&
      remoteState.kind !== "deleted"
    ) {
      chosen = baseState;
    }

    if (chosen.kind === "present") highlights.push(chosen.highlight);
    else if (chosen.kind === "deleted") tombstones[id] = chosen.deletedAt;
  }

  return { highlights, tombstones, conflicts };
}
