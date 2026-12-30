import assert from 'node:assert/strict';
import { byId, Simulation, type Customer, type DemoFlow, type VehicleEvent } from '@cv/core';
import { describeBranches, liveState, previewOrder, replayPath, visitTests, type StudioProject } from '@cv/project';
import { replay } from '@cv/scenario';
import { independentOrder } from './independent-order';
import { digest } from './m3-sample-archive';

// From replay(independentOrder(), id, 'batch') in a separate archive of
// the M3 merge. Anchor the full result, including causes, rows and queue.
const baseline='7eb9a9852b8b7102a39370032b3ad2b8661d909f';
const reference={
  commute:'aa8f058cfe8fe3681bb0b9d793cabd3a9fa6178bcdd293023311c3e615f3bb94',
  release:'938e708505bfd2a5c6a247f0a94dbcd1adac1cab20158a5a4b7d76b30eaf9009',
  care:'60420eb805d74f9fd91ee2a4198a08f74824066901bd831d5f81fc903e1f5818',
  pulse:'8aefc6f07b22ca69597066ae637bc739d9573db0add764990082f5c52fbff12e',
};
export function pinnedTrace(id:string,result:ReturnType<typeof replay>) {
  const hash=digest(JSON.stringify(result));
  assert.equal(hash,reference[id as keyof typeof reference],'M3 reference changed: '+id);
  return hash;
}

// A test-only crosswalk between two vehicles, authored independently of the
// UI output. Fail on an unknown identity. Never infer a threshold from it.
const pairs = {
  entry:'D1',centre:'D2','joint-exit':'D3',tail:'D4','release-key':'enable','buggy-hold':'stroller',
  'blue-rail':'stop','aisle-pad':'access','joint-pad':'out3','centre-pad':'out2','tail-pad':'in4',
  'blue-rail-chime':'ordinary-bell','blue-rail-cab':'ordinary-driver','aisle-pad-mobility':'accessible-chair',
  'aisle-pad-cab':'accessible-driver','centre-rail':'in2','bridge-rail':'in3',
  chime:'bell',cab:'driver',mobility:'chair','blue-rail-call':'ordinary','aisle-pad-call':'accessible',
  'joint-pad-call':'open-out3','centre-pad-call':'open-out2','tail-pad-call':'open-in4',
};
function mapped(id:string) {
  assert.ok(Object.hasOwn(pairs,id),'Unmapped ORBIT object '+id);
  return pairs[id as keyof typeof pairs];
}
export function harborRoute(source:DemoFlow) {
  const flow=structuredClone(source);
  const map=(v:{id:string})=>{v.id=mapped(v.id);};
  for (const k of ['on','open','obstructed'] as const) flow.initial[k]=flow.initial[k].map(mapped);
  for (const s of flow.steps) {
    if (s.command && 'id' in s.command) map(s.command);
    if (s.timing.kind==='wait') visitTests(s.timing.test,t=>{if ('id' in t) map(t);});
    for (const {expect:e} of s.checks) {
      switch(e.kind) {
        case 'count': map(e.target);break;
        case 'duration': map(e.start);map(e.end);break;
        case 'sequence': e.targets.forEach(map);break;
        case 'state': visitTests(e.test,t=>{if ('id' in t) map(t);});break;
      }
    }
  }
  return flow;
}

const modes=['batch','realtime','accelerated','step','next','fast'] as const;
function mappedEvent(e:VehicleEvent) {
  function value(raw:VehicleEvent['value']) {
    if (typeof raw!=='string') return raw;
    switch (e.kind) {
      case 'held': case 'rejected': case 'pending':
        return raw.split(',').map(k=>!k || k==='sensor'?k:mapped(k)).join(',');
      case 'accepted': case 'repeat': case 'demand': case 'withdraw': return mapped(raw);
      default: return raw;
    }
  }
  return {...e,subject:mapped(e.subject),value:value(e.value),previous:value(e.previous)};
}

