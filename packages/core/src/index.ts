export function milliseconds(seconds: number): number {
  const value = seconds * 1000;
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Expected whole milliseconds');
  return value;
}
export * from './order';
export * from './clock';
export * from './facts';
export * from './engine';
export * from './playback';

export * from './customer';
export { eventMatches, mapEventValue, switchReason } from './event-values';
export * from './condition';
export * from './condition-samples';
export { priorityIssues, resolveIntents } from './priority';
export * from './validate';
export * from './simulation';
export * from './observation';
export type { VehicleEvent, RuleVisit } from './world';
