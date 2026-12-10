/** Stable bottom-up merge sort that can stop at a shared search deadline. */
export function stableSortWithinDeadline<T>(
  values: readonly T[],
  compare: (a: T, b: T) => number,
  deadlineMs: number,
): T[] | null {
  let source = [...values];
  let target = new Array<T>(source.length);
  for (let width = 1; width < source.length; width *= 2) {
    for (let start = 0; start < source.length; start += width * 2) {
      if (performance.now() >= deadlineMs) return null;
      const middle = Math.min(start + width, source.length);
      const end = Math.min(start + width * 2, source.length);
      let left = start;
      let right = middle;
      for (let out = start; out < end; out++) {
        if (performance.now() >= deadlineMs) return null;
        if (left < middle && (right >= end || compare(source[left]!, source[right]!) <= 0)) {
          target[out] = source[left++]!;
        } else {
          target[out] = source[right++]!;
        }
      }
    }
    [source, target] = [target, source];
  }
  return source;
}
