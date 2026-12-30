import { replay } from '@cv/scenario';
import type { StudioProject } from './engineering';
import { previewOrder } from './orders';

// Re-run a single existing selection on its own authored initial state.
// No expectation, verification status or engineering-only case is written back.
export function reviewFlow(p:StudioProject,id:string) {
  if (!p.scenarios.selected.includes(id)) throw Error('未选择此演示流程');
  return replay(previewOrder(p),id,'batch');
}
