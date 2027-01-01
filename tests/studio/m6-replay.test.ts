import { expect, it } from 'vitest';
import { createOrder, editSequence, previewOrder, recordedSequence, validateProject } from '@cv/project';
import { captureActions, DemoRun, replay } from '@cv/scenario';
import { flow, lampDuration, pressStop, regressionCase, silent, step } from '../../tools/m3-cases';
import { sampleResources } from '../../tools/resource-catalog';
import { reopen, sample } from './m5-orders';

it.each(['R1','R2','R3','R3-retime','R3-no-repeat','R3-no-door','TEST-013'] as const)(
  '%s shares M3 timing, observations and ordered commands across F1, F2, F3 and batch',async name=>{
    const reference=regressionCase(name);
    const f=reference.flows[0]!;
    const p=createOrder({layout:reference.layout,language:'zh',number:'M6-CLOCK'},sampleResources());
    p.rules.policies[1]!.outside.close!.ms=reference.doors[1]!.outside.close!.ms;
    p.rules.groups[0]!.repeat=reference.groups[0]!.repeat;
    p.rules.groups[0]!.lights=reference.groups[0]!.lights;
    const q=await reopen(editSequence(p,f));
    const o=previewOrder(q);
    const original=replay(reference,f.id,'batch');
    const result=await validateProject(q,'all');
    expect(result.flows[0]?.record?.rows).toEqual(original.rows);
    expect(result.flows[0]?.status).toBe(['R1','R2','R3-retime'].includes(name)?'difference':'pass');
    const referenceEvents=original.trace.events.map(e=>[e.at,e.kind,e.subject,e.value]);
    for(const mode of ['next','accelerated','fast','step','realtime'] as const) {
      const shown=replay(o,f.id,mode);
      expect(shown.rows).toEqual(original.rows);
      expect(shown.trace.events.map(e=>[e.at,e.kind,e.subject,e.value])).toEqual(referenceEvents);
    }
    const capture=captureActions(o,f.initial,original.trace.commands,original.trace.now);
    const draft=recordedSequence(f,capture);
    expect(capture.events.map(e=>[e.at,e.kind,e.subject,e.value])).toEqual(referenceEvents);
    expect(draft.steps.map(s=>s.command)).toEqual(f.steps.flatMap(s=>s.command?[s.command]:[]));
    expect(draft.steps.every(s=>!s.checks.length)).toBe(true);
  });

it('TEST-009 returns to the earliest late discrepancy, retaining the old attempt and restarting after configuration changes',async()=>{
  const p=sample();
  const f=flow(previewOrder(p),[step('first',pressStop,0,lampDuration('bell',1300)),step('repeat-input',pressStop,800,silent)]);
  f.initial.open=['D1'];
  const q=editSequence(p,f);
  const clean=await validateProject(q,'all');
  expect(clean.flows[0]!.record?.elapsed).toBe(1800);
  const r=structuredClone(clean.project);
  r.rules.groups[0]!.repeat.retime=true;
  expect((await validateProject(r)).flows[0]!.status).toBe('stale');
  const run=new DemoRun(previewOrder(r),f.id);
  run.advance(2400);
  expect(run.failedStep).toBe(1);
  run.continueAfterDifference();
  run.advance(2400);
  expect(run.failedStep).toBe(0);
  run.retry();
  expect(run.history[0]?.state.rows.map(s=>s.result)).toEqual(['difference','difference']);
  expect(run.rows).toHaveLength(0);
  expect(run.now).toBe(0);
  run.singleStep();
  expect(run.engine.trace().commands).toHaveLength(1);
  const revised=await validateProject(r,[f.id]);
  expect(revised.flows[0]?.record?.rows.map(s=>s.result)).toEqual(['difference','difference']);
  expect(revised.flows[0]?.record?.rows[0]?.checks[0]?.actual).toBe(2100);
  expect(clean.flows[0]?.record?.rows[0]?.checks[0]?.actual).toBe(1300);
});
