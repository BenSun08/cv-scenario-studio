import { confirmSources, createOrder, encodeEngineering, inspectBatch, openEngineering, type StudioProject } from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

export const sample = () => createOrder({ number: 'DEMO-ARCH-001', layout: 'solo-3', language: 'zh' }, sampleResources());
export function verify(p: StudioProject) {
  const items = inspectBatch(p).filter(i => !i.reason);
  return items.length ? confirmSources(p, items.map(i => i.id), '合成资料 05') : p;
}
async function read(bytes: Uint8Array) {
  const doc = await openEngineering(bytes, sampleResources());
  if (doc.status === 'protected') throw Error(doc.issues.join());
  return doc.project;
}
export const orbit = async () => read(await packageSample(makeSample()));
export const reopen = async (p: StudioProject) => read(await encodeEngineering(p, sampleResources()));
