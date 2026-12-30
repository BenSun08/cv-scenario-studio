import { expect, it } from 'vitest';
import { applyDelays, configureRule, ruleSettings } from '@cv/project';
import { orbit, reopen, verify } from './m5-orders';
import { checkRevision } from '../../tools/m5-traces';

it('requires the original lesson and the precise early result, rejects an unrelated edit and a false native readback',async()=>{
  const base=await orbit();
  const timer=applyDelays(base,[{door:'centre',policy:'policy-centre',source:'outside',value:3000}]);
  const early=await reopen(verify(timer));
  expect(checkRevision(base,early).after.rows.find(r=>r.step==='retry-centre')?.result).toBe('difference');
  expect(()=>checkRevision(base,base)).toThrow();
  expect(()=>checkRevision(base,early,true)).toThrow();
  const wrong=structuredClone(early);
  wrong.scenarios.selected.pop();
  expect(()=>checkRevision(base,wrong)).toThrow();
  const name='tail-permission';
  const change=configureRule(base,{...ruleSettings(base,name),title:'M5-TAIL'},name).project;
  const native=await reopen(verify(applyDelays(change,[{door:'centre',policy:'policy-centre',source:'outside',value:3000}])));
  expect(checkRevision(base,native,true).branches.map(b=>b.observed)).toEqual([true,true]);
  native.rules.logic[0]!.priority++;
  expect(()=>checkRevision(base,native,true)).toThrow();
});

it('rejects a timing change even when the active engine would make both sides agree', async()=>{
  const { pinnedTrace }=await import('../../tools/m5-order-check');
  const { independentOrder }=await import('../../tools/independent-order');
  const { replay }=await import('@cv/scenario');
  const original=replay(independentOrder(),'commute','batch');
  expect(pinnedTrace('commute',original)).toHaveLength(64);
  original.trace.events[0]!.at++;
  expect(()=>pinnedTrace('commute',original)).toThrow(/M3/);
  expect(()=>pinnedTrace('invented',original)).toThrow(/M3/);
});
