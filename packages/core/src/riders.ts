import type { PassengerGroup } from './customer';
import { endFeedback, extendUntilOpen, feedback, muteFeedback, resumeFeedback } from './feedback';
import { drive } from './gates';
import { timer, type Cause, type Rider, type World } from './world';

export function release(w: World, r: Rider, cause: Cause, reason: string, force = false) {
  w.stop(r);
  w.state.requests = w.state.requests.filter(x => x !== r);
  const end = w.emit(cause, 'released', r.group, reason, r.id);
  endFeedback(w, r, end, force);
}

export function clear(w: World, cause: Cause) {
  for (const r of w.state.requests) release(w, r, cause, 'clear', true);
  muteFeedback(w, cause, true);
}

export function expire(w: World, r: Rider, cause: Cause) {
  if (r.pending) cause = w.emit(cause, 'expired', r.group, r.due, r.id);
  release(w, r, cause, 'elapsed');
}

function start(w: World, group: string, button: string | null, cause: Cause, pending: boolean) {
  const r: Rider = {
    group, buttons: button ? [button] : [], cause, pending, id: ++w.state.serial, at: w.now, short: false, paused: false, ...timer(),
  };
  w.state.requests.push(r);
  return r;
}

function accept(w: World, g: PassengerGroup, r: Rider, cause: Cause) {
  w.stop(r);
  r.pending = r.paused = false;
  r.cause = w.emit(cause, 'accepted', r.group, r.buttons[0] ?? null, r.id);
  r.short = g.whenOpenMs !== null && g.clear.some(id => w.gate(id).phase === 'open');
  if (r.short) w.schedule(r, g.whenOpenMs!, 'request', r.id, r.cause);
  feedback(w, r, r.cause, false);
  if (g.operate) {
    const { door, source } = g.operate;
    const ok = drive(w, w.gate(door), true, source, r.cause);
    if (!g.clear.length || !ok) release(w, r, r.cause, ok ? 'executed' : 'permission');
  }
}

export function request(w: World, g: PassengerGroup, button: string | null, cause: Cause) {
  const current = w.state.requests.find(r => r.group === g.id);
  const missing = w.permission(g);
  const memory = g.operate && w.config(g.operate.door)[g.operate.source].memory;
  if (!w.state.power || (missing.length && !memory)) {
    w.emit(cause, 'rejected', g.id, missing.join(','));
    return;
  }
  if (current) {
    if (button && !current.buttons.includes(button)) current.buttons = [...current.buttons, button];
    const repeat = w.emit(cause, 'repeat', g.id, button, current.id);
    if (current.pending) {
      current.paused = false;
      if (!missing.length) accept(w, g, current, repeat);
      else if (typeof memory === 'number' && g.repeat.refresh) {
        current.cause = w.emit(repeat, 'refresh', g.id, memory, current.id);
        w.schedule(current, memory, 'request', current.id, current.cause);
      }
    } else {
      feedback(w, current, repeat, true);
      // The short request has its own deadline, even if no lamp can restart.
      if (g.repeat.retime && current.short && g.whenOpenMs) {
        current.cause = w.emit(repeat, 'retime', g.id, g.whenOpenMs, current.id, current.due);
        w.schedule(current, g.whenOpenMs, 'request', current.id, current.cause);
      }
      if (g.operate && !missing.length) drive(w, w.gate(g.operate.door), true, g.operate.source, repeat);
    }
    return;
  }
  const r = start(w, g.id, button, cause, !!missing.length);
  if (!r.pending) accept(w, g, r, cause);
  else {
    r.cause = w.emit(cause, 'pending', g.id, missing.join(','), r.id);
    if (typeof memory === 'number') w.schedule(r, memory, 'request', r.id, r.cause);
  }
}

export function reevaluate(w: World, cause: Cause) {
  if (!w.state.power) return;
  for (const r of w.state.requests) {
    const group = w.group(r.group);
    if (r.pending && !r.paused && !w.permission(group).length)
      accept(w, group, r, { ...cause, parents: [...cause.parents, ...r.cause.parents] });
  }
}

export function cancelWaiting(w: World, door: string, cause: Cause) {
  for (const r of w.state.requests) if (r.pending && w.group(r.group).operate?.door === door)
    release(w, r, cause, 'manual');
}

// This boundary consumes transitions, never the intent that preceded them.
export function doorEvent(w: World, door: string, event: 'opening' | 'opened' | 'closing', cause: Cause) {
  for (const r of w.state.requests) {
    if (r.pending) continue;
    const g = w.group(r.group);
    if (!g.clear.includes(door)) continue;
    if (event === g.at) release(w, r, cause, event);
    else if (event === 'closing' && r.short) {
      if (g.onClosing === 'release') release(w, r, cause, event);
      if (g.onClosing === 'next-opening') {
        w.stop(r);
        r.short = false;
        extendUntilOpen(w, r);
      }
    }
  }
}

export function powerDown(w: World, cause: Cause) {
  for (const r of w.state.requests) {
    const policy = w.keep(r.pending ? 'waiting' : 'active', r.group);
    if (!policy) release(w, r, cause, 'power', true);
    else {
      if (policy.clock === 'freeze') w.freeze(r);
      r.paused = policy.resume === 'wait';
    }
  }
  muteFeedback(w, cause);
}

export function powerUp(w: World, cause: Cause) {
  for (const r of w.state.requests) {
    if (r.remaining !== null) w.schedule(r, r.remaining, 'request', r.id, r.cause);
    w.emit(cause, 'resumed', r.group, r.paused ? 'wait' : 'restore', r.id);
  }
  resumeFeedback(w, cause);
  reevaluate(w, cause);
}
