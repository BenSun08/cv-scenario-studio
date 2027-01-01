import { expect, it } from 'vitest';
import { parseCustomer } from '@cv/core';
import { changeDoor, copySequence, editSequence, editWording, moveMount, previewOrder, referenceOrder, resetWording, sequenceOrder, wordCatalog } from '@cv/project';
import { flow, pressStop, silent, step } from '../../tools/m3-cases';
import { reopen, sample, verify } from './m5-orders';

it('keeps incomplete bilingual work editable and requires a checked pair for the current device and position', async () => {
  const p=sample();
  const key='out2#location';
  const text={zh:'{door} 号门 · {mount}',en:'Door {door} · {mount}'};
  const draft=await reopen(editWording(p,key,{...text,en:''},'draft'));
  expect(()=>previewOrder(draft)).toThrow(/英文/);
  expect(()=>editWording(p,key,{...text,en:'Entrance'},'confirm')).toThrow(/参数/);
  expect(()=>editWording(p,key,{...text,zh:'{{door}} {mount}'},'confirm')).toThrow(/参数/);
  const reviewed=await reopen(editWording(draft,key,text,'confirm'));
  expect(previewOrder(reviewed).captions?.[0]?.words.en).toContain('Door 2');
  const door=changeDoor(reviewed,'D2','swing-1','auto');
  const b=p.devices.buttons.find(b=>b.id==='out2')!;
  const m=p.vehicle.mounts.find(m=>m.id===b.mountId)!;
  const moved=verify(moveMount(door,m.id,{...m,mount:'body',leaf:null,height:960,u:.12}));
  const stale=wordCatalog(moved).find(w=>w.key===key)!;
  expect(stale.words).toEqual(text);
  expect(stale.issues).toContain('引用已变更，待核对');
  expect(()=>previewOrder(moved)).toThrow(/待核对/);
  const customer=previewOrder(editWording(moved,key,text,'confirm'));
  expect(customer.captions?.[0]?.words.en).toContain('Exterior body');
  expect(previewOrder(resetWording(moved,key)).captions).toBeUndefined();
  expect(p.studio.wording).toBeUndefined();
});

it('protects printed legends and shared parameters while keeping terminology advisory only', async () => {
  const p=sample();
  const key=p.order.id+'#name';
  expect(()=>editWording(p,key,{en:'Bus',zh:'车'},'confirm')).toThrow(/参数/);
  expect(()=>editWording(p,'driver#feedback',{zh:'司机灯',en:'Stop'},'confirm')).toThrow(/印字/);
  const q=editWording(p,'stroller#name',{zh:'婴儿车模式',en:'Pram mode'},'confirm');
  expect(wordCatalog(q).find(w=>w.key==='stroller#name')!.tips.join()).toMatch(/Stroller/);
  expect(previewOrder(q).switches.find(s=>s.id==='stroller')!.name.en).toBe('Pram mode');
  const r=editWording(q,key,{zh:'星辰 {length} 米',en:'Aster {length} m'},'confirm');
  const o=previewOrder(await reopen(r));
  expect(o.model.en.match(/[\d.]+/)?.[0]).toBe(o.model.zh.match(/[\d.]+/)?.[0]);
  expect(o.id).toBe(p.order.id);
  const copy=referenceOrder(r,'DEMO-NEW');
  expect(wordCatalog(copy).find(w=>w.key===copy.order.id+'#name')?.issues.join()).toMatch(/待核对/);
});

it('keeps step translations through retiming, flags a one-sided edit and excludes unselected words at projection', async()=>{
  const p=sample();
  const f=flow(previewOrder(p),[step('first',pressStop,250,silent)]);
  const q=editSequence(p,f);
  const words={zh:'等待 {delay} 毫秒',en:'Private step {delay} ms'};
  const r=await reopen(editWording(q,'first#name',words,'confirm'));
  expect(previewOrder(r).flows[0]!.steps[0]!.name.en).toBe('Private step 250 ms');
  f.steps[0]!.timing={kind:'delay',ms:500};
  const changed=editSequence(r,f);
  expect(()=>previewOrder(changed)).toThrow(/待核对/);
  const confirmed=editWording(changed,'first#name',words,'confirm');
  confirmed.scenarios.selected=[];
  expect(JSON.stringify(previewOrder(confirmed))).not.toContain('Private step');
  expect(sequenceOrder(confirmed,f.id).flows[0]!.steps[0]!.name.zh).toContain('500');
  f.steps[0]!.name.zh='改一侧';
  const one=editSequence(q,f);
  expect(wordCatalog(one).find(w=>w.key==='first#name')?.issues.join()).toMatch(/待核对/);
  expect(()=>editWording(one,'first#name',{en:'{internal}',zh:'{internal}'},'confirm')).toThrow(/参数/);
});

