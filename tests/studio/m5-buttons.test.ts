import { expect, it } from 'vitest';
import { Simulation, byId } from '@cv/core';
import {
  buttonSettings, configureButton, configureScene, equivalentButtons, mergeButtons, previewOrder,
  referenceOrder, restoreButtonField, setInstallation, splitButton, type StudioProject,
} from '@cv/project';
import { reopen, sample, verify } from './m5-orders';

const input = (p:StudioProject, id:string) => p.rules.inputs.find(i => i.button === id)!;
const shared = (p:StudioProject) => p.scenarios.scenes.filter(s => ['S05','S13'].includes(s.id)).map(s=>s.buttons);

it('P1 and P2 change a physical label and backlight without creating a driver STOP or changing requests', async () => {
  const p = sample();
  const b = buttonSettings(p,'access');
  const q = configureButton(p,'access',{...b, name:{zh:'轮椅专用',en:'Chair call'},
    backlight:{...b.backlight, active:'green'}, quantity:2 });
  expect(q.devices.channels).toEqual(p.devices.channels);
  expect(q.rules.groups).toEqual(p.rules.groups);
  expect(q.sources.records.filter(r => r.owner==='access' && r.field).map(r=>r.field).sort())
    .toEqual(['/backlight/active','/name/en','/name/zh','/quantity']);
  const order = previewOrder(verify(await reopen(q)));
  expect(byId(order.buttons,'access').name.zh).toBe('轮椅专用');
  const sim = new Simulation(order);
  sim.advance(0,[{kind:'press',id:'access'}]);
  expect(sim.backlight('access')).toBe('green');
  expect(configureButton(p,'access',b)).toBe(p);
  for (const v of [{quantity:0},{group:'gone'},{name:{zh:'',en:'empty'}},{linked:['gone']},{script:'x'}])
    expect(()=>configureButton(p,'access',{...b,...v})).toThrow();
  expect(()=>configureButton(p,'out2',{...buttonSettings(p,'out2'),group:'open-in2'})).toThrow(/开门/);
  expect(()=>buttonSettings(p,'driver')).toThrow();
  expect(()=>configureButton(setInstallation(p,'access','absent'),'access',b)).toThrow(/实装/);
});

it('P3 checks the exact mapped reference and only restores the requested field', async () => {
  const p = sample(), q = verify(referenceOrder(p,'FOLLOW-BUTTON'));
  const id = q.studio.mapping!.find(m=>m.from==='stop')!.to;
  const b = buttonSettings(q,id);
  const changed = configureButton(q,id,{...b, quantity:7,backlight:{...b.backlight,ready:'red'}});
  expect(()=>restoreButtonField(changed,id,'quantity',sample())).toThrow();
  expect(()=>restoreButtonField(p,'stop','quantity',p)).toThrow();
  const saved = await reopen(restoreButtonField(changed,id,'quantity',p));
  expect(buttonSettings(saved,id)).toMatchObject({quantity:12,backlight:{ready:'red'}});
  expect(saved.sources.records.find(r=>r.owner===id && r.field==='/quantity')?.overridden).toBe(false);
});

it('separates display, logical duplicate handling and linked illumination, conserves units, rejects non-equivalent merges', async () => {
  const p = sample();
  const {project:split,id} = splitButton(p,'stop',4);
  expect(buttonSettings(split,id).quantity).toBe(4);
  const mount = byId(split.vehicle.mounts,byId(split.devices.buttons,id).mountId);
  expect([mount.u,mount.height]).not.toEqual([.16,1220]);
  expect(buttonSettings(split,'stop').quantity).toBe(8);
  expect(equivalentButtons(split,'stop',id)).toBe(true);
  expect(input(split,id).group).toBe('ordinary');
  expect(()=>configureScene(split,'S01',['stop',id])).toThrow(/代表/);
  expect(()=>splitButton(split,id,4)).toThrow();
  const edited = configureButton(split,id,{...buttonSettings(split,id), group:'accessible',linked:['stop','combo']});
  expect(equivalentButtons(edited,'stop',id)).toBe(false);
  expect(()=>mergeButtons(edited,'stop',id)).toThrow(/等效/);
  expect(byId(edited.scenarios.scenes,'S01').buttons).toEqual(['stop',id]);
  expect(shared(edited)).toEqual([['combo'],['combo']]);
  const sim = new Simulation(previewOrder(verify(await reopen(edited))));
  sim.advance(0,[{kind:'press',id}]);
  expect(sim.backlight('combo')).toBe('red');
  sim.advance(10,[{kind:'press',id:'access'}]);
  expect(sim.requests.map(r=>r.group)).toEqual(['accessible']);
  expect(sim.events.filter(e=>e.kind==='repeat')).toHaveLength(1);
  const merged = await reopen(mergeButtons(split,'stop',id));
  expect(buttonSettings(merged,'stop').quantity).toBe(12);
  expect(merged.devices.buttons.some(b=>b.id===id)).toBe(false);
  expect(merged.studio.removed?.some(b=>b.id===id)).toBe(true);
  expect(previewOrder(verify(merged)).buttons).toHaveLength(p.devices.buttons.length);
});

it('responds to a changed backlight or press rule even when both physical inputs still share their request', () => {
  const {project,id} = splitButton(sample(),'stop',2);
  const b = buttonSettings(project,id);
  const q = configureButton(project,id,{...b,backlight:{...b.backlight,active:'dark'}});
  expect(byId(q.scenarios.scenes,'S01').buttons).toEqual(['stop',id]);
  expect(equivalentButtons(q,id,'stop')).toBe(false);
  expect(byId(configureButton(q,id,b).scenarios.scenes,'S01').buttons).toEqual(['stop']);
  project.rules.logic.push({id:'custom', trigger:'press',scope:[id],when:{kind:'power',on:true},mode:'match',
    priority:3,hit:[{kind:'request',id:'accessible'}],miss:[]});
  expect(equivalentButtons(project,id,'stop')).toBe(false);
});

it('does not collapse existing representatives on unrelated edits or merge hardware with different available scenes',()=>{
  const {project:p,id} = splitButton(sample(),'stop',2);
  byId(p.scenarios.scenes,'S01').buttons.push(id);
  const q = configureButton(p,'stop',{...buttonSettings(p,'stop'),quantity:9});
  expect(byId(q.scenarios.scenes,'S01').buttons).toEqual(['stop',id]);
  const altered = structuredClone(p);
  altered.rules.inputs.push({...input(altered,id),id:'ambiguous'});
  expect(()=>buttonSettings(altered,id)).toThrow(/绑定/);
  const hardware = byId(p.vehicle.mounts,byId(p.devices.buttons,id).mountId);
  hardware.door = 'D3';
  p.vehicle.doors[2]!.section='rear';
  expect(()=>mergeButtons(p,'stop',id)).toThrow(/场景/);
});
