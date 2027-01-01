import { expect, it } from 'vitest';
import { byId, Simulation } from '@cv/core';
import { replay } from '@cv/scenario';
import {
  addDevice, affectedChecks, applyDelays, applyRulePreset, configureRule, equivalentButtons, previewOrder,
  referenceOrder, removeRule, reviewFlow, ruleSettings, setInstallation, splitButton,
} from '@cv/project';
import { orbit, quietStartup, reopen, sample, verify } from './m5-orders';

it.each([0, 1])('M4-07 reference copies preserve button-specific acceptance counts of %i', async count => {
  const p = await orbit();
  const flow = byId(p.scenarios.flows, 'private-trip');
  flow.steps[0]!.checks[0]!.expect = {
    kind: 'count', scope: 'caused', within: 0, count,
    target: { event: 'accepted', id: 'blue-rail-call', value: 'blue-rail' },
  };
  p.scenarios.selected = [flow.id];
  const source = await reopen(p);
  const before = structuredClone(source);
  const original = reviewFlow(source, flow.id);
  expect(original.rows[0]!.result).toBe(count ? 'pass' : 'difference');

  const copy = referenceOrder(source, 'COPY-STOP', [flow.id]);
  expect(source).toEqual(before);
  const selected = copy.scenarios.flows[0]!.id;
  copy.scenarios.selected = [selected];
  const saved = await reopen(verify(copy));
  const result = reviewFlow(saved, selected);
  expect(result.trace.events.filter(e => e.kind === 'accepted')).toHaveLength(1);
  expect(result.rows[0]!.result).toBe(original.rows[0]!.result);
  expect(result.rows[0]!.checks[0]!.actual).toBe(1);
});

it('M4-07 copies typed sequence and duration filters in flows and independent cases, preserving literals', async () => {
  const p = await orbit();
  const flow = byId(p.scenarios.flows, 'private-trip');
  flow.initial.open = ['entry'];
  flow.steps[0]!.checks[0]!.expect = {
    kind: 'duration', scope: 'caused', ms: 1600, tolerance: 0, within: 2000,
    start: { event: 'demand', id: 'blue-rail-chime', value: 'chime' },
    end: { event: 'withdraw', id: 'blue-rail-chime', value: 'chime' },
  };
  const sequence = p.verification.cases[0]!.sequence;
  sequence.steps[0]!.checks[0]!.expect = {
    kind: 'sequence', scope: 'caused', within: 0, targets: [
      { event: 'intent', id: 'tail-permission', value: 'request:tail-pad-call' },
      { event: 'accepted', id: 'tail-pad-call', value: 'tail-pad' },
      { event: 'opening', id: 'tail', value: 'inside' },
    ],
  };
  const copy = referenceOrder(p, 'COPY-CHANNEL', [flow.id]);
  copy.scenarios.selected = [copy.scenarios.flows[0]!.id];
  const saved = await reopen(verify(copy));
  const demo = reviewFlow(saved, copy.scenarios.selected[0]!);
  expect(demo.rows[0]!.checks[0]).toMatchObject({ reason: 'matched', actual: 1600 });
  const test = saved.verification.cases[0]!.sequence;
  const result = replay({ ...previewOrder(saved), flows: [test] }, test.id, 'batch');
  expect(result.rows[0]!.checks[0]).toMatchObject({ reason: 'matched', actual: 3 });
});

it('M5-14 refuses to score a stale button filter as a successful prohibition', async () => {
  const p = await orbit();
  const flow = byId(p.scenarios.flows, 'private-trip');
  p.scenarios.selected = [flow.id];
  flow.steps[0]!.checks[0]!.expect = {
    kind: 'count', scope: 'caused', within: 0, count: 0,
    target: { event: 'accepted', id: 'blue-rail-call', value: 'old-button' },
  };
  expect(() => reviewFlow(p, flow.id)).toThrow(/private-lamp.*old-button/);
});