it('rejects unowned, mistyped or duplicate public captions and conflicting review records',async()=>{
  const p=sample();
  const words={zh:'下车请求',en:'Stop request'};
  const q=editWording(p,'bell#feedback',words,'confirm');
  const o=previewOrder(q);
  const row=o.captions![0]!;
  for(const captions of [[row,row],[{...row,owner:'gone'}],[{...row,field:'permission'}],[{...row,basis:'private'}]])
    expect(()=>parseCustomer({...o,captions})).toThrow();
  const rows=q.studio.wording!;
  rows.push({...rows[0]!});
  await expect(reopen(q)).rejects.toThrow();
});

it('keeps a reviewed copy editable without sharing its confirmation and checks inconsistent literal time values',async()=>{
  const p=sample();
  const f=flow(previewOrder(p),[step('first',pressStop,250,silent)]);
  const q=editWording(editSequence(p,f),'first#name',{zh:'等待 {delay} 毫秒',en:'Wait {delay} ms'},'confirm');
  expect(()=>editWording(q,'first#name',{zh:'等待 500 毫秒',en:'Wait 300 ms'},'confirm')).toThrow(/参数/);
  const other=copySequence(f);
  const r=await reopen(editSequence(q,other,f));
  const row=wordCatalog(r).find(r=>r.owner===other.steps[0]!.id)!;
  expect(row.words.zh).toBe('等待 {delay} 毫秒');
  expect(row.issues.join()).toContain('待核对');
  expect(sequenceOrder(r,f.id).flows[0]!.steps[0]!.name.en).toBe('Wait 250 ms');
  const checked=editWording(r,row.key,row.words,'confirm');
  expect(previewOrder(checked).flows).toHaveLength(2);
});

it('reveals pending location sources in T2 even when still using standard phrases',()=>{
  const r=changeDoor(sample(),'D2','swing-1','auto');
  const row=wordCatalog(r).find(r=>r.key==='out2#location');
  expect(row?.issues.join()).toContain('待核对');
  expect(wordCatalog(verify(r)).find(r=>r.key==='out2#location')?.issues).toEqual([]);
});

it('expires a rule-rejection explanation after a rule with the same ID is edited and its sources verified',async()=>{
  const {configureRule,ruleSettings}=await import('@cv/project');
  const {orbit}=await import('./m5-orders');
  const p=await orbit();
  const key=p.order.id+'#permission';
  const words={zh:'自助开门须先使能',en:'Enable self-service first'};
  const approved=await reopen(editWording(p,key,words,'confirm'));
  expect(wordCatalog(approved).find(r=>r.key===key)?.issues).toEqual([]);
  const id='tail-permission';
  const rule=ruleSettings(approved,id);
  const revised=configureRule(approved,{...rule,when:{kind:'switch',id:'release-key',on:false}},id);
  const q=await reopen(verify(revised.project));
  const row=wordCatalog(q).find(r=>r.key===key)!;
  expect(row.words).toEqual(words);
  expect(row.issues.join()).toMatch(/引用已变更/);
  expect(()=>previewOrder(q)).toThrow(/待核对/);
  expect(previewOrder(editWording(q,key,{zh:'请核对使能状态',en:'Check enable state'},'confirm')).captions)
    .toContainEqual({owner:p.order.id,field:'permission',words:{zh:'请核对使能状态',en:'Check enable state'}});
});

it('does not treat translated action prose in an unchanged ORBIT step as a damaged physical marking',async()=>{
  const {orbit}=await import('./m5-orders');
  const p=await orbit();
  const q=editWording(p,p.order.id+'#permission',{en:'Not permitted',zh:'许可不足'},'confirm');
  expect(previewOrder(q).flows).toEqual(previewOrder(p).flows);
  expect(wordCatalog(q).find(r=>r.key==='call-front#name')?.issues).toEqual([]);
});

it('keeps disabled scene names outside the player and recovers their reviewed pair after reopening',async()=>{
  const {configureScene}=await import('@cv/project');
  const p=sample();
  const key='S05#name';
  const words={zh:'轮椅登车点',en:'Wheelchair entry point'};
  const scene=p.scenarios.scenes.find(s=>s.id==='S05')!;
  const q=editWording(p,key,words,'confirm');
  const hidden=await reopen(verify(configureScene(q,scene.id,[])));
  expect(JSON.stringify(previewOrder(hidden))).not.toContain(words.en);
  expect(wordCatalog(hidden).some(r=>r.key===key)).toBe(false);
  const active=verify(configureScene(hidden,scene.id,scene.buttons));
  expect(previewOrder(active).scenes.find(s=>s.id===scene.id)?.name).toEqual(words);
  const unowned=structuredClone(hidden);
  unowned.studio.wording![0]!.owner='removed';
  expect(()=>previewOrder(unowned)).toThrow(/引用失效/);
});

it('refreshes a retained editor pair after a two-sided rename while preserving manual text',async()=>{
  const {buttonSettings,configureButton}=await import('@cv/project');
  const p=sample();
  const before=buttonSettings(p,'access');
  const first=verify(configureButton(p,'access',{...before,name:{...before.name,zh:'新按键'}}));
  const next={zh:'轮椅服务',en:'Wheelchair service'};
  const key='access#name';
  const row=(v:typeof p)=>wordCatalog(v).find(r=>r.key===key)!;
  const q=await reopen(verify(configureButton(first,'access',{...before,name:next})));
  expect(row(q).words).toEqual(next);
  expect(row(q).issues).toContain('双语待核对');
  const agreed=editWording(q,key,row(q).words,'confirm');
  expect(previewOrder(agreed).buttons.find(b=>b.id==='access')!.name).toEqual(next);
  const back=verify(configureButton(agreed,'access',before));
  expect(row(back).words).toEqual(next);
  expect(row(back).issues).toContain('引用已变更，待核对');
});

