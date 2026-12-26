import { Clock, copyState, type Task } from './clock';
import { byId, parseOrder, type Order, type Source } from './order';
import type { Command, Fact, FactKind } from './facts';

type Cause = { command: string; parent: number | null };
type Channel = 'bell' | 'stop';
type Work = Cause & (
  | { kind: 'input'; action: Command }
  | { kind: 'motion' | 'auto'; door: string }
  | { kind: 'expire'; group: string; channel: Channel }
);
type Demand = { id: string; bell: number | null; stop: number | null };
export type DoorState = {
  id: string; phase: 'closed' | 'opening' | 'open' | 'closing' | 'stopped';
  source: Source | null; sensor: boolean; stroller: boolean;
  from: number; since: number; motion: number | null;
  timer: number | null; due: number | null;
};
type State = {
  doors: DoorState[]; requests: Demand[]; power: boolean;
  events: Fact[]; commands: string[];
};
type Snapshot = { order: string; state: State; clock: ReturnType<Clock<Work>['snapshot']> };
const causeOf = (fact: Fact): Cause => ({ command: fact.command, parent: fact.id });

export class Engine {
  readonly order: Order;
  private clock = new Clock<Work>();
  private state: State;
  private task = 0;

  constructor(order: Order) {
    this.order = parseOrder(order);
    this.state = {
      power: true, requests: [], events: [], commands: [],
      doors: order.doors.map(({ id }) => ({
        id, phase: 'closed', source: null, sensor: false, stroller: false,
        from: 0, since: 0, motion: null, timer: null, due: null,
      })),
    };
  }

  get now() { return this.clock.now; }
  get next() { return this.clock.next; }
  get power() { return this.state.power; }
  get events(): readonly Fact[] { return this.state.events; }
  get stop() { return this.state.requests.some(r => r.stop !== null); }
  get bell() { return this.state.requests.some(r => r.bell !== null); }
  get requests(): readonly Readonly<Demand>[] { return this.state.requests; }
  door(id: string): Readonly<DoorState> { return byId(this.state.doors, id); }

  position(id: string) {
    const d = this.door(id);
    const config = byId(this.order.doors, id);
    const dt = this.now - d.since;
    if (d.phase === 'opening') return Math.min(1, d.from + dt / config.openingMs);
    if (d.phase === 'closing') return Math.max(0, d.from - dt / config.closingMs);
    return d.from;
  }

  snapshot(): Snapshot {
    return { order: JSON.stringify(this.order), state: copyState(this.state), clock: this.clock.snapshot() };
  }

  restore(snapshot: Snapshot) {
    if (snapshot.order !== JSON.stringify(this.order)) throw new Error('Cannot restore another order');
    this.state = copyState(snapshot.state);
    this.clock.restore(snapshot.clock);
  }

  enqueue(id: string, at: number, action: Command) {
    if (!id || this.state.commands.includes(id)) throw new Error('Duplicate command: ' + id);
    this.clock.schedule(at, 1, { kind: 'input', action: copyState(action), command: id, parent: null });
    this.state.commands.push(id);
  }

  act(action: Command) {
    const id = 'manual-' + (this.state.commands.length + 1);
    this.enqueue(id, this.now, action);
    this.advance(this.now);
    return id;
  }

  advance(until: number) {
    this.clock.advance(until, task => this.dispatch(task));
  }

  private emit(cause: Cause, kind: FactKind, subject: string, value: Fact['value'] = null): Cause {
    const event: Fact = {
      id: this.events.length + 1, at: this.now, kind, subject, value, task: this.task,
      command: cause.command, parents: cause.parent === null ? [] : [cause.parent],
    };
    this.state.events.push(event);
    return causeOf(event);
  }

  private dispatch(task: Task<Work>) {
    this.task = task.id;
    const work = task.data;
    if (work.kind === 'input') return this.input(work, work.action);
    if (work.kind === 'expire') {
      const demand = this.state.requests.find(group => group.id === work.group);
      if (!demand || demand[work.channel] !== task.id) return;
      demand[work.channel] = null;
      const expired = this.emit(work, 'expired', work.group, work.channel);
      if (!this[work.channel]) this.emit(expired, work.channel === 'stop' ? 'stopOff' : 'bellOff', work.group);
      if (!demand.stop && !demand.bell) this.release(work.group, expired);
      return;
    }
    const d = byId(this.state.doors, work.door);
    if (work.kind === 'auto') {
      if (d.timer !== task.id) return;
      d.timer = d.due = null;
      if (this.state.power && d.phase === 'open' && !d.sensor && !d.stroller)
        this.move(d, false, d.source!, work);
    } else if (d.motion === task.id) {
      const opened = d.phase === 'opening';
      d.motion = null;
      d.phase = opened ? 'open' : 'closed';
      d.from = opened ? 1 : 0;
      d.since = this.now;
      const completed = this.emit(work, opened ? 'opened' : 'closed', d.id);
      if (opened) this.arm(d, completed);
      else d.source = null;
    }
  }

