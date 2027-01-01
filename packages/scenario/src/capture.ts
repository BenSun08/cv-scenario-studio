import { Simulation, type Customer, type DemoStep, type Initial, type Operation } from '@cv/core';

type Capture = ReturnType<Simulation['trace']>;
type Input = { at:number; action:Operation };

// Rebuild on an input, including all operations sharing its timestamp.
// A display tick that already painted a due close cannot change its priority.
export function captureActions(order:Customer, initial:Initial, inputs:readonly Input[], until:number):Capture {
  const sim = new Simulation(order,initial,'recording');
  for (let i=0;i<inputs.length;) {
    const at=inputs[i]!.at;
    sim.begin(at);
    do sim.input(inputs[i++]!.action); while (inputs[i]?.at===at);
    sim.settle();
  }
  sim.advance(until);
  return sim.trace();
}

// Only offer a conversion if this step could have waited for the entire
// closing period. A later intervening action would shift its time origin.
export function sequenceTiming(capture:Capture,index:number):Extract<DemoStep['timing'],{kind:'wait'}>|undefined {
  const entry=capture.commands[index];
  if (entry?.action.kind!=='sensor' || !entry.action.on) return;
  const door=entry.action.id;
  const before=capture.commands[index-1]?.at ?? 0;
  let start:number|undefined;
  for (const e of capture.events) {
    if (e.command===entry.id) break;
    if (e.subject!==door) continue;
    if (e.kind==='closing') start=e.at;
    if (['stopped','closed','opening','opened'].includes(e.kind)) start=undefined;
  }
  if (start===undefined || start<before || start>=entry.at) return;
  const stableMs=entry.at-start;
  return {kind:'wait',test:{kind:'door',id:door,phase:'closing'},stableMs,
    limitMs:Math.min(3600000,Math.max(12000,entry.at-before+5000))};
}
