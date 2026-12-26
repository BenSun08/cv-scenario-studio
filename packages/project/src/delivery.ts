import JSZip from 'jszip';
import { parseOrder, parsePayload, readySchema, type Order } from '@cv/core';
import { flowTrial, Trial, type Result } from '@cv/scenario';
import { digest, encodeProject, sameBytes } from './container';
import { parseProject, projectOrder, type Project } from './project';

const marker = 'name="cv-order" content="CV_ORDER_ENCODED"';
const bytes = (text: string) => new TextEncoder().encode(text);

export function assemble(template: string, order: Order) {
  if (template.split(marker).length !== 2) throw new Error('播放器模板不匹配');
  const value = encodeURIComponent(JSON.stringify(parseOrder(order)));
  parsePayload(value);
  return template.replace(marker, 'name="cv-order" content="' + value + '"');
}

function proof(trial: Trial, entry: string, kind: 'delay' | 'rings') {
  const row = trial.results[0];
  if (!trial.complete || !row || row.command !== entry || row.result === 'timeout' || row.actual === null ||
      !trial.engine.events.some(e => e.command === entry && e.kind === (kind === 'delay' ? 'opened' : 'accepted')))
    throw new Error('未完成观察或未命中目标条件 ' + entry);
  return { entry, kind, row, events: trial.engine.events };
}

function check(order: Order, verification: Project['verification']) {
  const checks = order.flows.map(flow => {
    const trial = flowTrial(order, flow);
    trial.advance(120000);
    return proof(trial, flow.id, 'delay');
  });
  const probe = new Trial(order, [{
    id: verification.id, at: 0, command: { kind: 'press', button: verification.buttonId },
    check: { kind: 'count', event: 'ring', expected: verification.expectedRings, durationMs: 1300 },
  }]);
  probe.advance(1300);
  checks.push(proof(probe, verification.id, 'rings'));
  return checks;
}

function lock<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) lock(item);
    Object.freeze(value);
  }
  return value;
}

export async function freeze(input: Project, template: string) {
  const project = parseProject(input);
  const order = projectOrder(project);
  const html = assemble(template, order);
  const checks = check(order, project.verification);
  const source = await digest(await encodeProject(project));
  const challenge = { id: crypto.randomUUID(), digest: await digest(bytes(html)) };
  return lock({ challenge, source, html, order, checks });
}

export type Candidate = Awaited<ReturnType<typeof freeze>>;
export type Receipt = Candidate['challenge'] & { session: string };
export type Reasons = Record<string, string>;

export function matchesReady(candidate: Candidate, active: { id: string; source: object },
  event: { origin: string; source: unknown; data: unknown }) {
  if (!active.source || event.source !== active.source || event.origin !== 'null') return false;
  const parsed = readySchema.safeParse(event.data);
  if (!parsed.success) return false;
  const message = parsed.data;
  return message.session === active.id && message.id === candidate.challenge.id &&
    message.digest === candidate.challenge.digest && message.order === JSON.stringify(candidate.order);
}

export function allowed(candidate: Candidate, receipt: Receipt | null, session: string, reasons: Reasons) {
  return receipt !== null && receipt.id === candidate.challenge.id && receipt.session === session &&
    receipt.digest === candidate.challenge.digest &&
    candidate.checks.every(({ row, entry }) => row.result === 'pass' ||
      (row.result === 'difference' && Object.hasOwn(reasons, entry) &&
       !!reasons[entry]?.trim() && reasons[entry]!.length <= 200));
}

export async function record(project: Project, candidate: Candidate, receipt: Receipt | null,
  session: string, reasons: Reasons) {
  if (!allowed(candidate, receipt, session, reasons) || await digest(bytes(candidate.html)) !== candidate.challenge.digest)
    throw new Error('请重新预览或补全差异原因');
  const archive = await encodeProject(project);
  if (await digest(archive) !== candidate.source) throw new Error('工程已变更，需要重新预览');
  const checks = candidate.checks.map(({ entry, kind, row, events }) => ({
    entry, kind, row, events, ...(row.result === 'difference' ? { reason: reasons[entry]!.trim() } : {}),
  }));
  const evidence = {
    format: 1, delivery: crypto.randomUUID(), recorded: new Date().toISOString(),
    source: candidate.source, receipt, checks, selected: project.selected,
    target: 'DEMO-ARCH-001-' + candidate.challenge.digest.slice(0, 16) + '.html',
  };
  const zip = new JSZip();
  const entries: Record<string, Uint8Array> = {
    'evidence.json': bytes(JSON.stringify(evidence, null, 2)),
    'snapshot.cvproj': archive,
    'preview.html': bytes(candidate.html),
  };
  for (const [name, content] of Object.entries(entries)) zip.file(name, content);
  const data = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
  const read = await JSZip.loadAsync(data, { checkCRC32: true });
  for (const [name, content] of Object.entries(entries)) {
    if (!sameBytes(content, await read.file(name)!.async('uint8array'))) throw new Error('记录校验失败');
  }
  return { data, evidence, hash: await digest(data) };
}

export function measure(row: Result, kind: 'delay' | 'rings') {
  const unit = kind === 'delay' ? ' 秒' : ' 次';
  const format = (v: number) => (kind === 'delay' ? v / 1000 : v) + unit;
  return { expected: format(row.expected), actual: row.actual === null ? '未完成' : format(row.actual) };
}
