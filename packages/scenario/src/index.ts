export function compareDelay(actualMs: number, expectedMs: number) {
  return { actualMs, expectedMs, match: actualMs === expectedMs };
}
export * from './observe';
export * from './trial';
