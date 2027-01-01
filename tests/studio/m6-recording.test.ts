import { expect, it } from 'vitest';
import { DemoRun, captureActions, replay, sequenceTiming } from '@cv/scenario';
import { editSequence, newSequence, recordedSequence, sequenceOrder } from '@cv/project';
import { eventCount, out2, pressStop, silent, step } from '../../tools/m3-cases';
import { reopen, sample } from './m5-orders';

const protect={kind:'sensor',id:'D2',on:true} as const;

it('records operations and gaps, never derives a check from a matching response',async()=>{
  const p=sample();
  const f=newSequence(p);
  f.initial.open=['D1'];
  const order=sequenceOrder(p);
  const actions=[{at:0,action:pressStop},{at:800,action:pressStop},
    {at:2000,action:{kind:'switch',id:'enable',on:true} as const},
    {at:2000,action:{kind:'door',id:'D1',open:false} as const}];
  const capture=captureActions(order,f.initial,actions,2500);
  expect(capture.events.filter(e=>e.kind==='off').map(e=>e.at)).toEqual([1300,1300]);
  const saved=await reopen(editSequence(p,recordedSequence(f,capture)));
  const steps=saved.scenarios.flows[0]!.steps;
  expect(steps.map(s=>s.command)).toEqual(actions.map(i=>i.action));
  expect(steps.map(s=>s.timing)).toEqual([0,800,1200,0].map(ms=>({kind:'delay',ms})));
  expect(steps.every(s=>!s.checks.length)).toBe(true);
  expect(f.steps).toEqual([]);
  expect(p.scenarios.flows).toEqual([]);
  expect(()=>captureActions(order,f.initial,actions,1700)).toThrow();
  expect(()=>captureActions(order,f.initial,[{at:900,action:pressStop},{at:0,action:out2}],1000)).toThrow();
});

it('offers the actual closing offset, keeps fixed time, and starts over after a 300 ms interruption',()=>{
  const p=sample();
  const f=newSequence(p);
  f.initial.on=['enable'];
  const o=sequenceOrder(p);
  const actions=[{at:0,action:out2},{at:6900,action:protect}];
  const capture=captureActions(o,f.initial,actions,6900);
  const draft=recordedSequence(f,capture);
  const choice=sequenceTiming(capture,1);
  expect(choice).toMatchObject({kind:'wait',stableMs:500,test:{kind:'door',id:'D2',phase:'closing'}});
  expect(draft.steps[1]?.timing).toEqual({kind:'delay',ms:6900});
  expect(sequenceTiming(captureActions(o,f.initial,[actions[0]!,{at:6400,action:protect}],6400),1)).toBeUndefined();
  expect(sequenceTiming(captureActions(o,f.initial,[...actions.slice(0,1),{at:6600,action:pressStop},actions[1]!],6900),2)).toBeUndefined();
  const first=step('first',out2,0,eventCount('opened','D2',1,1400));
  const second={...step('second',protect,6900,eventCount('protection','D2')),timing:choice!};
  o.flows=[{...f,steps:[first,second]}];
  o.doors[1]!.outside.close!.ms=3000;
  expect(replay(o,f.id,'batch').rows[1]).toMatchObject({at:4900,result:'pass'});
  const run=new DemoRun(o,f.id);
  run.advance(4700,[{kind:'door',id:'D2',open:true}]);
  run.advance(6000,[{kind:'door',id:'D2',open:false}]);
  run.advance(8000);
  expect(run.rows[1]).toMatchObject({at:6500,result:'pass'});
});

it('steps exactly once at a shared timestamp, keeping phase 2 after all inputs',()=>{
  const p=sample();
  const f=newSequence(p);
  f.initial.on=['enable'];
  const o=sequenceOrder(p);
  o.flows=[{...f,steps:[step('open-door',out2,0,eventCount('opened','D2',1,1400)),
    step('press-now',pressStop,6400,eventCount('pressed','stop')),
    step('protect-now',protect,0,silent)]}];
  const run=new DemoRun(o,f.id);
  run.singleStep();
  expect(run.rows).toHaveLength(1);
  run.singleStep();
  expect(run.rows).toHaveLength(2);
  expect(run.engine.door('D2').phase).toBe('open');
  run.singleStep();
  expect(run.rows).toHaveLength(3);
  run.advance(8000);
  expect(run.engine.events.filter(e=>e.kind==='closing')).toEqual([]);
  expect(run.rows).toEqual(replay(o,f.id,'batch').rows);
});
