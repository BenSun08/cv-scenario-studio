import { it, expect } from 'vitest';
import { configureRule, ruleSettings } from '@cv/project';
import { profiles } from '../../tools/scale';
import { orderLoad } from '../../tools/order-load';
import { report } from '../../tools/measurement';
import { checkRuleResult } from '../../tools/rule-performance';
import { verify } from './m5-orders';

it('rejects stale and unverified rule saves even when all scale counts still match',async()=>{
  const size=profiles[0]!;
  const p=await orderLoad(size);
  expect(()=>checkRuleResult(p,size)).toThrow();
  const q=configureRule(p,{...ruleSettings(p,'rule-0'),priority:901},'rule-0').project;
  expect(()=>checkRuleResult(q,size)).toThrow();
  const checked=verify(q);
  expect(()=>checkRuleResult(checked,size)).not.toThrow();
  const missingFace=structuredClone(checked);
  missingFace.studio.profiles![0]!.face=null;
  expect(()=>checkRuleResult(missingFace,size)).toThrow();
  checked.scenarios.flows.pop();
  expect(()=>checkRuleResult(checked,size)).toThrow();
});

it('reports failed samples separately for each controlled rule interaction',()=>{
  for (const phase of ['decision','impact','confirm','matrix','response']) {
    const result=report(phase,[{ok:false,ms:300,code:'timeout'}]);
    expect(result.faults[0]).toEqual({phase,code:'timeout',sequence:1});
    expect(result.summary.state).toBe('failed');
  }
});

it('validates every translation and override against its own field, including duplicate owners and missing evidence',async()=>{
  const {orbit}=await import('./m5-orders');
  const {compileGraph}=await import('../../packages/project/src/exchange');
  const p=await orbit();
  const original=compileGraph(p);
  p.translations.entries.reverse();
  p.sources.records.reverse();
  expect(compileGraph(p)).toEqual(original);
  const duplicate=structuredClone(p);
  duplicate.translations.entries[0]!.owner=duplicate.translations.entries[1]!.owner;
  expect(()=>compileGraph(duplicate)).toThrow(/translations/);
  const label=p.translations.entries.find(t=>t.override)!;
  label.field='model';
  expect(()=>compileGraph(p)).toThrow(/translations/);
  label.field='name';
  const index=p.sources.records.findIndex(r=>r.owner===label.id && r.field==='/override/en');
  const [record]=p.sources.records.splice(index,1);
  expect(()=>compileGraph(p)).toThrow(/override source/);
  p.sources.records.push(record!,{...record!,id:'another'});
  expect(()=>compileGraph(p)).toThrow(/override source/);
});

it('keeps oversized encoded orders out of the isolated player with an identifiable size error',async()=>{
  const {parseCustomerPayload,CustomerPayloadSizeError}=await import('@cv/core');
  expect(()=>parseCustomerPayload('x'.repeat(64_000_001))).toThrow(CustomerPayloadSizeError);
  expect(()=>parseCustomerPayload('x'.repeat(64_000_001))).toThrow(/64,000,000/);
  expect(()=>parseCustomerPayload(null)).toThrow(/invalid length/);
});