it('M4-07 copies a multi-switch rejection filter without exceeding the saved value limit', async () => {
  const { project: p } = addDevice(await orbit(), {
    role: 'switch', kind: 'enable', name: { en: 'Extra release', zh: '附加许可' }, doors: ['centre'],
  });
  const required = p.devices.switches.map(s => s.id);
  byId(p.rules.groups, 'blue-rail-call').requires = required.map(id => ({ id, on: true }));
  const flow = byId(p.scenarios.flows, 'private-trip');
  flow.steps[0]!.checks[0]!.expect = {
    kind: 'count', scope: 'caused', within: 0, count: 1,
    target: { event: 'rejected', id: 'blue-rail-call', value: required.join(',') },
  };
  p.scenarios.selected = [flow.id];
  const source = await reopen(verify(p));
  expect(reviewFlow(source, flow.id).rows[0]!.result).toBe('pass');
  // The new order already owns the first compact key.
  const copy = referenceOrder(source, 's0', [flow.id]);
  copy.scenarios.selected = [copy.scenarios.flows[0]!.id];
  const saved = await reopen(verify(copy));
  expect(saved.devices.switches.every(s => !required.includes(s.id))).toBe(true);
  expect(reviewFlow(saved, saved.scenarios.selected[0]!).rows[0]!.result).toBe('pass');
});

it('W2-07 rechecks only a selected flow, keeps the independent thresholds and reports the early response with both events',async()=>{
  const p=await orbit();
  const before=structuredClone(p);
  const first=reviewFlow(p,'release');
  expect(first.rows.every(row=>row.result==='pass')).toBe(true);
  expect(first.trace.now).toBe(10600);
  expect(()=>reviewFlow(p,'private-trip')).toThrow(/未选择/);
  expect(()=>reviewFlow(p,'case-tail-hit-sequence')).toThrow(/未选择/);
  const changed=applyDelays(p,[{door:'centre',policy:'policy-centre',source:'outside',value:3000}]);
  expect(changed.studio.recheck).toEqual(expect.arrayContaining(['release','retry-centre','text-retry-centre']));
  expect(()=>reviewFlow(changed,'release')).toThrow(/待核实/);
  const q=await reopen(verify(changed));
  const result=reviewFlow(q,'release');
  const row=result.rows.find(r=>r.step==='retry-centre')!;
  const check=row.checks.find(c=>c.reason==='early')!;
  expect(row.result).toBe('difference');
  expect(check.actual).toBe(3000);
  expect(check.evidence.map(id=>result.trace.events.find(e=>e.id===id)?.kind)).toEqual(['opened','closing']);
  expect(result).toEqual(replay(previewOrder(q),'release','next'));
  expect(q.verification).toEqual(before.verification);
  expect(q.scenarios).toEqual(before.scenarios);
  expect(q.translations).toEqual(before.translations);
  expect(p).toEqual(before);
});

it('revokes use of branch evidence, related wording and step outcomes across rule edits and archive exchange',async()=>{
  const p=await orbit();
  const key='tail-permission';
  const original=ruleSettings(p,key);
  const updated=configureRule(p,{...original,priority:30},key).project;
  const q=await reopen(verify(updated));
  for (const b of ['miss','hit']) {
    const id='case-tail-'+b;
    expect(q.studio.recheck).toEqual(expect.arrayContaining([id,id+'-sequence',id+'-press',id+'-motion',id+'-answer',
      'text-'+id+'-sequence','text-'+id+'-press','text-'+id+'-motion']));
  }
  expect(q.verification).toEqual(p.verification);
  expect(q.translations).toEqual(p.translations);
  expect(ruleSettings(q,key).priority).toBe(30);
  expect(ruleSettings(p,key)).toEqual(original);
  expect(q.sources.records.find(r=>r.owner===key&&!r.field)).toMatchObject({state:'verified'});
  for (const project of [p,q]) {
    const sim=new Simulation(previewOrder(project));
    sim.advance(0,[{kind:'press',id:'tail-pad'}]);
    expect(sim.events.find(e=>e.kind==='rule')).toMatchObject({subject:key,value:'miss'});
  }
});

it('follows rule effects across devices to the downstream flow even when the listener appears first',async()=>{
  const p=await orbit();
  const basic=ruleSettings(p,'tail-permission');
  const listener=configureRule(p,{...basic,title:'接力',trigger:'opened',scope:['tail'],noop:true,
    hit:[{kind:'open',id:'centre'}],miss:[]});
  listener.project.rules.logic.reverse();
  const result=affectedChecks(listener.project,['tail-permission']);
  expect(result.map(r=>r.id)).toEqual(expect.arrayContaining(['release','retry-centre','text-retry-centre']));
});

