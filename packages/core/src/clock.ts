// Stable phases: physical boundaries, input in arrival order, conditional tasks.
type Phase = 0 | 1 | 2;
export type Task<T> = { id: number; at: number; phase: Phase; data: T };
type Checkpoint<T> = { now: number; serial: number; pending: Task<T>[] };

// Domain snapshots contain only checked JSON data. No closures, renderer handles
// or real-time counters can be resurrected on the next attempt.
export const copyState = <T>(data: T): T => JSON.parse(JSON.stringify(data));

export class Clock<T> {
  private state: Checkpoint<T> = { now: 0, serial: 0, pending: [] };

  get now() { return this.state.now; }
  get next() { return this.state.pending[0]?.at; }

  schedule(at: number, phase: Phase, data: T) {
    this.checkTime(at);
    const id = ++this.state.serial;
    this.state.pending.push({ id, at, phase, data });
    this.state.pending.sort((a, b) => a.at - b.at || a.phase - b.phase || a.id - b.id);
    return id;
  }

  cancel(id: number | null) {
    this.state.pending = this.state.pending.filter(item => item.id !== id);
  }

  advance(until: number, dispatch: (task: Task<T>) => void, beforeConditional = false) {
    this.checkTime(until);
    let count = 0;
    while (this.next !== undefined && this.next <= until) {
      if (beforeConditional && this.next === until && this.state.pending[0]!.phase === 2) break;
      if (++count > 10000) throw new Error('Logical event budget exceeded');
      const next = this.state.pending.shift()!;
      this.state.now = next.at;
      dispatch(next);
    }
    this.state.now = until;
  }

  snapshot() { return copyState(this.state); }
  restore(checkpoint: Checkpoint<T>) { this.state = copyState(checkpoint); }

  private checkTime(at: number) {
    if (!Number.isSafeInteger(at) || at < this.now) throw new RangeError('Invalid logical time');
  }
}
