import { copyState, type Task } from './clock';
import { operation, type Condition, type Customer, type Initial, type Operation } from './customer';
import { backlights, pulse, withdraw } from './feedback';
import { arm, arrive, closeIfDue, drive, holds, recheck, restoreDoors, stopDoors } from './gates';
import { evaluate, rememberConditions } from './intents';
import { cancelWaiting, clear, doorEvent, expire, powerDown, powerUp, reevaluate } from './riders';
import { parseCustomer, validateInitial, validateOperation } from './validate';
import { World, from, origin, type Cause, type RuleVisit, type Scheduled, type VehicleEvent } from './world';

function freeze<T>(input: T): T {
  if (input && typeof input === 'object') {
    for (const value of Object.values(input)) freeze(value);
    Object.freeze(input);
  }
  return input;
}
// Only reuse frozen configurations created here. Plain caller objects are
// always revalidated, even if previously submitted or shallow-frozen.
const checked = new WeakMap<Customer, string>();

type Snapshot = {
  order: string; state: World['state']; clock: ReturnType<World['clock']['snapshot']>;
};

export class Simulation {
  readonly order: Customer;
  private readonly signature: string;
  private w: World;

  constructor(input: Customer, initial?: Initial, readonly session = 'explore', private visits?: RuleVisit[]) {
    this.order = checked.has(input) ? input : freeze(parseCustomer(input));
    this.signature = checked.get(this.order) ?? JSON.stringify(this.order);
    checked.set(this.order, this.signature);
    if (initial) validateInitial(this.order, initial, 'initial');
    this.w = this.create(initial ?? this.order.initial);
  }

  private create(initial: Initial) {
    const w = new World(this.order, initial, this.session, this.visits);
    for (const gate of w.state.gates) arm(w, gate, origin);
    backlights(w, origin, true);
    rememberConditions(w);
    return w;
  }
  reset() {
    if (this.visits) this.visits.length = 0;
    this.w = this.create(this.order.initial);
  }
  get now() { return this.w.now; }
  get next() { return this.w.clock.next; }
  get power() { return this.w.state.power; }
  get switches(): readonly string[] { return this.w.state.switches; }
  get events(): readonly VehicleEvent[] { return this.w.state.events; }
  get requests() { return this.w.state.requests as readonly Readonly<World['state']['requests'][number]>[]; }
  get demands() { return this.w.state.demands as readonly Readonly<World['state']['demands'][number]>[]; }
  get tones() { return this.w.state.sounds as readonly Readonly<World['state']['sounds'][number]>[]; }
  get channels(): readonly string[] { return this.w.state.channels; }
  get ringing() { return this.power && !!this.w.state.sounds[0]?.sounding; }
  get sound() { return this.ringing ? this.w.state.sounds[0] as Readonly<World['state']['sounds'][number]> : null; }
  get attempt() { return this.w.attempt; }
  door(id: string): Readonly<World['state']['gates'][number]> { return this.w.gate(id); }
  holds(id: string) { return holds(this.w, this.w.gate(id)); }
  position(id: string) { return this.w.position(this.w.gate(id)); }
  missing(group: string) { return this.w.permission(this.w.group(group)); }
  backlight(id: string) { return this.w.state.lights[id]!; }
  test(c: Condition) { return this.w.test(c); }

  snapshot(): Snapshot {
    return { order: this.signature, state: copyState(this.w.state), clock: this.w.clock.snapshot() };
  }
  restore(saved: Snapshot) {
    if (this.signature !== saved.order) throw new Error('Cannot restore another configuration');
    this.w.attempt++;
    this.w.clock.restore(saved.clock);
    this.w.state = copyState(saved.state);
    if (this.visits) this.visits.length = 0;
    this.w.task = 0;
  }
  trace() {
    const { engine, id, format } = this.order;
    const state = copyState(this.w.state);
    const { events, commands, ...final } = state;
    return { format, engine, order: id, session: this.session, now: this.now, commands, events,
      final, queue: this.w.clock.snapshot() };
  }

