import { expect, it } from 'vitest';
import { checkEngineering, confirmSources, createOrder, inspectBatch, previewOrder, reconnect, replacements,
  type StudioProject } from '@cv/project';
import { inventory } from '../../packages/project/src/exchange-map';
import { getField, syncRecords, writeLink } from '../../packages/project/src/order-records';
import { sampleResources } from '../../tools/resource-catalog';

const project = () => createOrder({number:'REPAIR',layout:'solo-3',language:'zh'},sampleResources());

function lose(p:StudioProject, owner:string, field:string, expected:string) {
  const item = inventory(p).find(x=>x.id===owner)!;
  const id = getField(item.node,field);
  if (typeof id!=='string') throw Error('Need a real relationship');
  const gap = {owner,field,target:'former-'+id,expected,reason:'synthetic removal'};
  writeLink(item.node,field,gap.target);
  p.sources.pending.push(gap);
  p.sources.records.push({...p.sources.records[0]!,id:'source-repair',owner,field,current:item.path+field,
    checkedValue:gap.target,reference:null,overridden:false,state:'pending'});
  checkEngineering(p);
  return {gap,id};
}

function repair(p:StudioProject, owner:string, field:string, expected:string, other:string) {
  const {gap,id} = lose(p,owner,field,expected);
  expect.soft(replacements(p,gap).map(t=>t.id)).toEqual([id]);
  expect(()=>reconnect(p,gap,other)).toThrow(/不兼容/);
  expect(p.sources.pending).toEqual([gap]);
  const q = reconnect(p,gap,id);
  expect(q.sources.pending).toEqual([]);
  expect(previewOrder(confirmSources(q,inspectBatch(q).map(t=>t.id),'physical verification')).id).toBe('REPAIR');
}

for (const role of ['button','switch','indicator','obstruction','buzzer'] as const)
  it('repairs only the '+role+' type of the exact installed resource version',()=>{
    const p = project();
    const {buttons,switches,channels,sensors,buzzer,types} = p.devices;
    const device = {button:buttons[0]!, switch:switches[0]!, indicator:channels[0]!, obstruction:sensors[0]!, buzzer}[role];
    types.push({role,id:'type-old',version:'wrong'});
    syncRecords(p);
    repair(p,device.id,'/type','DeviceType','type-old');
  });

it('excludes geometry and phrase resources from a buzzer repair',()=>{
  const p = project();
  repair(p,p.devices.buzzer.id,'/sound','Asset','phrases');
});

it('requires the obstruction sensor and policy to belong to the same door',()=>{
  const p = project();
  const policy = p.rules.policies.find(r=>r.sensor)!;
  const other = p.devices.sensors.find(s=>s.door!==policy.door)!;
  repair(p,policy.id,'/sensorId','Obstruction',other.id);
});

it('offers only a button without another input binding',()=>{
  const p = project();
  repair(p,p.rules.inputs[0]!.id,'/button','Button',p.rules.inputs[1]!.button);
});

it('keeps scene representatives valid for the requested function and door',()=>{
  repair(project(),'S01','/buttons/0','Button','access');
});

it('keeps the door input and operating group on the same door and side',()=>{
  const p = project();
  const b = p.devices.buttons.find(b=>b.service==='door')!;
  const input = p.rules.inputs.find(i=>i.button===b.id)!;
  repair(p,input.id,'/group','RequestGroup','ordinary');
});

it('retains a mismatched declared target kind for inspection instead of linking an arbitrary object',()=>{
  const p = project();
  const {gap} = lose(p,p.devices.buttons[0]!.id,'/type','Switch');
  expect(replacements(p,gap)).toEqual([]);
  expect(()=>reconnect(p,gap,p.devices.switches[0]!.id)).toThrow(/不兼容/);
});
