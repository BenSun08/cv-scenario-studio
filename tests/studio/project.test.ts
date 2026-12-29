import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import JSZip from 'jszip';
import {
  decodeProject, encodeProject, example, migrateCopy, parseProject, projectOrder, withDelay,
} from '@cv/project';

test('only the second door exterior delay changes, even after saving and reopening', async () => {
  const original = example();
  const saved = await encodeProject(original);
  const edited = withDelay(await decodeProject(saved), 3000);
  const reopened = await decodeProject(await encodeProject(edited));
  expect(reopened.order.doors[1]?.insideMs).toBe(7000);
  expect(reopened.order.doors[1]?.outsideMs).toBe(3000);
  expect(reopened.order.flows[0]?.expectedMs).toBe(5000);
  const expected = structuredClone(original);
  expected.order.doors[1]!.outsideMs = 3000;
  expect(reopened).toEqual(expected);
  expect(await decodeProject(saved)).toEqual(original);
  expect(await encodeProject(original)).toEqual(saved);
});

test('customer projection uses explicit fields and drops only excluded dependencies', () => {
  const data = example();
  const customer = projectOrder(data);
  expect(customer.buttons).toHaveLength(4);
  expect(customer.flows.map(flow => flow.id)).toEqual(['flow-out']);
  expect(JSON.stringify(customer)).not.toMatch(/ENGINEERING|EXCLUDED|fixture-ref|internal-case/);
  data.selected = [];
  expect(projectOrder(data).flows).toEqual([]);
  expect(projectOrder(data).buttons).toEqual(customer.buttons);
  expect(projectOrder(data).texts.map(text => text.id)).not.toContain('title-out');
});

test.each([
  ['duplicate', (p: ReturnType<typeof example>) => { p.order.buttons[1]!.id = 'outside'; }],
  ['reference', (p: ReturnType<typeof example>) => { p.order.rules[0]!.targetId = 'D9'; }],
  ['capability', (p: ReturnType<typeof example>) => { p.capabilities.push('CAN'); }],
  ['sensor', (p: ReturnType<typeof example>) => { p.order.doors[1]!.sensor = false; }],
  ['reference', (p: ReturnType<typeof example>) => { p.selected = ['missing']; }],
  ['time', (p: ReturnType<typeof example>) => { p.order.doors[1]!.outsideMs = -1000; }],
  ['text', (p: ReturnType<typeof example>) => { p.order.texts[0]!.en = ' '; }],
] as const)('rejects bad %s', (problem, corrupt) => {
  const p = example();
  corrupt(p);
  expect(() => parseProject(p)).toThrow(new RegExp(problem + '|invalid|too_small', 'i'));
});

test('no silent truncation of unknown fields or silent delivery with unknown sources', () => {
  const p = example();
  expect(() => parseProject({ ...p, extra: 5 })).toThrow();
  p.source.verified = false;
  expect(parseProject(p).source.verified).toBe(false);
  expect(() => projectOrder(p)).toThrow(/source/);
});

test('migration writes a different container and preserves identity, sources and independent oracles', async () => {
  const original = example();
  const old = await encodeProject(original, 1);
  const copy = old.slice();
  const migrated = await migrateCopy(old);
  expect(migrated).not.toEqual(old);
  expect(await decodeProject(migrated)).toEqual(original);
  await expect(decodeProject(migrated, 1)).rejects.toThrow(/format/);
  await expect(decodeProject(old)).rejects.toThrow(/format/);
  expect(await decodeProject(old, 1)).toEqual(original);
  expect(old).toEqual(copy);
  await expect(migrateCopy(old, async () => { throw new Error('readback failed'); })).rejects.toThrow('readback');
  expect(await decodeProject(old, 1)).toEqual(original);
  expect(old).toEqual(copy);
});

test('corruption, path aliases, symlinks, compression and excess data do not replace the active project', async () => {
  const source = example();
  const valid = await encodeProject(source);
  const files = await JSZip.loadAsync(valid);
  const manifest = await files.file('manifest.json')!.async('string');
  const order = await files.file('project.json')!.async('string');
  const variants: Uint8Array[] = [valid.slice(0, -3), new Uint8Array(2_200_000)];
  for (const path of ['../project.json', '/project.json', 'C:/project.json', 'x\\project.json', 'PROJECT.JSON']) {
    const zip = new JSZip().file('manifest.json', manifest).file(path, order, { createFolders: false });
    variants.push(await zip.generateAsync({ type: 'uint8array' }));
  }
  variants.push(await files.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
  const link = new JSZip().file('manifest.json', manifest).file('project.json', order, { unixPermissions: 0o120777 });
  variants.push(await link.generateAsync({ type: 'uint8array', platform: 'UNIX' }));
  for (const [key, text] of [
    ['manifest.json', manifest.replace('DEMO-ARCH-001', 'DEMO-ARCH-002')],
    ['project.json', order.replace('5000', '3000')],
  ] as const) {
    const zip = await JSZip.loadAsync(valid);
    variants.push(await zip.file(key, text).generateAsync({ type: 'uint8array' }));
  }
  const extra = files.file('projec2.json', order);
  const duplicate = await extra.generateAsync({ type: 'uint8array' });
  variants.push(duplicate.slice());
  const inflated = valid.slice();
  new DataView(inflated.buffer).setUint32(22, 0xffff_ffff, true);
  variants.push(inflated);
  const marker = new TextEncoder().encode('projec2.json');
  for (let i = 0; i <= duplicate.length - marker.length; i++) {
    if (marker.every((value, j) => duplicate[i+j] === value)) duplicate.set(new TextEncoder().encode('project.json'), i);
  }
  variants.push(duplicate);
  let active = source;
  for (const payload of variants) {
    await expect(decodeProject(payload).then(project => { active = project; })).rejects.toThrow();
    expect(active).toBe(source);
  }
});

test('frozen experimental files reopen as the complete order before and after the edit', async () => {
  for (const seconds of [5, 3]) {
    const bytes = await readFile('tests/fixtures/m2/demo-v2-' + seconds + 's.cvproj');
    const expected = withDelay(example(), seconds * 1000);
    expect(await decodeProject(bytes)).toEqual(expected);
    expect(bytes.equals(await encodeProject(expected))).toBe(true);
  }
});
