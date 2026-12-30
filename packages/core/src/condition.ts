import type { Condition, StateTest } from './customer';

// The runtime and decision table supply different state readers. They share
// connective semantics, including the short-circuit order of a condition tree.
export function conditionHolds(c:Condition,read:(test:StateTest)=>boolean):boolean {
  if (c.kind==='all') return c.tests.every(t=>conditionHolds(t,read));
  if (c.kind==='any') return c.tests.some(t=>conditionHolds(t,read));
  if (c.kind==='not') return !conditionHolds(c.test,read);
  if ('on' in c || 'phase' in c) return read(c);
  throw Error('Unknown condition');
}
