import { expect, it } from 'vitest';
import { byId, Simulation } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import {
  addRequest, configureRequest, createOrder, feedbackPaths, lampDefaults, ordinaryPreset, previewOrder,
  requestSettings, setInstallation, type RequestSettings, type StudioProject,
} from '@cv/project';
import { sampleResources } from '../../tools/m3-sample';
import { eventCount, flow, pressStop, silent, step } from '../../tools/m3-cases';
import { reopen, sample, verify } from './m5-orders';

const press = (id='stop') => ({kind:'press',id} as const);
const door = (id='D1',open=true) => ({kind:'door',id,open} as const);
const simulate = (p:StudioProject,open:string[]=[]) =>
  new Simulation(previewOrder(verify(p)),{power:true,open,on:[],obstructed:[]});
function edit(p:StudioProject,props:Partial<RequestSettings>,id='ordinary') {
  return configureRequest(p,id,{...requestSettings(p,id),...props});
}

it('TEST-001 selects the two-door preset, clears on motion or fully open and applies all four repeat settings',async()=>{
  const p = createOrder({number:'REPEAT-2',layout:'solo-2',language:'zh'},sampleResources());
  const other = edit(p,{clear:['D2'],whenOpenMs:null,sound:null,lights:[]});
  const q = await reopen(configureRequest(other,'ordinary',ordinaryPreset(other,'ordinary')));
  const sim = simulate(q);
  sim.advance(0,[press()]); sim.advance(800,[press()]);
  expect(sim.channels).toEqual(['bell','driver']);
  expect(sim.events.filter(e=>e.kind==='ring')).toHaveLength(1);
  sim.advance(900,[door()]);
  expect(sim.channels).toEqual([]);
  const late = simulate(edit(q,{at:'opened',clear:['D2']}));
  late.advance(0,[press()]); late.advance(100,[door()]);
  late.advance(2100,[door('D2')]); late.advance(3499);
  expect(late.channels).toEqual(['bell','driver']);
  late.advance(3500);
  expect(late.channels).toEqual([]);
  for (const ring of [false,true]) for (const retime of [false,true]) {
    const run = simulate(edit(q,{repeat:{ring,retime,refresh:false}}),['D1']);
    run.advance(0,[press()]); run.advance(800,[press()]);
    const until = retime ? 2100 : 1300;
    run.advance(until-1);
    expect(run.channels).toEqual(['bell','driver']);
    run.advance(until);
    expect(run.channels).toEqual([]);
    expect(run.events.filter(e=>e.kind==='ring')).toHaveLength(ring ? 2 : 1);
  }
  for (const onClosing of ['finish','release','next-opening'] as const) {
    const run = simulate(edit(q,{onClosing}),['D1']);
    run.advance(0,[press()]); run.advance(500,[door('D1',false)]);
    expect(run.channels.length).toBe(onClosing==='release' ? 0 : 2);
    run.advance(3499);
    expect(run.channels.length).toBe(onClosing==='next-opening' ? 2 : 0);
    run.advance(3501,[door()]);
    expect(run.channels).toEqual([]);
  }
});

it.each([false, true])('M3-12 observes short request retiming with both lamps excluded, retime=%s', async retime => {
  const p = sample();
  const settings = requestSettings(p, 'ordinary');
  settings.repeat.retime = retime;
  settings.lights.forEach(lamp => { lamp.retime = false; });
  const o = previewOrder(await reopen(verify(configureRequest(p, 'ordinary', settings))));
  o.initial.open = ['D1'];
  o.flows = [flow(o, [
    step('first', pressStop, 0, eventCount('accepted', 'ordinary')),
    step('again', pressStop, 800, silent),
  ])];
  const run = new DemoRun(o, 'test-flow', 'batch');
  run.advance(1800);
  const { engine, rows } = run;
  expect(engine.events.filter(e => e.kind === 'off').map(e => e.at)).toEqual([1300, 1300]);
  expect(engine.backlight('stop')).toBe(retime ? 'red' : 'green');
  expect(rows[1]!.result).toBe(retime ? 'difference' : 'pass');
  const resets = engine.events.filter(e => e.kind === 'retime');
  expect(resets).toHaveLength(retime ? 1 : 0);
  if (!retime) return;
  const repeat = engine.events.find(e => e.kind === 'repeat')!;
  expect(resets[0]).toMatchObject({ at: 800, subject: 'ordinary', instance: repeat.instance,
    command: repeat.command, parents: [repeat.id], previous: 1300, value: 1300 });
  expect(rows[1]!.checks[0]).toMatchObject({ reason: 'extra', actual: 1, evidence: [resets[0]!.id] });
  engine.advance(2100);
  expect(engine.events.find(e => e.kind === 'released')).toMatchObject({ at: 2100, parents: [resets[0]!.id] });
});

