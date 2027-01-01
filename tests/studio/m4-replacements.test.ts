import { expect, it } from 'vitest';
import { checkEngineering, confirmSources, createOrder, inspectBatch, openEngineering, previewOrder, reconnect, replacements,
  type StudioProject } from '@cv/project';
import { inventory } from '../../packages/project/src/exchange-map';
import { getField, syncRecords, writeLink } from '../../packages/project/src/order-records';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';
import { pendingMountDoor } from './pending-mount-door';

const project = () => createOrder({number:'REPAIR',layout:'solo-3',language:'zh'},sampleResources());

function lose(p:StudioProject, owner:string, field:string, expected:string) {
  const item = inventory(p).find(x=>x.id===owner)!;
  const id = getField(item.node,field);
  if (typeof id!=='string') throw Error('Need a real relationship');
  const gap = {owner,field,target:'former-'+id,expected,reason:'synthetic removal'};
  writeLink(item.node,field,gap.target);
  p.sources.pending.push(gap);
  p.sources.records.push({...p.sources.records[0]!,id:'source-repair-'+p.sources.pending.length,owner,field,current:item.path+field,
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

function checked(p:StudioProject) {
  expect(p.sources.pending).toHaveLength(0);
  return previewOrder(confirmSources(p,inspectBatch(p).map(r=>r.id),'checked against vehicle'));
}

it('keeps a missing mount door repairable when its leaf still identifies a unique parent', async () => {
  const source = pendingMountDoor();
  const bytes = await packageSample(source);
  const file = await openEngineering(bytes, sampleResources());
  expect(file.status).toBe('pending');
  if (file.status !== 'pending') throw Error('Expected an editable draft');
  const p = file.project;
  const gap = p.sources.pending[0]!;
  expect(p.sources.pending).toEqual(source.sources.pending);
  expect(() => previewOrder(p)).toThrow(/former-centre/);
  expect(replacements(p, gap).map(r => r.id)).toEqual(['centre']);
  expect(() => reconnect(p, gap, 'tail')).toThrow(/不兼容/);
  const repaired = reconnect(p, gap, 'centre');
  expect(repaired.sources.records.find(r => r.owner === gap.owner && r.field === gap.field)?.state).toBe('pending');
  expect(checked(repaired).buttons.find(b => b.id === 'centre-pad')).toMatchObject({ door: 'centre', leaf: 2 });
  expect(p.sources.pending).toEqual([gap]);
  expect(repaired.verification).toEqual(p.verification);
  expect(bytes).toEqual(await packageSample(source));
});

it('rejects an untracked missing parent and a known door that does not own the leaf', async () => {
  const missing = pendingMountDoor();
  missing.sources.pending = [];
  await expect(openEngineering(await packageSample(missing), sampleResources())).rejects.toThrow(/former-centre/);
  const noReview = pendingMountDoor();
  noReview.sources.records.find(r => r.id === 'review-missing-door')!.state = 'verified';
  await expect(openEngineering(await packageSample(noReview), sampleResources())).rejects.toThrow(/former-centre/);
  for (const [wrong, reason] of [['tail', /门扇父级/], ['centre-leaf-2', /安装门区/]] as const) {
    const p = makeSample();
    p.vehicle.mounts.find(m => m.id === 'mount-centre-pad')!.door = wrong;
    await expect(openEngineering(await packageSample(p), sampleResources())).rejects.toThrow(reason);
  }
});

it('repairs an unresolved door before its missing leaf, preserving both location reviews',()=>{
  const p = project();
  const mount = p.vehicle.mounts.find(m=>m.id==='mount-out2')!;
  const leaf = lose(p,mount.id,'/leaf','Leaf');
  const door = lose(p,mount.id,'/door','Door');
  expect(replacements(p,leaf.gap)).toEqual([]);
  expect(replacements(p,door.gap).map(t=>t.id)).toEqual(['D2']);
  const q = reconnect(p,door.gap,'D2');
  expect(q.sources.pending).toEqual([leaf.gap]);
  expect(replacements(q,leaf.gap).map(t=>t.id)).toEqual(['D2-leaf-1','D2-leaf-2']);
  expect(()=>reconnect(q,leaf.gap,'D3-leaf-1')).toThrow(/不兼容/);
  const button = checked(reconnect(q,leaf.gap,'D2-leaf-2')).buttons.find(b=>b.id==='out2');
  expect(button).toMatchObject({door:'D2',leaf:2});
  expect(p.sources.pending).toHaveLength(2);
});

for (const direction of ['front','rear'] as const) for (const field of ['/mountId','/door'] as const)
  it('keeps an active '+direction+' stop representative in its own section when repairing '+field,()=>{
    const p = createOrder({number:'ART',layout:'artic-4',language:'en'},sampleResources());
    const button = direction==='front' ? 'stop' : 'rear-stop';
    const wrong = direction==='front' ? 'rear-stop' : 'stop';
    const {gap,id} = field==='/door' ? lose(p,'mount-'+button,field,'Door') : lose(p,button,field,'MountZone');
    const other = field==='/door' ? (direction==='front' ? 'D3' : 'D1') : 'mount-'+wrong;
    const candidates = replacements(p,gap).map(x=>x.id);
    expect(candidates).toContain(id);
    expect(candidates).not.toContain(other);
    expect(()=>reconnect(p,gap,other)).toThrow(/不兼容/);
    expect(checked(reconnect(p,gap,id)).id).toBe('ART');
  });

it('repairs the operating door from its bound input and preserves the outside position',()=>{
  repair(project(),'open-out2','/operate/door','Door','D3');
});

it('allows the two sides of a missing sensor and policy door to be repaired without a circular dependency',()=>{
  const p = project();
  const sensor = lose(p,'beam-D2','/door','Door');
  const policy = lose(p,'policy-D2','/door','Door');
  for (const [first,second] of [[sensor,policy],[policy,sensor]] as const) {
    expect(replacements(p,first.gap).map(x=>x.id)).toEqual(['D2']);
    const q = reconnect(p,first.gap,'D2');
    expect(replacements(q,second.gap).map(x=>x.id)).toEqual(['D2']);
    expect(checked(reconnect(q,second.gap,'D2')).id).toBe('REPAIR');
  }
});

async function orbit() {
  const opened = await openEngineering(await packageSample(makeSample()),sampleResources());
  if (opened.status!=='ready') throw Error('complete M3 sample required');
  return opened.project;
}

for (const [owner,field,expected,wrong] of [
  ['retain-waiting-joint-pad-call','/value/id','RequestGroup','aisle-pad-call'],
  ['selection','/selected/0','Flow','case-tail-hit-sequence'],
  ['care-detect','/command/id','Door','entry'],
] as const) it('keeps incompatible '+expected+' references out of the M3 '+owner+' repair',async()=>{
  const p = await orbit();
  const {gap,id} = lose(p,owner,field,expected);
  const options = replacements(p,gap).map(r=>r.id);
  expect(options).toContain(id);
  expect(options).not.toContain(wrong);
  expect(()=>reconnect(p,gap,wrong)).toThrow(/不兼容/);
  for (const candidate of options) expect(checked(reconnect(p,gap,candidate)).id).toBe('ORBIT-417');
});

it('keeps a duration observation within preceding actions in the same flow',async()=>{
  const p = await orbit();
  const flow = p.scenarios.flows.find(f=>f.id==='care')!;
  const step = flow.steps.at(-1)!;
  const action = flow.steps.find(s=>s.command)!;
  const observation = step.checks[0]!;
  observation.expect = {kind:'duration',fromStep:action.id,start:{event:'opened',id:'centre'},
    end:{event:'closing',id:'centre'},ms:4100,within:10000,tolerance:0,scope:'all'};
  const {gap} = lose(p,observation.id,'/expect/fromStep','Step');
  expect(replacements(p,gap).map(t=>t.id)).toEqual(flow.steps.slice(0,-1).filter(s=>s.command).map(s=>s.id));
  expect(checked(reconnect(p,gap,action.id)).id).toBe('ORBIT-417');
});

it('rejects an existing object used as the wrong kind of mounting target', async () => {
  const leaf = makeSample();
  leaf.vehicle.mounts.find(m => m.id === 'mount-centre-pad')!.leaf = 'centre';
  await expect.soft(openEngineering(await packageSample(leaf), sampleResources())).rejects.toThrow(/门扇/);
  const frame = makeSample();
  frame.vehicle.mounts.find(m => m.id === 'mount-centre-rail')!.door = 'centre-leaf-1';
  await expect(openEngineering(await packageSample(frame), sampleResources())).rejects.toThrow(/门区/);
});

it('M6 repairs case targets only when the rule can still establish that specific release order',async()=>{
  const {editCase,makeCase,validationTargets,validateProject}=await import('@cv/project');
  const {zeroDemo}=await import('../../tools/m6-examples');
  const p=zeroDemo();
  const target=validationTargets(p).find(t=>t.goal.branch==='holds'&&t.goal.first.kind==='switch')!;
  const c=makeCase(p,target.goal);
  const copy=editCase(p,c);
  const policy=lose(copy,c.id,'/rule','DoorPolicy');
  const key=lose(copy,c.id,'/first/id','Switch');
  expect.soft(replacements(copy,policy.gap).map(r=>r.id)).toEqual([policy.id]);
  const q=reconnect(copy,policy.gap,policy.id);
  expect.soft(replacements(q,key.gap).map(r=>r.id)).toEqual([key.id]);
  expect(()=>reconnect(q,key.gap,'enable')).toThrow(/不兼容/);
  const ready=reconnect(q,key.gap,key.id);
  expect(ready.verification.cases).toEqual([c]);
  expect((await validateProject(ready)).covered).toBe(false);
});