  // FL3 can submit multiple ordered inputs after phase 0 at one instant.
  // Only settle() may run phase 2 (conditional closes) at that instant.
  begin(at: number) { this.w.clock.advance(at, t => this.timer(t), true); }
  settle() { this.w.clock.advance(this.now, t => this.timer(t)); }
  advance(at: number, actions: Operation[] = []) {
    this.begin(at);
    for (const action of actions) this.input(action);
    this.settle();
  }

  input(raw: Operation, step: string | null = null) {
    const action = operation.parse(raw);
    validateOperation(this.order, action);
    const w = this.w;
    const s = w.state;
    const command = 'c' + (s.commands.length + 1);
    const root: Cause = { command, step, parents: [] };
    const cursor = this.events.length;
    s.commands.push({ id: command, at: this.now, action, step });
    w.task = 0;
    switch (action.kind) {
      case 'clear':
        clear(w, w.emit(root, 'cleared', 'vehicle'));
        break;
      case 'power': {
        const cause = w.emit(root, 'power', 'vehicle', action.on, null, s.power);
        if (s.power === action.on) break;
        s.power = action.on;
        if (s.power) {
          restoreDoors(w, cause);
          powerUp(w, cause);
        } else {
          stopDoors(w, cause);
          powerDown(w, cause);
          s.switches = s.switches.filter(id => w.keep('switch', id));
        }
        evaluate(w, 'power', 'vehicle', cause);
        break;
      }
      case 'switch': case 'sensor': {
        const { id, on } = action;
        const before = s.gates.map(d => holds(w, d));
        const sensor = action.kind === 'sensor';
        const previous = sensor ? w.gate(id).sensor : s.switches.includes(id);
        const cause = w.emit(root, sensor ? 'sensor' : 'switched', id, on, null, previous);
        if (sensor) w.gate(id).sensor = on;
        else if (previous !== on) s.switches = on ? [...s.switches, id] : s.switches.filter(x => x !== id);
        evaluate(w, action.kind, id, cause);
        s.gates.forEach((d, i) => recheck(w, d, cause, before[i]!));
        reevaluate(w, cause);
        break;
      }
      case 'door': {
        const cause = w.emit(root, 'manual', action.id, action.open);
        if (drive(w, w.gate(action.id), action.open, 'manual', cause) && action.open)
          cancelWaiting(w, action.id, cause);
        break;
      }
      case 'press': {
        const cause = w.emit(root, 'pressed', action.id);
        if (s.power) evaluate(w, 'press', action.id, cause);
        else w.emit(cause, 'rejected', action.id, 'power');
        break;
      }
    }
    this.reconcile(cursor);
    return this.events[cursor]!;
  }

  private reconcile(cursor: number) {
    const w = this.w;
    let transitions = 0;
    for (let i = cursor; i < this.events.length; i++) {
      const event = this.events[i]!;
      const { kind, subject } = event;
      if (kind !== 'opening' && kind !== 'closing' && kind !== 'opened' && kind !== 'closed') continue;
      if (++transitions > 64) throw new Error('Transition budget exceeded at ' + this.now);
      const cause = from(event);
      if (kind !== 'closed') doorEvent(w, subject, kind, cause);
      evaluate(w, kind, subject, cause);
    }
    if (this.events[cursor]) backlights(w, from(this.events[cursor]!));
    rememberConditions(w);
  }

  private timer(task: Task<Scheduled>) {
    const w = this.w;
    const { kind, target, cause } = task.data;
    const cursor = this.events.length;
    w.task = task.id;
    if (kind === 'motion' || kind === 'auto') {
      const gate = w.gate(String(target));
      if (kind === 'motion' && gate.motion === task.id) arrive(w, gate, cause);
      if (kind === 'auto' && gate.task === task.id) closeIfDue(w, gate, cause);
    } else if (kind === 'light') {
      const d = w.state.demands.find(x => x.id === target);
      if (d?.task === task.id) withdraw(w, d, cause);
    } else if (kind === 'request') {
      const r = w.state.requests.find(x => x.id === target);
      if (r?.task === task.id) expire(w, r, cause);
    } else if (w.state.sounds[0]?.task === task.id) pulse(w, cause);
    this.reconcile(cursor);
    w.task = 0;
  }
}
