import { expect, it } from 'vitest';
import {
  monitorReply, monitorRequest, observation, parseCustomer, readObservation, Simulation, type ObservationRequest,
} from '@cv/core';
import { createOrder, feedbackPaths, previewOrder } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';

const order = () => createOrder({ number:'TEST-04', language:'zh', layout:'solo-3' },studioResources());
const start = () => new Simulation(previewOrder(order()));

it('D3 reads shared demands from the real engine including their own expiry and last clearing reason', () => {
  const sim = start();
  sim.advance(10,[{kind:'press',id:'stop'},{kind:'press',id:'access'}]);
  const original = sim.snapshot();
  const view = observation(sim,'driver');
  expect(view.active).toBe(true);
  expect(view.rows.map(r=>[r.group,r.buttons,r.remaining])).toEqual([
    ['ordinary',['stop'],null], ['accessible',['access'],null],
  ]);
  expect(sim.snapshot()).toEqual(original);
  expect(observation(sim,null).rows[0]).toMatchObject({ group:'accessible', buttons:['access'], state:'sounding',remaining:300 });
  sim.advance(115,[{kind:'door',id:'D1',open:true}]);
  const after = observation(sim,'driver');
  expect(after.active).toBe(true);
  expect(after.rows.map(r=>r.group)).toEqual(['accessible']);
  expect(after.last).toMatchObject({group:'ordinary',reason:'opening',at:115});
  sim.advance(2500,[{kind:'clear'}]);
  expect(observation(sim,'driver')).toMatchObject({active:false,rows:[],last:{group:'accessible',reason:'clear'}});
  sim.advance(2520,[{kind:'press',id:'stop'}]);
  sim.advance(2700);
  expect(observation(sim,'driver').rows[0]).toMatchObject({remaining:1120});
  sim.advance(3820);
  expect(observation(sim,'driver')).toMatchObject({active:false,last:{reason:'elapsed',at:3820}});
  expect(()=>observation(sim,'unknown')).toThrow();
});

it.each(['freeze','continue'] as const)('D3 separates a short request from the lamp under %s feedback', clock => {
  const data = previewOrder(order());
  data.initial.open = ['D1'];
  const g = data.groups.find(g => g.id === 'ordinary')!;
  Object.assign(g.lights.find(l => l.channel === 'driver')!, { ms: 5000, residual: false });
  data.retention = [
    { kind:'active', id:g.id, clock:'freeze', resume:'restore' },
    { kind:'feedback', id:g.id, clock, resume:'restore' },
  ];
  const sim = new Simulation(parseCustomer(data));
  sim.advance(100,[{kind:'press',id:'stop'}]);
  sim.advance(300);
  expect(observation(sim,'driver').rows[0]).toMatchObject({ requestRemaining:1100, remaining:4800 });
  sim.advance(400,[{kind:'power',on:false}]);
  sim.advance(1000);
  expect(observation(sim,'driver')).toMatchObject({active:false, rows:[
    { state:'retained', requestRemaining:1000, remaining:clock === 'freeze' ? 4700 : 4100 },
  ]});
  sim.advance(1100,[{kind:'power',on:true}]);
  sim.advance(2099);
  expect(observation(sim,'driver').rows[0]).toMatchObject({ state:'lamp', requestRemaining:1, remaining:clock === 'freeze' ? 3701 : 3001 });
  sim.advance(2100);
  expect(observation(sim,'driver')).toMatchObject({active:false,rows:[],last:{reason:'elapsed',at:2100}});
});

it('D3 distinguishes a residual lamp from a new request to the same channel and shows the original clearing reason', () => {
  const data = previewOrder(order());
  const ordinary = data.groups.find(g => g.id === 'ordinary')!;
  Object.assign(ordinary.lights.find(l => l.channel === 'driver')!, { ms: 5000, residual: true });
  const sim = new Simulation(parseCustomer(data));
  sim.advance(100, [{ kind: 'press', id: 'stop' }]);
  sim.advance(490, [{ kind: 'door', id: 'D1', open: true }]);
  sim.advance(530, [{ kind: 'press', id: 'stop' }]);
  const result = observation(sim, 'driver');
  expect(result.active).toBe(true);
  expect(result.rows).toMatchObject([
    { group: 'ordinary', remaining: 4570, released: { at: 490, reason: 'opening' }, buttons: ['stop'] },
    { group: 'ordinary', remaining: 5000, released: null, buttons: ['stop'] },
  ]);
  expect(result.rows[0]!.instance).not.toBe(result.rows[1]!.instance);
  sim.advance(5100);
  expect(observation(sim, 'driver')).toMatchObject({ active: true, rows: [{ remaining: 430 }], last: { reason: 'elapsed' } });
  sim.advance(5530);
  expect(observation(sim, 'driver')).toMatchObject({ active: false, rows: [], last: { at: 5530, reason: 'elapsed' } });
});