it('tracks the latest paired step rename when the one-sided draft is reopened',async()=>{
  const p=sample();
  const f=flow(previewOrder(p),[step('rename',pressStop,200,silent)]);
  const q=editSequence(p,f);
  f.steps[0]!.name.zh='按键';
  const one=await reopen(editSequence(q,f));
  const pair={zh:'按下下车按钮',en:'Request a stop'};
  f.steps[0]!.name=pair;
  const both=editSequence(one,f);
  const key='rename#name';
  const row=wordCatalog(both).find(r=>r.key===key)!;
  expect(row.words).toEqual(pair);
  expect(previewOrder(editWording(both,key,row.words,'confirm')).flows[0]!.steps[0]!.name).toEqual(pair);
});

it('suspends the reviewed timeout caption while its step uses a fixed delay and checks it on reactivation',()=>{
  const p=sample();
  const f=flow(previewOrder(p),[step('timed',pressStop,200,silent)]);
  const wait={kind:'wait',test:{kind:'power',on:true},stableMs:0,limitMs:8000} as const;
  f.steps[0]!.timing=wait;
  const key='timed#timeout';
  const words={zh:'等待 {limit} 毫秒后停止',en:'Stop waiting after {limit} ms'};
  const q=editWording(editSequence(p,f),key,words,'confirm');
  f.steps[0]!.timing={kind:'delay',ms:100};
  const fixed=editSequence(q,f);
  expect(previewOrder(fixed).captions).toBeUndefined();
  expect(wordCatalog(fixed).some(r=>r.key===key)).toBe(false);
  f.steps[0]!.timing=wait;
  expect(previewOrder(editSequence(fixed,f)).captions?.[0]?.words.en).toBe('Stop waiting after 8000 ms');
  f.steps[0]!.timing={...wait,limitMs:2000};
  const changed=editSequence(fixed,f);
  expect(wordCatalog(changed).find(r=>r.key===key)?.issues.join()).toMatch(/待核对/);
});

it('reviews a switch instruction again after request, opening, hold and closing predicates change',async()=>{
  const {requestSettings,configureRequest,configureDoor,doorSettings}=await import('@cv/project');
  const p=sample();
  const initial=verify(configureRequest(p,'ordinary',{...requestSettings(p,'ordinary'),requires:[{id:'enable',on:true}]}));
  const words={zh:'请先开启自助开门',en:'Enable passenger door buttons first'};
  const key='enable#permission';
  const reviewed=editWording(initial,key,words,'confirm');
  const changed=configureRequest(reviewed,'ordinary',{...requestSettings(reviewed,'ordinary'),requires:[{id:'enable',on:false}]});
  const door=()=>doorSettings(reviewed,'D2');
  const open=door(),close=door(),hold=door(),unrelated=door();
  open.outside.requires=[{id:'enable',on:false}];
  close.outside.close!.requires=[{id:'enable',on:false}];
  hold.holds.push('enable');
  unrelated.outside.close!.ms=4100;
  const row=(p:typeof reviewed)=>wordCatalog(p).find(r=>r.key===key)!;
  for(const q of [changed,...[open,close,hold].map(d=>configureDoor(reviewed,'D2',d))]) {
    const restored=await reopen(verify(q));
    expect(row(restored).words).toEqual(words);
    expect.soft(row(restored).issues.join()).toContain('引用已变更');
    expect.soft(()=>previewOrder(restored)).toThrow(/待核对/);
  }
  expect(row(verify(configureDoor(reviewed,'D2',unrelated))).issues).toEqual([]);
});

it('keeps reserved power and rule reasons distinct from switches with those identifiers',async()=>{
  const {reviewedLabels}=await import('../../apps/player/src/customer/wording');
  const order=previewOrder(sample());
  for(const key of ['power','rule','sensor']) {
    order.switches.push({id:key,name:{zh:'附加开关',en:'Extra switch'},kind:'enable'});
    (order.captions??=[]).push({owner:key,field:'permission',words:{zh:'检查附加开关',en:'Check extra switch'}});
  }
  const copy=reviewedLabels(order,'en');
  expect(copy.reasonList(['power','sensor','rule'])).toBe('Ignition off + Obstruction + Unavailable in these conditions');
  expect(copy.reasonList(['switch:power','switch:sensor','switch:rule'])).toBe('Check extra switch + Check extra switch + Check extra switch');
  expect(copy.guidanceKey(['switch:rule'],'ordinary')).toBe('rule#permission');
  expect(copy.guidanceKey(['power'],'ordinary')).toBe('ordinary#name');
});
