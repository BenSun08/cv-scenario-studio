export function compareDelay(actualMs: number, expectedMs: number) {
  return { actualMs, expectedMs, match: actualMs === expectedMs };
}