it('M3-12 distinguishes the request timer from each lamp timer in a count check', () => {
  const o = previewOrder(sample());
  o.initial.open = ['D1'];
  const group = byId(o.groups, 'ordinary');
  group.repeat.retime = true;
  const targets = [group.id, ...group.lights.map(l => l.id)];
  o.flows = [flow(o, [
    step('first', pressStop, 0, eventCount('accepted', group.id)),
    step('again', pressStop, 800, ...targets.map(id => ({
      kind: 'count', scope: 'caused', target: { event: 'retime', id }, count: 1, within: 0,
    } as const))),
  ])];
  const run = new DemoRun(o, 'test-flow', 'batch');
  run.advance(800);
  expect(run.rows[1]!.checks.map(c => c.actual)).toEqual([1, 1, 1]);
});

it('TEST-013 and TEST-020 extend only live, eligible demands, keeping original identities and controls',async()=>{
  const p = sample();
  const before = byId(p.rules.groups,'ordinary');
  for (const ms of [1000,3000]) {
    const q = await reopen(edit(p,{repeat:{retime:true,ring:false,refresh:false},lights:[
      {...lampDefaults('bell'),ms,retime:ms===1000},{...lampDefaults('driver'),ms:3000},
    ]}));
    expect(byId(q.rules.groups,'ordinary').lights.map(l=>l.id)).toEqual(before.lights.map(l=>l.id));
    for (const repeat of [false,true]) {
      const run = simulate(q);
      run.advance(0,[press()]); run.advance(2000,repeat?[press()]:[]);
      expect(run.channels.includes('bell')).toBe(ms===3000);
      run.advance(3000);
      expect(run.channels).toEqual(repeat?['driver']:[]);
      run.advance(5000);
      expect(run.channels).toEqual([]);
      expect(run.events.filter(e=>e.kind==='ring')).toHaveLength(1);
      expect(run.events.filter(e=>e.kind==='off').map(e=>e.at)).toEqual([ms,repeat?5000:3000]);
    }
    const reset = edit(q,{lights:[lampDefaults('bell'),lampDefaults('driver')]});
    expect(byId(reset.rules.groups,'ordinary').lights).toEqual(before.lights);
  }
});

it('TEST-002/004 separates two configured groups sharing STOP, a linked lamp, residual release and explicit clear',async()=>{
  const p = sample();
  const q = await reopen(edit(p,{linked:['combo'],lights:[
    {...lampDefaults('chair'),ms:2000,residual:true},lampDefaults('bell'),lampDefaults('driver'),
  ]}));
  expect(feedbackPaths(q,'chair').map(f=>f.group.id)).toContain('ordinary');
  const run = simulate(q);
  run.advance(0,[press()]);
  expect(run.backlight('combo')).toBe('red');
  run.advance(100,[press('access')]);
  run.advance(500,[door()]);
  expect(run.demands.filter(d=>d.channel==='driver').map(d=>d.group)).toEqual(['accessible']);
  expect(run.channels).toEqual(['chair','driver']);
  run.advance(600,[door('D2')]);
  expect(run.channels).toEqual(['chair']);
  run.advance(650,[press('combo')]); run.advance(2000);
  expect(run.channels).toEqual(['chair','pram-light','driver']);
  expect(run.demands.filter(d=>d.channel==='chair').map(d=>d.group)).toEqual(['boarding']);
  run.advance(2100,[{kind:'clear'}]);
  expect(run.channels).toEqual([]);
  expect(run.requests).toEqual([]);
});

