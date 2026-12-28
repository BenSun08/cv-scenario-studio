import { byId } from './order';
import { timer, type Cause, type Lamp, type Rider, type Tone, type World } from './world';

// Demands outlive neither their own deadline nor a forced clear. A channel
// changes only at the first arrival and last departure, never between owners.
function merge(w: World, cause: Cause) {
  const s = w.state;
  const next = s.power ? [...new Set(s.demands.map(d => d.channel))] : [];
  for (const id of next) {
    if (s.channels.includes(id)) continue;
    const parents = s.demands.filter(d => d.channel === id).flatMap(d => d.cause.parents);
    w.emit({ ...cause, parents: [...new Set([...cause.parents, ...parents])] }, 'on', id, true, null, false);
  }
  for (const id of s.channels) if (!next.includes(id)) w.emit(cause, 'off', id, false, null, true);
  s.channels = next;
}

export function backlights(w: World, cause: Cause, initial = false) {
  const s = w.state;
  for (const b of w.order.buttons) {
    const control = b.backlight;
    const matching = s.requests.filter(r => r.buttons.includes(b.id) || w.group(r.group).linked.includes(b.id));
    const color = !s.power ? control.off : matching.some(r => !r.pending) ? control.active :
      matching.length ? control.waiting : w.permission(w.group(b.group)).length ? control.standby : control.ready;
    if (color !== s.lights[b.id]) {
      if (!initial) w.emit(cause, 'backlight', b.id, color, null, s.lights[b.id] ?? null);
      s.lights[b.id] = color;
    }
  }
}

export function withdraw(w: World, d: Lamp, cause: Cause) {
  w.stop(d);
  w.state.demands = w.state.demands.filter(item => item !== d);
  const end = w.emit(cause, 'withdraw', d.binding, d.channel, d.id);
  merge(w, end);
}

export function feedback(w: World, r: Rider, cause: Cause, repeated: boolean) {
  const g = w.group(r.group);
  for (const binding of g.lights) {
    // A finite explicit binding overrides the open-door preset.
    const ms = binding.ms ?? (r.short ? g.whenOpenMs : null);
    if (repeated) {
      const d = w.state.demands.find(x => x.request === r.id && x.binding === binding.id);
      if (!ms || !d || d.task === null || !binding.retime || !g.repeat.retime) continue;
      d.cause = w.emit(cause, 'retime', binding.id, ms, d.id, d.due);
      w.schedule(d, ms, 'light', d.id, d.cause);
    } else {
      const id = ++w.state.serial;
      const start = w.emit(cause, 'demand', binding.id, binding.channel, id);
      const d: Lamp = { id, request: r.id, group: g.id, binding: binding.id, channel: binding.channel, cause: start, ...timer() };
      w.state.demands.push(d);
      if (ms) w.schedule(d, ms, 'light', id, start);
      merge(w, start);
    }
  }
  if (g.sound && (!repeated || g.repeat.ring)) play(w, r, cause);
}

export function extendUntilOpen(w: World, r: Rider) {
  for (const d of w.state.demands) {
    if (d.request === r.id && !byId(w.group(r.group).lights, d.binding).ms) w.stop(d);
  }
}

function begin(w: World) {
  const tone = w.state.sounds[0];
  if (!tone || tone.sounding || tone.task !== null || tone.remaining !== null) return;
  // A queued tone has no deadline to freeze yet. Check its own policy
  // when the preceding tone or gap ends while the power is off.
  if (!w.state.power && w.keep('feedback', tone.group)?.clock !== 'continue') return;
  const sound = w.group(tone.group).sound!;
  tone.sounding = true;
  tone.count++;
  tone.cause = w.emit(tone.cause, 'ring', tone.group, sound.count === 'continuous' ? null : sound.ms, tone.request);
  if (sound.count !== 'continuous') w.schedule(tone, sound.ms, 'pulse', tone.request, tone.cause);
}

function silence(w: World, tone: Tone, cause: Cause) {
  if (tone.sounding) tone.cause = w.emit(cause, 'quiet', tone.group, tone.count, tone.request);
  tone.sounding = false;
  w.stop(tone);
}

function play(w: World, r: Rider, cause: Cause) {
  const overlap = w.group(r.group).sound!.overlap;
  const queue = w.state.sounds;
  if (queue.length) {
    if (overlap === 'ignore') {
      w.emit(cause, 'ignored', r.group, null, r.id);
      return;
    }
    if (overlap === 'restart') {
      for (const tone of queue) silence(w, tone, cause);
      queue.length = 0;
    } else cause = w.emit(cause, 'queued', r.group, queue.length, r.id);
  }
  queue.push({ group: r.group, request: r.id, cause, count: 0, sounding: false, ...timer() });
  begin(w);
}

export function pulse(w: World, cause: Cause) {
  const tone = w.state.sounds[0]!;
  const sound = w.group(tone.group).sound!;
  if (tone.sounding) {
    silence(w, tone, cause);
    if (tone.count === sound.count) w.state.sounds.shift();
    else w.schedule(tone, sound.gapMs, 'gap', tone.request, tone.cause);
  } else w.stop(tone);
  begin(w);
}

export function endFeedback(w: World, r: Rider, cause: Cause, force: boolean) {
  for (const d of w.state.demands) if (d.request === r.id) {
    if (!force && byId(w.group(r.group).lights, d.binding).residual) continue;
    withdraw(w, d, cause);
  }
  const removed = w.state.sounds.filter(t => t.request === r.id);
  for (const t of removed) silence(w, t, cause);
  w.state.sounds = w.state.sounds.filter(t => t.request !== r.id);
  if (!force) begin(w);
}

export function muteFeedback(w: World, cause: Cause, force = false) {
  for (const d of w.state.demands) {
    const policy = !force && w.keep('feedback', d.group);
    // A finite residual demand owns its remaining lifetime independently.
    // Ordinary demands have already left with their released request.
    if (!policy) withdraw(w, d, cause);
    else if (policy.clock === 'freeze') w.freeze(d);
  }
  w.state.sounds = w.state.sounds.filter(t => {
    const policy = !force && w.keep('feedback', t.group);
    if (!policy) silence(w, t, cause);
    else if (policy.clock === 'freeze') w.freeze(t);
    return !!policy;
  });
  if (!force) begin(w);
  merge(w, cause);
}

export function resumeFeedback(w: World, cause: Cause) {
  for (const d of w.state.demands)
    if (d.remaining !== null) w.schedule(d, d.remaining, 'light', d.id, d.cause);
  const t = w.state.sounds[0];
  if (t?.remaining != null) w.schedule(t, t.remaining, t.sounding ? 'pulse' : 'gap', t.request, t.cause);
  begin(w);
  merge(w, cause);
}