it('rechecks representatives in both directions when changing only a cross-device rule and retains count on exchange',async()=>{
  const {project:p,id}=splitButton(sample(),'stop',2);
  const rule=applyRulePreset(p,{code:'signal',title:'附加呼叫',trigger:id,target:'accessible'});
  const q=await reopen(verify(rule.project));
  expect(equivalentButtons(q,id,'stop')).toBe(false);
  expect(byId(q.scenarios.scenes,'S01').buttons).toEqual(['stop',id]);
  expect(previewOrder(q).buttons.filter(b=>[id,'stop'].includes(b.id)).map(b=>b.quantity).sort((a,b)=>Number(a)-Number(b))).toEqual([2,10]);
  const restored=await reopen(verify(removeRule(q,rule.id)));
  expect(equivalentButtons(restored,id,'stop')).toBe(true);
  expect(byId(restored.scenarios.scenes,'S01').buttons).toEqual(['stop']);
});

it('tracks a rule through its request to another button’s linked backlight and an independent observation',async()=>{
  const p=await orbit();
  const step=p.verification.cases[0]!.sequence.steps[0]!;
  step.checks[0]!.expect={kind:'count',target:{event:'backlight',id:'tail-pad'},scope:'all',count:1,within:500};
  const ids=()=>affectedChecks(p,['blue-rail-call']).map(i=>i.id);
  expect(ids()).not.toContain(step.checks[0]!.id);
  byId(p.rules.groups,'blue-rail-call').linked=['tail-pad'];
  expect(ids()).toEqual(expect.arrayContaining([step.checks[0]!.id,step.id,'case-tail-hit']));
  const key=applyRulePreset(p,{code:'signal',title:'前厢联动',target:'blue-rail-call',trigger:'blue-rail'});
  expect(key.project.studio.recheck).toContain(step.checks[0]!.id);
  const saved=await reopen(verify(key.project));
  expect(saved.studio.recheck).toContain('case-tail-hit');
  expect(saved.verification).toEqual(p.verification);
});

it('tracks the installed sensor identity through a door-indexed rule to the other door’s independent case',async()=>{
  const p=await orbit();
  const cases=(project:typeof p)=>affectedChecks(project,['beam-centre']).map(i=>i.id);
  expect(cases(p)).not.toContain('case-tail-hit');
  const rule=configureRule(p,{...ruleSettings(p,'tail-permission'),title:'中门与后门',
    trigger:'sensor',scope:['centre'],when:{kind:'sensor',id:'centre',on:true},
    hit:[{kind:'open',id:'tail'}],miss:[],noop:true});
  expect(cases(rule.project)).toEqual(expect.arrayContaining(['case-tail-hit','case-tail-miss']));
});

it('changes to installed hardware mark earlier rule checks for recheck without changing their expected values',async()=>{
  const p=await orbit();
  const same=setInstallation(p,'beam-tail','present');
  expect(same.studio.recheck).toEqual(p.studio.recheck);
  const absent=setInstallation(p,'beam-tail','absent');
  expect(absent.studio.recheck).toEqual(expect.arrayContaining(['case-tail-hit','case-tail-miss']));
  const back=await reopen(verify(setInstallation(absent,'beam-tail','present')));
  expect(back.studio.recheck).toEqual(expect.arrayContaining(['case-tail-hit','case-tail-miss']));
  expect(back.verification).toEqual(p.verification);
  expect(back.translations).toEqual(p.translations);
});

it('power commands have an implicit vehicle scope even when their only check expects silence',async()=>{
  const before=await reopen(await quietStartup());
  const flow=byId(before.scenarios.flows,'private-trip');
  const step=flow.steps[0]!;
  expect(reviewFlow(before,flow.id).rows[0]?.result).toBe('pass');
  expect(affectedChecks(before,['tail-permission']).some(i=>i.id===flow.id)).toBe(false);
  const rule=configureRule(before,{...ruleSettings(before,'tail-permission'),title:'开机自检',
    trigger:'power',scope:['vehicle'],when:{kind:'power',on:true},
    hit:[{kind:'request',id:'blue-rail-call'}],miss:[],noop:true});
  const saved=await reopen(verify(rule.project));
  expect(reviewFlow(saved,flow.id).rows[0]?.checks[0]?.reason).toBe('extra');
  expect(saved.scenarios).toEqual(before.scenarios);
  expect(saved.studio.recheck).toEqual(expect.arrayContaining([flow.id,step.id,step.checks[0]!.id,
    'text-private-stop','text-private-lamp']));
});
