import { z } from 'zod';
import { id } from './order';
import type { Simulation } from './simulation';
import type { VehicleEvent } from './world';

const at = z.int().nonnegative();
const list = z.array(id).max(4096);
export const monitorRequest = z.strictObject({
  type: z.literal('cv-observe-v1'), session: z.uuid(), order:id,
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/), sequence:z.int().positive(),
  // A null output asks about the one logical buzzer. No engineering ID is needed.
  output:id.nullable(), inspect:z.literal(true).optional(),
});
const ending = z.enum([
  'opening','opened','closing','power','clear','elapsed','rule','manual','permission','executed','replaced','quiet','withdraw',
]);
const reading = z.strictObject({
  now:at, power:z.boolean(), switches:list, open:list, obstructed:list, active:z.boolean(),
  rows:z.array(z.strictObject({
    group:id, instance:z.int().positive(), binding:id.nullable(), buttons:list, participants:list, rules:list, remaining:at.nullable(),
    requestRemaining:at.nullable(),
    state:z.enum(['lamp','sounding','gap','queued','retained']),
    released:z.strictObject({ at, reason:ending }).nullable(),
  })).max(4096),
  last:z.strictObject({ group:id, at, reason:ending }).nullable(),
});
export const monitorReply = monitorRequest.extend({
  type:z.literal('cv-observation-v1'),
  status:z.enum(['running','paused','timeout','difference','done','interval','free','fault']),
  data:reading,
  pointed:z.string().regex(/^[A-Za-z][\w-]{0,63}#(name|location|permission|feedback|initial|timeout|difference)$/).optional(),
});
export type ObservationRequest = z.infer<typeof monitorRequest>;
export type ObservationReply = z.infer<typeof monitorReply>;
export type Reading = z.infer<typeof reading>;

export function readObservation(expected: ObservationRequest, frame: object,
  event: { origin:string; data:unknown; source:unknown }): ObservationReply | null {
  if (event.origin !== 'null' || event.source !== frame) return null;
  const parsed = monitorReply.safeParse(event.data);
  if (!parsed.success) return null;
  const reply = parsed.data;
  return reply.session === expected.session && reply.order === expected.order && reply.fingerprint === expected.fingerprint &&
    reply.sequence === expected.sequence && reply.output === expected.output &&
    reply.inspect===expected.inspect && (expected.inspect || !reply.pointed) ? reply : null;
}

// Trace only the demand's cause chain. The latest press in the whole log
// could belong to an unrelated request or a different output.
function sources(events: readonly VehicleEvent[], parents: number[]) {
  const rules = new Set<string>();
  const buttons = new Set<string>();
  const pending = new Set(parents);
  for (const key of pending) {
    const e = events[key - 1];
    if (!e) continue;
    if (e.kind === 'intent') {
      // An intent names its first winner, with one direct parent per
      // winning branch. Other rules evaluated on this press are unrelated.
      rules.add(e.subject);
      for (const id of e.parents) {
        const branch = events[id - 1];
        if (branch?.kind === 'rule') rules.add(branch.subject);
      }
    }
    if (e.kind === 'pressed') buttons.add(e.subject);
    if (e.kind === 'repeat' && typeof e.value === 'string') buttons.add(e.value);
    if (e.kind === 'accepted' && typeof e.value === 'string') buttons.add(e.value);
    if (e.kind !== 'queued') e.parents.forEach(id=>pending.add(id));
    else e.parents.filter(id => events[id - 1]?.command === e.command).forEach(id=>pending.add(id));
  }
  return { rules:[...rules], buttons:[...buttons] };
}

function lastEnd(engine: Simulation, output: string | null): Reading['last'] {
  const events = engine.events;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (output === null ? e.kind !== 'quiet' : e.kind !== 'withdraw' || e.value !== output) continue;
    const group = output === null ? e.subject : engine.order.groups.find(g=>g.lights.some(l=>l.id===e.subject))?.id;
    if (!group) continue;
    const parent = events[(e.parents[0] ?? 0) - 1];
    const reason = parent?.kind === 'released' && parent.subject === group ? parent.value :
      parent?.kind === 'power' ? 'power' : parent?.kind === 'cleared' ? 'clear' :
        parent?.kind === 'accepted' || parent?.kind === 'repeat' ? 'replaced' : e.task ? 'elapsed' : e.kind;
    return { group,at:e.at,reason:ending.parse(reason) };
  }
  return null;
}

export function observation(engine: Simulation, output: string | null): Reading {
  if (output !== null && !engine.order.channels.some(c=>c.id===output)) throw Error('Unknown output');
  const rows: Reading['rows'] = [];
  const demands = output === null ? engine.tones : engine.demands.filter(d=>d.channel === output);
  const requests = new Map(engine.requests.map(r => [r.id, r]));
  // An independent light can outlive its request. Match the exact instance,
  // even when the same group has already produced another demand.
  const missing = new Set(demands.map(d => d.request).filter(id => !requests.has(id)));
  const releases = new Map<number, Reading['rows'][number]['released']>();
  for (let i = engine.events.length - 1; i >= 0 && missing.size; i--) {
    const e = engine.events[i]!;
    if (e.kind === 'released' && e.instance !== null && missing.delete(e.instance))
      releases.set(e.instance, { at: e.at, reason: ending.parse(e.value) });
  }
  for (const [index,d] of demands.entries()) {
    const active = requests.get(d.request);
    const links = sources(engine.events,d.cause.parents);
    rows.push({
      group:d.group, instance:d.request, binding:'binding' in d ? d.binding : null, rules:links.rules,
      buttons:links.buttons, participants:active ? [...active.buttons] : [],
      released: releases.get(d.request) ?? null,
      // The open-door request and the output have separate deadlines and
      // can use different clocks during a power cut.
      requestRemaining:!active ? null : active.due === null ? active.remaining : Math.max(0,active.due-engine.now),
      remaining:d.due === null ? d.remaining : Math.max(0,d.due-engine.now),
      state:!engine.power ? 'retained' : 'binding' in d ? 'lamp' : d.sounding ? 'sounding' : index ? 'queued' : 'gap',
    });
  }
  return {
    now:engine.now, power:engine.power, switches:[...engine.switches],
    open:engine.order.doors.filter(d=>engine.door(d.id).phase==='open').map(d=>d.id),
    obstructed:engine.order.doors.filter(d=>engine.door(d.id).sensor).map(d=>d.id),
    active:output === null ? engine.ringing : engine.channels.includes(output),
    rows, last:lastEnd(engine,output),
  };
}
