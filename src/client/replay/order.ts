// Pure running-order sort for the live race strip (U1).
// Returns horse indices (0..n-1) sorted by position descending; ties go to lower index.

export function runningOrder(positions: readonly number[]): number[] {
  return positions
    .map((_, idx) => idx)
    .sort((a, b) => (positions[b] ?? 0) - (positions[a] ?? 0) || a - b);
}
