import { createOrder, editSequence, previewOrder, type StudioProject } from '@cv/project';
import { eventCount, flow, out2, pressStop, step } from './m3-cases';
import { sampleResources } from './resource-catalog';

// This synthetic order deliberately has a single critical rule. No public
// demonstrations and no shared lamps can conceal the two open obligations.
export function zeroDemo() {
  const p=createOrder({number:'DEMO-ARCH-001',layout:'solo-3',language:'zh'},sampleResources());
  const used=new Set<string>();
  for(const g of p.rules.groups) g.lights=g.lights.filter(l=>!used.has(l.channel)&&!!used.add(l.channel));
  const lights=new Set(p.rules.groups.flatMap(g=>g.lights.map(l=>l.id)));
  p.sources.records=p.sources.records.filter(r=>!r.current.includes('/lights/') || lights.has(r.owner));
  return p;
}

// Known outcomes are authored before execution. The two repaired waits
// have their enabling condition restored. The two wrong count expectations
// are corrected explicitly and independently of any observed trace.
export function tenFlows(repaired=false,base:StudioProject=zeroDemo()) {
  let p=base;
  const o=previewOrder(p);
  for(let i=1;i<=10;i++) {
    const type=i===2||i===8?'difference':i===3||i===6?'timeout':'pass';
    const id='batch-'+i;
    const first=step(id+'-outside',out2,0,eventCount('opened','D2',1,1400));
    const next=step(id+'-stop',pressStop,2000,eventCount('pressed','stop'));
    const f=flow(o,[first,next],id);
    f.name={zh:'开门与下车请求 '+i,en:'Boarding and alighting '+i};
    first.name={zh:'按下 2 号门外侧按钮',en:'Press the exterior door 2 button'};
    next.name={zh:'按下下车按钮',en:'Press the stop button'};
    first.checks[0]!.name={zh:'2 号门打开一次',en:'Door 2 opens once'};
    next.checks[0]!.name={zh:'收到一次下车按键',en:'One stop button press'};
    f.initial.on=['enable'];
    if(type==='difference'&&!repaired) {
      first.checks[0]!.expect=eventCount('opened','D2',2,1400);
      first.checks[0]!.name={zh:'2 号门打开两次',en:'Door 2 opens twice'};
      next.checks[0]!.expect=eventCount('pressed','stop',2);
      next.checks[0]!.name={zh:'收到两次下车按键',en:'Two stop button presses'};
    }
    if(type==='timeout') {
      if(!repaired) f.initial.on=[];
      first.timing={kind:'wait',limitMs:8000,stableMs:0,test:{kind:'switch',id:'enable',on:true}};
    }
    p=editSequence(p,f);
  }
  return p;
}
