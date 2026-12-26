import { expect, test } from 'vitest';
import JSZip from 'jszip';
import { record, decodeProject, digest, example, projectOrder, withDelay, assemble, freeze, allowed, matchesReady, type Receipt } from '@cv/project';
import { parsePayload, type Ready } from '@cv/core';
import { readFile } from 'node:fs/promises';

const template = '<!doctype html><meta name="cv-order" content="CV_ORDER_ENCODED">';
const edited = () => withDelay(example(), 3000);
const token = () => crypto.randomUUID();
const payload = (html: string) => html.match(/name="cv-order" content="([^"]+)"/)![1]!;

test('sample built for the standalone entry is the exact allowlisted order', async () => {
  expect(JSON.parse(await readFile('tests/fixtures/m2/customer.json', 'utf8'))).toEqual(projectOrder(example()));
});

test('serialize only data, including quotes, newlines, literal closing tags and Unicode', () => {
  const input = edited();
  const text = '引号 " </script><script>window.bad=1</script>\n🚍 <img src="https://example.invalid">';
  input.order.texts[0]!.zh = text;
  const order = projectOrder(input);
  const html = assemble(template, order);
  expect(parsePayload(payload(html))).toEqual(order);
  expect(html).not.toContain(text);
  expect(html).not.toContain('<script>');
  expect(() => assemble(template + template, order)).toThrow();
  expect(() => assemble('<title>missing</title>', order)).toThrow();
  expect(() => parsePayload('!')).toThrow();
  expect(() => parsePayload('x'.repeat(4_000_000))).toThrow();
});

test('fresh session, candidate, source window, opaque origin and exact schema are all required', async () => {
  const candidate = await freeze(edited(), template);
  const active = { id: token(), source: {} };
  const data: Ready = { ...candidate.challenge, type: 'cv-ready-v1', session: active.id,
    order: JSON.stringify(candidate.order), interactive: true, isolated: true };
  const message = { origin: 'null', source: active.source, data };
  expect(matchesReady(candidate, active, message)).toBe(true);
  for (const bad of [
    { ...message, source: {} }, { ...message, origin: 'https://example.invalid' }, { ...message, data: null },
    ...[{ session: token() }, { id: token() }, { order: '{}' }, { digest: '' }, { extra: true },
      { isolated: false }, { interactive: 'yes' }, { type: 'write' }].map(p => ({ ...message, data: { ...data, ...p } })),
  ]) expect(matchesReady(candidate, active, bad)).toBe(false);
  expect(matchesReady(candidate, { ...active, id: token() }, message)).toBe(false);
});

test('only the observed difference can be retained and every retained result has a reason', async () => {
  const p = edited();
  const candidate = await freeze(p, template);
  expect(candidate.checks.map(c => c.row.result)).toEqual(['difference', 'pass']);
  expect(candidate.checks[0]!.row).toMatchObject({ actual: 3000, expected: 5000 });
  expect(await digest(new TextEncoder().encode(candidate.html))).toBe(candidate.challenge.digest);
  const receipt: Receipt = { ...candidate.challenge, session: token() };
  const reasons = { 'flow-out': '现场时序对照' };
  expect(allowed(candidate, null, receipt.session, reasons)).toBe(false);
  expect(allowed(candidate, receipt, token(), reasons)).toBe(false);
  expect(allowed(candidate, receipt, receipt.session, { 'flow-out': '  ' })).toBe(false);
  expect(allowed(candidate, receipt, receipt.session, { unused: 'arbitrary' })).toBe(false);
  expect(allowed(candidate, receipt, receipt.session, reasons)).toBe(true);
  p.verification.expectedRings = 3;
  const revised = await freeze(p, template);
  expect(revised.html).toBe(candidate.html);
  expect(revised.source).not.toBe(candidate.source);
  expect(allowed(revised, receipt, receipt.session, reasons)).toBe(false);
  expect(allowed(revised, { ...revised.challenge, session: receipt.session }, receipt.session, reasons)).toBe(false);
  p.source.verified = false;
  await expect(freeze(p, template)).rejects.toThrow();
});

test('failed or unobserved independent probes block the candidate', async () => {
  const p = edited();
  p.verification.buttonId = 'inside';
  await expect(freeze(p, template)).rejects.toThrow();
});

test('a private record freezes the exact project, HTML and one reason without mutating either input', async () => {
  const p = edited();
  const candidate = await freeze(p, template);
  const receipt = { ...candidate.challenge, session: token() };
  const reasons = { 'flow-out': 'Compare the earlier close' };
  const result = await record(p, candidate, receipt, receipt.session, reasons);
  const archive = await JSZip.loadAsync(result.data, { checkCRC32: true });
  expect(await archive.file('preview.html')!.async('string')).toBe(candidate.html);
  expect(await decodeProject(await archive.file('snapshot.cvproj')!.async('uint8array'))).toEqual(p);
  expect(result.evidence.checks[0]?.reason).toBe(reasons['flow-out']);
  expect(result.evidence.checks[1]).not.toHaveProperty('reason');
  expect(candidate.html).not.toContain(reasons['flow-out']);
  expect(Object.isFrozen(candidate.checks[0])).toBe(true);
  await expect(record(p, candidate, null, receipt.session, reasons)).rejects.toThrow();
  p.verification.expectedRings++;
  await expect(record(p, candidate, receipt, receipt.session, reasons)).rejects.toThrow();
});
