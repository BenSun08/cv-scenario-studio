import { expect, it } from 'vitest';
import { openEngineering, type StudioProject } from '@cv/project';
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