// These M5 acceptance paths are independent of the four archived M3
// trajectories. Run only against the saved order, without attaching flows.
function harborDoors(order:Customer) {
  const motion=(sim:Simulation,id:string)=>sim.events.filter(e=>e.subject===id &&
    ['opening','opened','closing','closed'].includes(e.kind)).map(e=>[e.kind,e.at]);
  const enable={kind:'switch',id:'enable',on:true} as const;
  const outside={kind:'press',id:'out2'} as const;
  const rear={kind:'press',id:'out3'} as const;
  const front=byId(order.doors,'D2');
  const back=byId(order.doors,'D3');
  assert.deepEqual(order.initial,{power:true,open:[],obstructed:[],on:[]});
  assert.deepEqual([front.outside.memory,back.outside.memory],[0,8600]);
  assert.deepEqual(order.retention,[{kind:'waiting',id:'open-out3',clock:'freeze',resume:'check'}],'HARBOR power policy');
  for (const [name,count] of [['ordinary',1],['accessible',2]] as const)
    assert.deepEqual(byId(order.groups,name).sound,{count,ms:240,gapMs:160,overlap:'queue'});

  // Refresh the 8.6 s window, remove power for 12 s, then grant
  // permission one millisecond before the resumed window expires.
  const power=new Simulation(order);
  power.advance(0,[outside,rear]);
  power.advance(2000,[rear]);
  power.advance(3000,[{kind:'power',on:false}]);
  power.advance(15000);
  const frozen=liveState(power);
  assert.deepEqual(frozen.requests.map(r=>[r.group,r.frozen,r.remaining]),[['open-out3',true,7600]]);
  power.advance(15000,[{kind:'power',on:true}]);
  power.advance(22599,[enable]);
  power.advance(22600,[outside]);
  power.advance(32000);
  assert.deepEqual(motion(power,'D3'),[['opening',22599],['opened',24099],['closing',28799],['closed',31199]]);
  assert.deepEqual(motion(power,'D2'),[['opening',22600],['opened',24300],['closing',28400],['closed',30600]]);

  const inside=new Simulation(order);
  inside.advance(0,[enable,{kind:'press',id:'in2'},{kind:'press',id:'in3'}]);
  inside.advance(11000);
  for (const [id,at] of [['D2',1700],['D3',1500]] as const)
    assert.deepEqual(motion(inside,id),[['opening',0],['opened',at],['closing',at+6600],['closed',10500]],'HARBOR inside '+id);

  const control=new Simulation(order);
  control.advance(0,[enable,{kind:'door',id:'D2',open:true}]);
  control.advance(1800,[outside]);
  assert.equal(control.door('D2').source,'outside','HARBOR takeover');
  const hold=(on:boolean)=>({kind:'switch' as const,id:'stroller',on});
  const beam=(on:boolean)=>({kind:'sensor' as const,id:'D2',on});
  control.advance(3000,[hold(true)]);
  control.advance(4000,[beam(true)]);
  const both=liveState(control);
  control.advance(5000,[hold(false)]);
  control.advance(6000,[beam(false)]);
  control.advance(11200,[beam(true)]);
  assert.equal(control.position('D2'),0.5);
  control.advance(12051,[beam(false)]);
  control.advance(19000);
  assert.deepEqual(motion(control,'D2'),[['opening',0],['opened',1700],['closing',10100],['opening',11200],
    ['opened',12050],['closing',16151],['closed',18351]]);
  return {frozen,power:power.trace(),inside:inside.trace(),both,control:control.trace()};
}

// Attach the pre-existing projections to a transient test input only.
// The saved engineering file must remain an unmodified operator output.
export function checkHarbor(p:StudioProject,frontMotion:'template'|'matched'='matched') {
  const source=independentOrder();
  const order=previewOrder(p);
  assert.equal(order.layout,'artic-4');
  const doors=harborDoors(order);
  const test={...order,flows:source.flows.map(harborRoute)};
  assert.deepEqual(source.flows.map(f=>f.id),Object.keys(reference));
  const routes=source.flows.map(flow=>{
    const expected=replay(source,flow.id,'batch');
    const m3Sha256=pinnedTrace(flow.id,expected);
    const current=replay(test,flow.id,'batch');
    for (const v of [expected,current]) {
      assert.equal(v.rows.length,flow.steps.length);
      assert.ok(v.rows.every(row=>row.result==='pass'),flow.id+' '+JSON.stringify(v.rows));
    }
    assert.equal(current.trace.now,expected.trace.now,flow.id);
    for (const mode of modes.slice(1)) assert.deepEqual(replay(test,flow.id,mode),current);
    const commands=expected.trace.commands.map(c=>({...c,action:'id' in c.action?
      {...c.action,id:mapped(c.action.id)}:c.action}));
    assert.deepEqual(current.trace.commands,commands);
    const base=expected.trace.events.map(mappedEvent);
    const actual=current.trace.events;
    assert.deepEqual(current.rows,expected.rows);
    // The first try uses the vehicle's default 2 s front door motion. Account
    // for its one known timestamp difference, then check the aligned repeat
    // with no timing exclusions. Neither original trace is modified.
    const front=(e:VehicleEvent)=>e.kind==='opened' && e.subject==='D1';
    if (frontMotion==='template' && flow.id==='commute') {
      assert.deepEqual(base.filter(front).map(e=>e.at),[5000]);
      assert.deepEqual(actual,base.map(e=>front(e)?{...e,at:5200}:e));
    } else assert.deepEqual(actual,base);
    return {flow:flow.id,m3Sha256,current,expected,frontDoor:{orbit:base.filter(front),harbor:actual.filter(front)}};
  });
  const negative=structuredClone(test);
  negative.doors.find(d=>d.id==='D2')!.outside.close!.ms=3000;
  const control=replay(negative,'release','batch');
  assert.ok(control.rows.some(row=>row.result==='difference' && row.checks.some(c=>c.reason==='early'&&c.actual===3000)));
  const tail=replayPath(p,order.initial,[
    {at:0,action:{kind:'press',id:'in4'}},{at:1200,action:{kind:'switch',id:'enable',on:true}},
    {at:1500,action:{kind:'press',id:'in4'}},
  ]).current;
  assert.deepEqual(tail.visits.map(v=>v.branch),['miss','hit']);
  assert.deepEqual(tail.sim.events.filter(e=>e.kind==='opening').map(e=>[e.subject,e.at]),[['D4',1500]]);
  const covered=new Set(tail.visits.map(v=>v.rule+':'+v.branch));
  const branches=describeBranches(p).map(b=>({...b,observed:covered.has(b.key)}));
  return {baseline,source:source.id,order:order.id,pairs,modes,frontMotion,routes,control,doors,tail:tail.sim.trace(),visits:tail.visits,
    rules:order.rules,versions:p.studio.ruleInfo,branches};
}