it('D3 separates configured inputs and rule branches from the actual press and effective rule', () => {
  const p = order();
  const logic = { id:'R8', trigger:'press', scope:['stop'], when:{kind:'power',on:true}, mode:'match',
    priority:90, hit:[{kind:'request',id:'accessible'}], miss:[] } as const;
  const rule = structuredClone({ ...logic, scope:[...logic.scope], hit:[...logic.hit], miss:[] });
  p.rules.logic.push(rule);
  const configured = feedbackPaths(p,'chair');
  expect(configured.map(r=>r.group.id)).toEqual(['accessible','boarding']);
  expect(configured[0]!.buttons.map(b=>b.id)).toEqual(['access']);
  expect(configured[0]!.triggers.map(b=>b.id)).toEqual(['stop']);
  expect(configured[0]!.rules.map(r=>r.id)).toEqual(['R8']);
  expect(feedbackPaths(p,p.devices.buzzer.id).some(r=>r.group.id==='ordinary')).toBe(true);
  const data = previewOrder(order());
  data.rules = [rule];
  const sim = new Simulation(parseCustomer(data));
  sim.advance(5,[{kind:'press',id:'stop'}]);
  const actual = observation(sim,'chair');
  expect(actual.rows).toHaveLength(1);
  expect(actual.rows[0]).toMatchObject({group:'accessible',buttons:['stop'],rules:['R8'],remaining:null});
});

it('D3 keeps the origin of a live demand separate from later buttons on the same request', () => {
  const data = previewOrder(order());
  data.buttons.push({ ...data.buttons[0]!, id:'other-stop' });
  const sim = new Simulation(parseCustomer(data));
  sim.advance(2,[{kind:'press',id:'stop'}]);
  sim.advance(24,[{kind:'press',id:'other-stop'}]);
  for (const id of ['driver',null]) {
    expect(observation(sim,id).rows[0]).toMatchObject({
      group:'ordinary', buttons:['stop'], participants:['stop','other-stop'],
    });
  }
});

it('D3 shows all equal-priority causes of the selected demand and omits the losing and unrelated branches', () => {
  const data = previewOrder(order());
  data.rules = [
    { id:'lower', priority:1 }, { id:'winner-a', priority:10 },
    { id:'winner-b', priority:10 }, { id:'elsewhere', priority:20 },
  ].map(r => ({
    ...r, trigger:'press', scope:['stop'], when:{ kind:'power', on:true }, mode:'match',
    hit:[{ kind:'request', id:r.id==='elsewhere' ? 'with-pram' : 'accessible' }], miss:[],
  }));
  const sim = new Simulation(parseCustomer(data));
  sim.advance(5,[{kind:'press',id:'stop'}]);
  expect(observation(sim,'chair').rows[0]).toMatchObject({ buttons:['stop'], rules:['winner-a','winner-b'] });
  expect(observation(sim,'pram-light').rows[0]?.rules).toEqual(['elsewhere']);
});

it('D3 distinguishes a restarted buzzer on a repeat from expiry of the replacement tone', () => {
  const data = previewOrder(order());
  const group = data.groups.find(g => g.id==='ordinary')!;
  group.repeat.ring = true;
  const sim = new Simulation(parseCustomer(data));
  sim.advance(10,[{kind:'press',id:'stop'}]);
  sim.advance(20,[{kind:'press',id:'stop'}]);
  expect(observation(sim,null)).toMatchObject({ active:true, last:{ group:'ordinary', at:20, reason:'replaced' } });
  sim.advance(320);
  expect(observation(sim,null)).toMatchObject({ active:false, last:{ group:'ordinary', at:320, reason:'elapsed' } });
});

it('D3 keeps the original press visible through a sound queue and a gap, including the next pulse', () => {
  const data = previewOrder(order());
  const group = data.groups.find(g => g.id==='accessible')!;
  group.sound = { count:2, ms:150, gapMs:60, overlap:'queue' };
  const sim = new Simulation(parseCustomer(data));
  sim.advance(10,[{kind:'press',id:'stop'}]);
  sim.advance(20,[{kind:'press',id:'access'}]);
  expect(observation(sim,null).rows[1]).toMatchObject({ group:'accessible',buttons:['access'],state:'queued' });
  for (const [time,state,remaining] of [[310,'sounding',150],[460,'gap',60],[520,'sounding',150]] as const) {
    sim.advance(time);
    expect(observation(sim,null).rows[0]).toMatchObject({group:'accessible',buttons:['access'],state,remaining});
  }
  sim.advance(670);
  expect(observation(sim,null)).toMatchObject({ rows:[],last:{group:'accessible',reason:'elapsed'} });
});

it('D3 rejects a stale session, mismatched projection, another frame, a repeated sequence and command-shaped data', () => {
  const request: ObservationRequest = {
    type:'cv-observe-v1',session:crypto.randomUUID(),fingerprint:'0'.repeat(64),order:'TEST-04',output:'driver',sequence:12,
  };
  const target = {};
  const reply = { ...request,type:'cv-observation-v1', status:'free', data:observation(start(),'driver') };
  const envelope = (data:unknown, source:unknown=target, origin='null') => ({data,source,origin});
  expect(monitorRequest.safeParse(request).success).toBe(true);
  expect(monitorRequest.safeParse({ ...request,run:'open' }).success).toBe(false);
  expect(monitorReply.safeParse(reply).success).toBe(true);
  const accept = (event:ReturnType<typeof envelope>) => readObservation(request,target,event);
  expect(accept(envelope(reply))?.data.power).toBe(true);
  expect(accept(envelope(reply,{}))).toBeNull();
  expect(accept(envelope(reply,target,'https://invalid.example'))).toBeNull();
  for (const patch of [{ type:'cv-ready-v1' },{ session:crypto.randomUUID() },{ fingerprint:'a'.repeat(64) },
    { order:'other' },{ sequence:11 },{ output:null },{ read:'/wrong' },{ data:{ ...reply.data,now: -1 } },
    { data:{ ...reply.data, key:'NO' } }])
    expect(accept(envelope({ ...reply,...patch }))).toBeNull();
});
