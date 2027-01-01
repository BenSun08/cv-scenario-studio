import { switchReason } from './event-values';
import type { Source } from './order';
import type { Cause, Gate, World } from './world';

export function holds(w: World, d: Gate) {
  const p = w.config(d.id);
  const reasons = p.holds.filter(id => w.state.switches.includes(id)).map(switchReason);
  if (d.sensor && (p.sensor?.before || d.protected)) reasons.push('sensor');
  if (d.source && p[d.source].close) reasons.push(...w.missing(p[d.source].close!.requires));
  return [...new Set(reasons)];
}

function cancel(w: World, d: Gate, cause: Cause) {
  if (d.task !== null) w.emit(cause, 'cancel', d.id, d.due);
  w.stop(d);
}

function permitted(w: World, d: Gate) {
  return w.state.power && d.auto && d.phase === 'open' && d.source && w.config(d.id).sensor &&
    w.config(d.id)[d.source].close && !holds(w, d).length;
}

export function arm(w: World, d: Gate, cause: Cause, restart = false) {
  if (!permitted(w, d)) {
    if (d.task !== null) cancel(w, d, cause);
    return;
  }
  if (d.task !== null && !restart) return;
  const ms = d.remaining ?? w.config(d.id)[d.source!].close!.ms;
  cancel(w, d, cause);
  w.schedule(d, ms, 'auto', d.id, w.emit(cause, 'timer', d.id, ms));
}

export function arrive(w: World, d: Gate, cause: Cause) {
  const opened = d.phase === 'opening';
  d.motion = null;
  d.phase = opened ? 'open' : 'closed';
  d.from = Number(opened);
  d.since = w.now;
  const completed = w.emit(cause, opened ? 'opened' : 'closed', d.id, d.source);
  if (opened) arm(w, d, completed);
  else {
    d.source = null;
    d.auto = false;
    d.protected = false;
  }
}

function move(w: World, d: Gate, open: boolean, cause: Cause, resume = false) {
  const old = d.phase;
  cancel(w, d, cause);
  w.clock.cancel(d.motion);
  d.from = w.position(d);
  d.since = w.now;
  d.phase = open ? 'opening' : 'closing';
  const length = open ? w.config(d.id).openingMs : w.config(d.id).closingMs;
  const ms = Math.round((open ? 1 - d.from : d.from) * length);
  const start = resume ? cause : w.emit(cause, d.phase, d.id, d.source, null, old);
  d.motion = w.clock.schedule(w.now + ms, 0, { kind: 'motion', target: d.id, cause: start });
}

function reopen(w: World, d: Gate, cause: Cause) {
  d.protected = true;
  d.auto = true;
  move(w, d, true, w.emit(cause, 'protection', d.id, d.source));
}

export function drive(w: World, d: Gate, open: boolean, source: Source, cause: Cause) {
  const p = w.config(d.id);
  d.last = source;
  if (!w.state.power) {
    w.emit(cause, 'rejected', d.id, 'power');
    return false;
  }
  if (!open) {
    if (d.phase === 'closed' || d.phase === 'closing') return true;
    if ((d.sensor && (p.sensor?.before || d.protected)) || p.holds.some(id => w.state.switches.includes(id))) {
      w.emit(cause, 'rejected', d.id, 'held');
      return false;
    }
    move(w, d, false, cause);
    if (d.sensor && p.sensor?.during) reopen(w, d, cause);
    return true;
  }
  const missing = w.missing(p[source].requires);
  if (missing.length) {
    w.emit(cause, 'rejected', d.id, missing.join(','));
    return false;
  }
  d.auto = true;
  const takeover = d.source !== null && p.takeover.some(t => t.from === d.source && t.to === source);
  if (!d.source || takeover) {
    if (takeover) cause = w.emit(cause, 'takeover', d.id, source, null, d.source);
    d.source = source;
  }
  if (d.phase === 'open') arm(w, d, cause, takeover || p[source].renew);
  else if (d.phase !== 'opening') move(w, d, true, cause);
  return true;
}

export function recheck(w: World, d: Gate, cause: Cause, previous: string[]) {
  if (!d.sensor) d.protected = false;
  if (!w.state.power) return;
  const p = w.config(d.id);
  if (d.phase === 'closing' && d.sensor && p.sensor?.during) reopen(w, d, cause);
  else if (d.phase === 'closing' && p.holds.some(id => w.state.switches.includes(id)))
    move(w, d, true, cause);
  const next = holds(w, d);
  if (next.join(',') !== previous.join(',')) cause = w.emit(cause, 'held', d.id, next.join(','), null, previous.join(','));
  arm(w, d, cause);
}

export function closeIfDue(w: World, d: Gate, cause: Cause) {
  w.stop(d);
  if (permitted(w, d)) drive(w, d, false, d.source!, cause);
}

export function stopDoors(w: World, cause: Cause) {
  for (const d of w.state.gates) {
    const policy = w.keep('door', d.id);
    const retain = policy?.resume === 'check';
    d.resume = retain && (d.phase === 'opening' || d.phase === 'closing' || d.phase === 'open') ? d.phase : null;
    if (retain && d.due !== null) {
      const left = d.due - w.now;
      cancel(w, d, cause);
      d.remaining = left;
    } else cancel(w, d, cause);
    if (d.motion !== null) {
      d.from = w.position(d);
      w.clock.cancel(d.motion);
      d.motion = null;
      d.phase = 'stopped';
      w.emit(cause, 'stopped', d.id, d.from);
    }
    d.auto = false;
    d.since = w.now;
  }
}

export function restoreDoors(w: World, cause: Cause) {
  for (const d of w.state.gates) {
    const phase = d.resume;
    d.resume = null;
    if (!phase || !d.source) continue;
    if (w.missing(w.config(d.id)[d.source].requires).length) {
      d.remaining = null;
      w.emit(cause, 'rejected', d.id, 'permission');
      continue;
    }
    const resume = w.emit(cause, 'resumed', d.id, phase);
    d.auto = true;
    if (phase === 'open') {
      if (holds(w, d).length) d.remaining = null;
      if (d.remaining !== null && w.keep('door', d.id)?.clock === 'continue')
        d.remaining = Math.max(0, d.remaining - (w.now - d.since));
      arm(w, d, resume);
    } else if (phase === 'closing' && holds(w, d).length) {
      w.emit(resume, 'rejected', d.id, 'held');
    } else {
      // Continuing the same stroke must not clear a request raised after
      // its original start. Only a genuine reversal creates a new edge.
      move(w, d, phase === 'opening', resume, true);
      if (phase === 'closing' && d.sensor && w.config(d.id).sensor?.during) reopen(w, d, resume);
    }
  }
}