  private input(work: Cause, action: Command) {
    const subject = 'button' in action ? action.button : 'door' in action ? action.door :
      'request' in action ? action.request : 'vehicle';
    const value = action.kind === 'hold' ? action.reason + ':' + action.on :
      action.kind === 'power' ? action.on : action.kind === 'door' ? action.open : null;
    const cause = this.emit(work, action.kind, subject, value);
    if (action.kind === 'power') {
      if (this.state.power && !action.on) {
        for (const d of this.state.doors) {
          this.disarm(d, cause);
          if (d.motion !== null) {
            d.from = this.position(d.id);
            this.clock.cancel(d.motion);
            d.motion = null;
            d.phase = 'stopped';
            this.emit(cause, 'stopped', d.id, d.from);
          }
        }
        this.clear(cause);
      }
      this.state.power = action.on;
    } else if (action.kind === 'clear') this.clear(cause);
    else if (action.kind === 'release') this.release(action.request, cause);
    else if (action.kind === 'hold') {
      const d = byId(this.state.doors, action.door);
      if (action.reason === 'sensor' && !byId(this.order.doors, d.id).sensor) {
        this.emit(cause, 'rejected', d.id, 'noSensor');
        return;
      }
      if (d[action.reason] === action.on) return;
      d[action.reason] = action.on;
      if (!this.power) return;
      if (action.on) {
        this.disarm(d, cause);
        if (d.phase === 'closing') this.move(d, true, d.source!, cause);
      } else if (!d.sensor && !d.stroller) this.arm(d, cause);
    } else if (!this.power) this.emit(cause, 'rejected', subject, 'power');
    else if (action.kind === 'door')
      this.move(byId(this.state.doors, action.door), action.open, 'manual', cause);
    else {
      const rule = this.order.rules.find(r => r.buttonId === action.button);
      if (!rule) { this.emit(cause, 'rejected', subject, 'unbound'); return; }
      const intent = this.emit(cause, 'rule', rule.id, rule.targetId);
      if (rule.action === 'request') this.request(rule.targetId, intent);
      else this.move(byId(this.state.doors, rule.targetId), true, rule.action, intent);
    }
  }

  private disarm(d: DoorState, cause: Cause) {
    if (d.timer !== null) {
      this.clock.cancel(d.timer);
      this.emit(cause, 'cancel', d.id, d.timer);
    }
    d.timer = d.due = null;
  }

  private arm(d: DoorState, cause: Cause) {
    if (d.phase !== 'open' || d.sensor || d.stroller || !this.power) return;
    const config = byId(this.order.doors, d.id);
    const wait = d.source === 'outside' ? config.outsideMs : d.source === 'inside' ? config.insideMs : null;
    if (!config.sensor || wait === null) return;
    this.disarm(d, cause);
    d.due = this.now + wait;
    const reason = this.emit(cause, 'timer', d.id, wait);
    d.timer = this.clock.schedule(d.due, 2, { ...reason, kind: 'auto', door: d.id });
  }

  private move(d: DoorState, open: boolean, source: Source, cause: Cause) {
    if (!open && (d.sensor || d.stroller)) { this.emit(cause, 'rejected', d.id, 'held'); return; }
    if (open && d.phase === 'open') {
      if (source !== 'manual') this.arm(d, cause);
      return;
    }
    if (open && d.phase === 'opening' || !open && ['closed', 'closing'].includes(d.phase)) return;
    this.disarm(d, cause);
    this.clock.cancel(d.motion);
    const config = byId(this.order.doors, d.id);
    d.from = this.position(d.id);
    d.since = this.now;
    if (open && (d.phase === 'closed' || d.phase === 'stopped')) d.source = source;
    d.phase = open ? 'opening' : 'closing';
    const duration = Math.round(open ? (1 - d.from) * config.openingMs : d.from * config.closingMs);
    const start = this.emit(cause, d.phase, d.id, d.source);
    d.motion = this.clock.schedule(this.now + duration, 0, { ...start, kind: 'motion', door: d.id });
    if (open) for (const r of this.order.requests) if (r.clearDoorId === d.id) this.release(r.id, start);
  }

  private request(id: string, cause: Cause) {
    const group = byId(this.order.requests, id);
    let demand = this.state.requests.find(r => r.id === id);
    const repeat = !!demand;
    const result = this.emit(cause, repeat ? 'repeat' : 'accepted', id);
    if (!demand) {
      demand = { id, bell: null, stop: null };
      this.state.requests.push(demand);
      this.emit(result, 'ring', id);
    }
    for (const channel of ['bell', 'stop'] as const) {
      if (repeat && (!group.retime || demand[channel] === null)) continue;
      const lit = this[channel];
      this.clock.cancel(demand[channel]);
      const reason = this.emit(result, repeat ? 'retime' : 'demand', id, channel);
      const ms = channel === 'bell' ? group.bellMs : group.stopMs;
      demand[channel] = this.clock.schedule(this.now + ms, 0, { ...reason, kind: 'expire', group: id, channel });
      if (!lit) this.emit(reason, channel === 'bell' ? 'bellOn' : 'stopOn', id);
    }
  }

  private release(id: string, cause: Cause) {
    const demand = this.state.requests.find(r => r.id === id);
    if (!demand) return;
    this.state.requests = this.state.requests.filter(r => r.id !== id);
    const end = this.emit(cause, 'released', id);
    for (const channel of ['bell', 'stop'] as const) {
      this.clock.cancel(demand[channel]);
      if (demand[channel] !== null && !this[channel])
        this.emit(end, channel === 'bell' ? 'bellOff' : 'stopOff', id);
    }
  }

  private clear(cause: Cause) {
    for (const r of this.state.requests) this.release(r.id, cause);
  }
}
