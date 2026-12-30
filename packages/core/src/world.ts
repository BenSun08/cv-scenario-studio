import { conditionHolds } from './condition';
import { Clock } from './clock';
import type { Condition, StateTest, Customer, Initial, Observable, Operation, PassengerGroup, ServiceDoor } from './customer';
import { byId, type Source } from './order';

export type Cause = { command: string; parents: number[]; step: string | null };
type Value = string | number | boolean | null;
export type VehicleEvent = Cause & {
  id: number; at: number; task: number; attempt: number; session: string;
  kind: Observable; subject: string; value: Value; previous: Value; instance: number | null;
};
// Optional diagnostics are kept out of the customer event stream and snapshots.
export type RuleVisit = {
  event: number; rule: string; previous: boolean; branch: 'hit' | 'miss' | 'unchanged';
  reads: { test: StateTest; matched: boolean }[];
  blocked: { target: string; winner: string; priority: number }[];
};
export type Scheduled = {
  kind: 'motion' | 'auto' | 'request' | 'light' | 'pulse' | 'gap';
  target: string | number; cause: Cause;
};
type Timer = { task: number | null; due: number | null; remaining: number | null };
export const timer = (): Timer => ({ task: null, due: null, remaining: null });
export type Gate = {
  id: string; phase: 'closed' | 'open' | 'opening' | 'closing' | 'stopped'; from: number; since: number;
  sensor: boolean; source: Source | null; protected: boolean; motion: number | null; last: Source | null;
  auto: boolean; resume: 'opening' | 'closing' | 'open' | null;
} & Timer;
export type Rider = {
  id: number; group: string; buttons: readonly string[]; at: number; pending: boolean; paused: boolean;
  short: boolean; cause: Cause;
} & Timer;
export type Lamp = {
  id: number; binding: string; group: string; request: number; channel: string; cause: Cause;
} & Timer;
export type Tone = {
  group: string; request: number; cause: Cause; count: number; sounding: boolean;
} & Timer;
export type LiveState = {
  power: boolean; switches: string[]; gates: Gate[]; requests: Rider[]; demands: Lamp[]; sounds: Tone[];
  events: VehicleEvent[]; commands: { id: string; at: number; action: Operation; step: string | null }[];
  edges: Record<string, boolean>; lights: Record<string, string>; channels: string[]; serial: number;
};
export const origin: Cause = { command: 'initial', parents: [], step: null };
export const from = (event: VehicleEvent, ...other: number[]): Cause =>
  ({ command: event.command, parents: [event.id, ...other], step: event.step });

export class World {
  readonly clock = new Clock<Scheduled>();
  state: LiveState;
  task = 0;
  attempt = 1;
  constructor(readonly order: Customer, initial: Initial, readonly session: string, readonly visits?: RuleVisit[]) {
    this.state = {
      power: initial.power, switches: [...initial.on], requests: [], demands: [], sounds: [],
      events: [], commands: [], serial: 0, edges: {}, lights: {}, channels: [],
      gates: order.doors.map(({ id }) => {
        const open = initial.open.includes(id);
        return { id, phase: open ? 'open' : 'closed', from: Number(open), since: 0,
          source: open ? 'manual' : null, last: null, resume: null, sensor: initial.obstructed.includes(id),
          protected: false, motion: null, auto: open && initial.power, ...timer() };
      }),
    };
  }

  get now() { return this.clock.now; }
  gate(id: string) { return byId(this.state.gates, id); }
  config(id: string) { return byId(this.order.doors, id); }
  group(id: string) { return byId(this.order.groups, id); }
  keep(kind: Customer['retention'][number]['kind'], id: string) {
    return this.order.retention.find(p => p.kind === kind && p.id === id);
  }

  emit(cause: Cause, kind: Observable, subject: string, value: Value = null,
    instance: number | null = null, previous: Value = null): Cause {
    const event: VehicleEvent = {
      id: this.state.events.length + 1, at: this.now, task: this.task, session: this.session,
      attempt: this.attempt, ...cause, kind, subject, value, previous, instance,
    };
    this.state.events.push(event);
    return from(event);
  }

  stop(t: Timer) {
    this.clock.cancel(t.task);
    Object.assign(t, timer());
  }
  freeze(t: Timer) {
    if (t.due === null) return;
    const left = t.due - this.now;
    this.stop(t);
    t.remaining = left;
  }
  schedule(t: Timer, ms: number, kind: Scheduled['kind'], target: Scheduled['target'], cause: Cause) {
    this.stop(t);
    t.due = this.now + ms;
    t.task = this.clock.schedule(t.due, kind === 'auto' ? 2 : 0, { kind, target, cause });
  }

  position(d: Gate) {
    const dt = this.now - d.since;
    if (d.phase === 'opening') return Math.min(1, d.from + dt / this.config(d.id).openingMs);
    if (d.phase === 'closing') return Math.max(0, d.from - dt / this.config(d.id).closingMs);
    return d.from;
  }

  // Reasons combine switch identities and built-in status codes in the same
  // recorded list. A colon is outside the order ID alphabet.
  switchReason(id: string) {
    return ['power', 'sensor', 'permission', 'held', 'rule'].includes(id) ? 'switch:' + id : id;
  }
  missing(items: ServiceDoor['manual']['requires']) {
    return items.filter(x => this.state.switches.includes(x.id) !== x.on).map(x => this.switchReason(x.id));
  }
  permission(g: PassengerGroup) {
    const op = g.operate;
    return [...new Set([...(this.state.power ? [] : ['power']), ...this.missing(g.requires),
      ...(op ? this.missing(this.config(op.door)[op.source].requires) : [])])];
  }
  test(c: Condition, reads?: RuleVisit['reads']): boolean {
    return conditionHolds(c, test => {
      const matched = this.readTest(test);
      reads?.push({ test, matched });
      return matched;
    });
  }
  private readTest(c:StateTest):boolean {
    const s = this.state;
    switch (c.kind) {
      case 'power': return s.power === c.on;
      case 'door': return this.gate(c.id).phase === c.phase;
      case 'switch': return s.switches.includes(c.id) === c.on;
      case 'sensor': return this.gate(c.id).sensor === c.on;
      case 'light': return s.channels.includes(c.id) === c.on;
      case 'request': case 'waiting':
        return s.requests.some(r => r.group === c.id && r.pending === (c.kind === 'waiting')) === c.on;
    }
  }
}