it('edits buzzer overlap, counting, door demands and standalone requests with explicit source review',async()=>{
  const p = sample();
  for (const overlap of ['restart','ignore','queue'] as const) {
    const q = edit(p,{sound:{ms:200,count:2,gapMs:50,overlap},repeat:{ring:true,retime:false,refresh:false}});
    const run = simulate(q);
    run.advance(0,[press()]);run.advance(100,[press()]);run.advance(1000);
    expect(run.events.filter(e=>e.kind==='ring').map(e=>e.at)).toEqual(
      overlap==='queue'?[0,250,450,700]:overlap==='ignore'?[0,250]:[0,100,350]);
    expect(run.ringing).toBe(false);
  }
  const result = addRequest(p,{zh:'换乘提示',en:'Transfer requested'});
  const settings = requestSettings(result.project,result.id);
  expect(settings.lights).toEqual([]);
  expect(()=>previewOrder(result.project)).toThrow(/待核实/);
  expect(()=>addRequest(result.project,{zh:'换乘提示',en:'Something else'})).toThrow();
  expect(byId((await reopen(result.project)).rules.groups,result.id).name.en).toBe('Transfer requested');
  const permission = edit(p,{requires:[{id:'enable',on:true}]},'ordinary');
  const gated = simulate(permission);
  gated.advance(0,[press()]);
  expect(gated.requests).toEqual([]);
  gated.advance(1,[{kind:'switch',id:'enable',on:true},press()]);
  expect(gated.requests.map(r=>r.group)).toEqual(['ordinary']);
  expect(()=>edit(setInstallation(permission,'enable','absent'),{whenOpenMs:500})).toThrow(/实装/);
  const q = edit(p,{operate:{door:'D1',source:'inside'},clear:['D2'],sound:{count:'continuous',ms:200,gapMs:0,overlap:'restart'}});
  const run = simulate(q);
  run.advance(0,[press()]);run.advance(2001);
  expect(run.ringing).toBe(true);
  expect(run.events.filter(e=>e.kind==='opening').map(e=>e.subject)).toEqual(['D1']);
  run.advance(3000,[door('D2')]);
  expect(run.ringing).toBe(false);
});

it('rejects unbounded residuals, unknown or duplicate outputs, missing devices, mismatched door keys and injected actions',()=>{
  const p = sample(), before = structuredClone(p);
  const lamp = lampDefaults('bell');
  expect(edit(p,{})).toBe(p);
  expect(()=>edit(p,{lights:[{...lamp,residual:true}]})).toThrow(/有限/);
  for (const invalid of [{lights:[lamp,lamp]},{lights:[{...lamp,channel:'gone'}]},{lights:[{...lamp,id:'override'}]},
    {script:'open'},{clear:['missing']},{linked:['unknown']},{requires:[{id:'gone',on:true}]},{whenOpenMs:0}])
    expect(()=>edit(p,invalid)).toThrow();
  expect(()=>edit(p,{operate:null},'open-out2')).toThrow(/开门/);
  expect(()=>edit(setInstallation(p,'driver','absent'),{whenOpenMs:1000})).toThrow(/实装/);
  expect(p).toEqual(before);
});

it('requires verification for the edited output, with no source or value changes to sibling outputs',async()=>{
  const p = sample();
  const g = byId(p.rules.groups,'ordinary');
  const original = structuredClone(p);
  const v = requestSettings(p,'ordinary');
  v.lights[1]!.ms = 3300;
  const q = await reopen(configureRequest(p,'ordinary',v));
  for (const key of [g.lights[0]!.id,g.sound!.id]) {
    expect(q.sources.records.filter(r=>r.owner===key)).toEqual(p.sources.records.filter(r=>r.owner===key));
  }
  expect(q.sources.records.find(r=>r.owner===g.lights[1]!.id && r.field==='/ms')).toMatchObject({
    checkedValue:3300,reference:null,state:'pending',overridden:true,
  });
  expect(p).toEqual(original);
});
