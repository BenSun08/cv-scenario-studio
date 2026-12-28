import { expect, it } from 'vitest';
import { encodeEngineering, openEngineering, type StudioProject } from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';
import { OrderDraft, type WriteOrder } from '../../apps/studio/src/orders/draft';

async function sample() {
  const doc = await openEngineering(await packageSample(makeSample()), sampleResources());
  if (doc.status === 'protected') throw Error('Invalid input');
  return doc.project;
}

it('keeps a newer change unsaved, binds the next write to the returned digest and never loses ancestry', async () => {
  const p = await sample();
  const draft = new OrderDraft(p, null);
  draft.edit({ ...p, order: { ...p.order, note: 'first' } });
  const receipt = { name: 'one.cvproj', digest: 'one' };
  const write: WriteOrder = async (snapshot, original, area) => {
    expect(original).toBeNull();
    expect(area).toBe('orders');
    expect(snapshot.order.note).toBe('first');
    await Promise.resolve();
    return receipt;
  };
  const first = draft.save(write);
  draft.edit({ ...p, order: { ...p.order, note: 'second' } });
  await first;
  expect(draft.dirty).toBe(true);
  expect(draft.project.manifest.workingSave).toBe(10);
  expect(draft.project.order.note).toBe('second');
  const previous = draft.project.manifest.snapshot;
  await draft.save(async (snapshot, original) => {
    expect(snapshot.studio.history).toContain(previous);
    expect(original).toEqual(receipt);
    return { name: receipt.name, digest: 'next' };
  });
  expect(draft.dirty).toBe(false);
  expect(draft.project.manifest.workingSave).toBe(11);
});

it('failed writes and recovery never become the saved baseline, even on retry', async () => {
  const p = await sample();
  const original = { name: 'current.cvproj', digest: 'begin' };
  const d = new OrderDraft(p, original);
  const edited: StudioProject = { ...p, order: { ...p.order, note: 'pending' } };
  d.edit(edited);
  await expect(d.save(async () => { throw Error('locked'); })).rejects.toThrow('locked');
  await d.save(async (_, target, area) => {
    expect(area).toBe('recovery');
    expect(target).toBeNull();
    return { name: 'auto.cvproj', digest: 'auto' };
  }, 'recovery');
  expect(d.dirty).toBe(true);
  expect(d.project).toBe(edited);
  await d.save(async (_, target) => {
    expect(target).toBe(original);
    return original;
  });
  expect(d.dirty).toBe(false);
});

it('keeps reviewed manifest fields readable across save, recovery, copy, and subsequent edits', async () => {
  const p = await sample();
  const row = p.sources.records[0]!;
  for (const key of ['workingSave', 'snapshot'] as const) p.sources.records.push({
    ...row, id: 'field-' + key, owner: p.manifest.id, field: '/' + key, current: 'manifest.json#/' + key,
    checkedValue: p.manifest[key], overridden: false, reference: null, state: 'verified',
  });
  const d = new OrderDraft(p, null, true);
  const write: WriteOrder = async snapshot => {
    const file = await openEngineering(await encodeEngineering(snapshot, sampleResources()), sampleResources());
    if (file.status !== 'ready') throw Error(file.issues.join());
    for (const key of ['workingSave', 'snapshot'] as const) {
      expect(file.project.sources.records.find(r => r.id === 'field-' + key)).toMatchObject({
        checkedValue: snapshot.manifest[key], reference: p.manifest[key], overridden: true, state: 'verified',
      });
    }
    return { name: 'copy.cvproj', digest: snapshot.manifest.snapshot };
  };
  await d.save(write, 'recovery');
  await d.save(write, 'exchange');
  const first = d.save(write, 'copy');
  d.edit({ ...p, order: { ...p.order, note: 'a later edit' } });
  await first;
  expect(d.project.order.note).toBe('a later edit');
  await encodeEngineering(d.project, sampleResources());
  await d.save(write);
  expect(d.project.manifest.workingSave).toBe(11);
  expect(p.manifest.workingSave).toBe(9);
});

it('updates only matching format reviews during import and rejects inconsistent originals', async () => {
  const input = makeSample();
  for (const key of ['format', 'minimumReader'] as const) input.sources.records.push({
    ...input.sources.records[0]!, id: 'field-' + key, owner: input.manifest.id, field: '/' + key,
    current: 'manifest.json#/' + key, checkedValue: 3, overridden: false, reference: null, state: 'verified',
  });
  const file = await openEngineering(await packageSample(input), sampleResources());
  if (file.status === 'protected') throw Error('Unexpected protection');
  expect(file.project.sources.records.at(-1)).toMatchObject({ checkedValue: 4, reference: 3, overridden: true });
  input.sources.records.at(-1)!.checkedValue = 4;
  await expect(openEngineering(await packageSample(input), sampleResources())).rejects.toThrow('minimumReader');
});
