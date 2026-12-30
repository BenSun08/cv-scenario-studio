import { Simulation, type Initial, type Operation, type RuleVisit, type VehicleEvent } from '@cv/core';
import type { StudioProject } from './engineering';
import { previewOrder } from './orders';

export type TrialStep = { at: number; action?: Operation };
export function liveState(sim: Simulation) {
  return {
    power: sim.power,
    at: sim.now,
    switches: [...sim.switches],
    channels: [...sim.channels],
    ringing: sim.ringing,
    requests: sim.requests.map(r => ({
      group: r.group, pending: r.pending, paused: r.paused, frozen: r.remaining !== null,
      remaining: r.due !== null ? r.due - sim.now : r.remaining, missing: sim.missing(r.group),
    })),
    lamps: sim.demands.map(d => ({group:d.group, channel:d.channel, frozen:d.remaining!==null,
      remaining:d.due!==null ? d.due - sim.now : d.remaining})),
    doors: sim.order.doors.map(({id}) => {
      const door = sim.door(id);
      const running = !sim.power && sim.order.retention.some(r=>r.id===id && r.kind==='door' && r.clock==='continue');
      const remaining = door.due !== null ? door.due - sim.now :
        running && door.remaining !== null ? Math.max(0, door.remaining - (sim.now - door.since)) : door.remaining;
      return { ...door, position: sim.position(id), holds: sim.holds(id), remaining,
        frozen: !running && door.remaining!==null };
    }),
  };
}
export type TrialState = ReturnType<typeof liveState>;
export type PowerChange = { before: TrialState; after: TrialState };
export type TrialPath = { sim: Simulation; visits: RuleVisit[]; powerChange?: PowerChange };
type Difference = { left: VehicleEvent | undefined; right: VehicleEvent | undefined };
export type Replay = { current: TrialPath; comparison?: {
  reference: TrialPath; different: boolean; differences: Difference[];
}; unavailable?: string };

function run(p: StudioProject, initial: Initial, steps: TrialStep[]): TrialPath {
  const visits: RuleVisit[] = [];
  let powerChange: PowerChange | undefined;
  const sim = new Simulation(previewOrder(p), initial, 'explore', visits);
  // Phase 2 (automatic closes) follows ALL inputs at the same instant.
  for (let i = 0; i < steps.length;) {
    const at = steps[i]!.at;
    sim.begin(at);
    do {
      const action = steps[i++]!.action;
      if (!action) continue;
      const before = action.kind === 'power' && sim.power !== action.on ? liveState(sim) : undefined;
      sim.input(action);
      if (before) powerChange = {before, after: liveState(sim)};
    } while (steps[i]?.at === at);
    sim.settle();
  }
  return { sim, visits, ...(powerChange && { powerChange }) };
}

const reserved = ['power', 'sensor', 'permission', 'held', 'rule'];
// Translate only declared identity slots. A phase, literal reason or colour
// can have exactly the same spelling as an engineer's object id.
function fact(e: VehicleEvent, map: (id: string) => string) {
  function value(v: VehicleEvent['value']) {
    if (typeof v !== 'string') return v;
    switch (e.kind) {
      case 'accepted': case 'repeat': case 'demand': case 'withdraw': return map(v);
      case 'intent': {
        const [kind, id] = v.split(':');
        return kind + ':' + map(id!);
      }
      case 'pending': case 'rejected': case 'held':
        return v.split(',').map(s => {
          if (!s || reserved.includes(s)) return s;
          const id = map(s.replace(/^switch:/, ''));
          return reserved.includes(id) ? 'switch:' + id : id;
        }).join(',');
      default: return v;
    }
  }
  const vehicle = e.kind === 'power' || e.kind === 'cleared';
  return JSON.stringify([e.at, e.kind, vehicle ? e.subject : map(e.subject), value(e.value), value(e.previous),
    e.instance, e.parents, e.command]);
}

export function replayPath(p: StudioProject, initial: Initial, steps: TrialStep[], reference?: StudioProject): Replay {
  const current = run(p, initial, steps);
  const key = p.studio.reference;
  if (!key || !reference || reference.manifest.id !== key.project ||
    reference.manifest.snapshot !== key.snapshot || reference.manifest.revision !== key.revision)
    return { current, unavailable: '无匹配的参考订单快照，仅显示当前路径' };
  try {
    const forward = new Map<string, string>(), inverse = new Map<string, string>();
    for (const { from, to } of p.studio.mapping ?? []) {
      if (forward.has(from) || inverse.has(to)) throw Error('参考对象映射不唯一');
      forward.set(from, to);
      inverse.set(to, from);
    }
    const original = (id: string) => {
      const value = inverse.get(id);
      if (value === undefined) throw Error('缺少参考对象映射 · ' + id);
      return value;
    };
    const start = { power: initial.power, on: initial.on.map(original), open: initial.open.map(original),
      obstructed: initial.obstructed.map(original) };
    const other = run(reference, start, steps.map(({ at, action }) => {
      if (!action) return { at };
      return { at, action: 'id' in action ? { ...action, id: original(action.id) } : action };
    }));
    const differences: Difference[] = [];
    const a = current.sim.events, b = other.sim.events;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const left = a[i], right = b[i];
      if (!left || !right || fact(left, id => id) !== fact(right, id => forward.get(id) ?? 'unmapped:' + id))
        differences.push({ left, right });
    }
    return { current, comparison: { reference: other, differences, different: differences.length > 0 } };
  } catch (e) {
    return { current, unavailable: '参考路径不可用 · ' + String(e).slice(0, 220) };
  }
}
