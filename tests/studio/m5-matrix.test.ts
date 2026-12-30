import { expect, it } from 'vitest';
import {
  applyDelays, delayMatrix, planDelays, previewOrder, referenceOrder, setInstallation, type DelayEdit, type StudioProject,
} from '@cv/project';
import { OrderDraft } from '../../apps/studio/src/orders/draft';
import { orbit, reopen, sample, verify } from './m5-orders';

function edit(p: StudioProject, n: number, value: DelayEdit['value'], button?: string): DelayEdit {
  const { door, id } = p.rules.policies[n - 1]!;
  return { door, policy: id, source: 'outside', value, ...(button && { button }) };
}
const times = (p: StudioProject) => p.rules.policies.map(r => [r.outside.close?.ms, r.inside.close?.ms]);
const delay = (p: StudioProject) => p.sources.records.find(r => r.field === '/outside/close/ms');

it('W2-01/02 resolve by binding, change one field, guard the trial and undo verification separately', () => {
  const p = sample(), draft = new OrderDraft(p, null);
  expect(delayMatrix(p).find(d => d.buttons.includes('out2'))).toMatchObject({ door: 'D2', source: 'outside', ms: 5000 });
  const q = applyDelays(p, [edit(p, 2, 3000, 'out2')]);
  expect(times(q)).toEqual([[undefined, undefined], [3000,7000], [5000,7000]]);
  expect(delay(q)).toMatchObject({ checkedValue: 3000, reference: 5000, overridden: true, state: 'pending' });
  expect(() => previewOrder(q)).toThrow(/待核实/);
  draft.edit(q);
  draft.edit(verify(q));
  expect(previewOrder(draft.project).doors[1]!.outside.close?.ms).toBe(3000);
  draft.undo();
  expect(draft.project).toEqual(q);
  draft.undo();
  expect(draft.project).toEqual(p);
});

it('W2-03/04/05 preview deduplicates by actual field, rejects conflicts and failed batches without changing history', () => {
  const p = sample(), draft = new OrderDraft(p, null);
  const inputs = [edit(p,1,3000), edit(p,2,3000), edit(p,3,3000), edit(p,2,3000,'out2')];
  const plan = planDelays(p, inputs);
  expect(plan.rows).toHaveLength(3);
  expect(plan.rows[0]!.reason).toMatch(/手动.*防夹/);
  expect(plan.changes).toBe(2);
  expect(plan.conflict).toBe(false);
  expect(draft.canUndo).toBe(false);
  draft.edit(applyDelays(p,inputs));
  const q = structuredClone(draft.project);
  expect(times(q).slice(1)).toEqual([[3000,7000],[3000,7000]]);
  draft.undo();
  expect(draft.project).toEqual(p);
  for (const edits of [[],[inputs[0]!],[edit(p,2,5000)]]) draft.edit(applyDelays(draft.project,edits));
  expect(() => draft.edit(applyDelays(p,[...inputs,edit(p,2,4000,'out2')]))).toThrow(/冲突/);
  for (const bad of [NaN,0,1.25,3_600_001]) expect(() => applyDelays(p,[edit(p,2,3100),edit(p,3,bad)])).toThrow();
  const broken = structuredClone(p);
  broken.sources.records[0]!.current = 'stale';
  expect(() => applyDelays(broken,inputs)).toThrow();
  expect(times(broken)).toEqual(times(p));
  expect(draft.canUndo).toBe(false);
  draft.redo();
  expect(draft.project).toEqual(q);
});

it('W2 excludes absent, unverified and dangling sensors, stale mappings and invalid button paths', () => {
  const p = sample();
  for (const state of ['unknown','absent'] as const) {
    const q = setInstallation(p,'beam-D2',state);
    expect(planDelays(q,[edit(q,2,2000)]).rows[0]!.reason).toMatch(/防夹/);
    expect(applyDelays(q,[edit(q,2,2000)])).toBe(q);
  }
  expect(applyDelays(p,[edit(p,2,3000,'in2')])).toBe(p);
  expect(applyDelays(p,[{ ...edit(p,2,3000), door: 'D3' }])).toBe(p);
  p.rules.policies[1]!.sensorId = 'gone';
  expect(applyDelays(p,[edit(p,2,3000)])).toBe(p);
});

it('W2-06/07/08 distinguish undo, reference snapshot and field basis with preserved mappings and independent expectations', async () => {
  const ref = await orbit(), original = structuredClone(ref);
  const start = verify(referenceOrder(ref,'ROUTE-7'));
  const draft = new OrderDraft(start,null);
  const set = (value: DelayEdit['value']) => draft.edit(applyDelays(draft.project,[edit(start,2,value)],ref));
  set(4000); set(3000);
  const copy = await reopen(draft.project);
  expect(copy.studio.mapping).toEqual(start.studio.mapping);
  expect(copy.verification).toEqual(start.verification);
  expect(copy.scenarios.flows).toEqual(start.scenarios.flows);
  expect(delay(copy)).toMatchObject({ reference:5000, checkedValue:3000, state:'pending', overridden:true });
  expect(times(copy)[1]).toEqual([3000,6600]);
  expect(() => previewOrder(copy)).toThrow(/待核实/);
  draft.undo();
  expect(times(draft.project)[1]).toEqual([4000,6600]);
  draft.undo();
  expect(draft.project).toEqual(start);
  draft.redo(); draft.redo();
  for (const [mode, ms, overridden] of [['reference',4100,true],['basis',5000,false]] as const) {
    set(mode);
    expect(times(draft.project)[1]).toEqual([ms,6600]);
    expect(delay(draft.project)).toMatchObject({ overridden, state:'pending', reference:5000 });
    draft.undo();
    expect(draft.project).toEqual(copy);
    draft.redo();
    expect(times(draft.project)[1]).toEqual([ms,6600]);
    draft.undo();
  }
  expect(ref).toEqual(original);
  for (const missing of [undefined, sample()]) {
    expect(applyDelays(copy,[edit(copy,2,'reference')],missing)).toBe(copy);
    expect(times(applyDelays(copy,[edit(copy,2,'basis')],missing))[1]).toEqual([5000,6600]);
  }
  copy.studio.mapping = [];
  expect(applyDelays(copy,[edit(copy,2,'reference')],ref)).toBe(copy);
  expect(applyDelays(start,[edit(start,3,'basis')])).toBe(start);
});
