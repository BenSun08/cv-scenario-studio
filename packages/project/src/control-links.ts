import { visitTests } from '@cv/core';
import type { StudioProject } from './engineering';

type Link = (from:string,to:string)=>void;

// Possible effects only. The simulation determines which branch actually
// ran. A rule may precede its input in the order or feed another rule.
export function controlEffects(p:StudioProject,ids:string[],includeReferences?:(link:Link)=>void) {
  const edges = new Map<string,string[]>();
  const link = (from:string,to:string)=>{
    const next = edges.get(from) ?? [];
    next.push(to);
    edges.set(from,next);
  };
  // Sensor predicates use the door ID at runtime, whereas the hardware
  // filter uses the sensor ID. A door motion is not an obstruction input.
  const sensors = new Map(p.rules.policies.map(d=>[d.door,d.sensorId]));
  const input = (kind:string,id:string)=>kind==='sensor'?sensors.get(id)??id:id;
  for (const d of p.rules.policies) {
    link(d.id,d.door);
    if (d.sensorId) link(d.sensorId,d.door);
    for (const key of d.holds) link(key,d.door);
    for (const src of [d.manual,d.inside,d.outside]) {
      for (const gate of src.requires) link(gate.id,d.door);
      for (const gate of src.close?.requires ?? []) link(gate.id,d.door);
    }
  }
  for (const rule of p.rules.logic) {
    for (const id of rule.scope) link(input(rule.trigger,id),rule.id);
    visitTests(rule.when,t=>{if ('id' in t) link(input(t.kind,t.id),rule.id);});
    for (const op of [...rule.hit,...rule.miss]) link(rule.id,op.id);
  }
  for (const group of p.rules.groups) {
    if (group.operate) link(group.id,group.operate.door);
    for (const door of group.clear) link(door,group.id);
    for (const gate of group.requires) link(gate.id,group.id);
    for (const lamp of group.lights) link(group.id,lamp.channel);
  }
  for (const {button,group} of p.rules.inputs) link(button,group);
  includeReferences?.(link);
  const reached = new Set(ids);
  // Set iteration also visits newly inserted items, at most once each.
  for (const id of reached) for (const next of edges.get(id) ?? []) reached.add(next);
  return reached;
}
