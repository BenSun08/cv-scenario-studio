export type Sample = { ms: number; ok: true } |
  { ms: number; ok: false; code: 'timeout' | 'assertion' | 'operation' };

const phases = ['startup', 'open', 'edit', 'view', 'save', 'batch', 'preview', 'export', 'play', 'language', 'frame'];
const codes = ['timeout', 'assertion', 'operation', 'missing', 'mismatch'];

// Only finite sample indices and a small enumerated vocabulary leave the
// operation. Never copy error objects, paths, labels, free text or stack traces.
export function diagnostic(input: Record<string, unknown>) {
  const { phase, code, sequence } = input;
  return {
    phase: typeof phase === 'string' && phases.includes(phase) ? phase : 'unknown',
    sequence: typeof sequence === 'number' && Number.isSafeInteger(sequence) && sequence >= 0 ? sequence : null,
    code: typeof code === 'string' && codes.includes(code) ? code : 'unknown',
  };
}

export async function sample(action: () => unknown, deadlineMs = 60000): Promise<Sample> {
  const start = performance.now();
  try {
    await action();
    const ms = performance.now() - start;
    return ms < deadlineMs ? { ms, ok: true } : { ms, ok: false, code: 'timeout' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const code = name === 'TimeoutError' ? 'timeout' : name === 'AssertionError' ? 'assertion' : 'operation';
    return { ms: performance.now() - start, ok: false, code };
  }
}

export function summarize(samples: Sample[], kind: 'cold' | 'operation' = 'operation') {
  const count = samples.length;
  const failures = samples.filter(s => !s.ok || !Number.isFinite(s.ms) || s.ms < 0).length;
  if (failures) return { state: 'failed', count, failures };
  if (count !== (kind === 'cold' ? 5 : 20)) return { state: 'incomplete', count };
  const times = samples.map(s => s.ms).sort((a, b) => a - b);
  const max = times[count - 1]!;
  return kind === 'cold' ? { state: 'measured', count, max } :
    { state: 'measured', count, median: (times[9]! + times[10]!) / 2, p95: times[18]!, max };
}

export function report(phase: string, samples: Sample[], kind: 'cold' | 'operation' = 'operation') {
  const faults = samples.flatMap((s, i) => s.ok ? [] : [diagnostic({ phase, sequence: i + 1, code: s.code })]);
  return { phase, samples, summary: summarize(samples, kind), faults };
}
