import { expect, it } from 'vitest';
import { encodeEngineering, initialChange, openEngineering, previewOrder, saveRevision } from '@cv/project';
import { orderLoad, measuredMembers, verifyMeasuredSave } from '../../tools/order-load';
import { profiles } from '../../tools/scale';
import { studioResources } from '../../tools/resource-catalog';
import { summarize } from '../../tools/measurement';
import { checkWriteSize, ProjectSizeError, writeMembers } from '../../packages/project/src/engineering-zip';

it('checks inclusive write limits and identifies whether to reduce graphics, another member or the whole project', async () => {
  const MiB = 1024 ** 2;
  const asset = 'assets/references.json';
  expect(() => checkWriteSize(128 * MiB, asset, 64 * MiB)).not.toThrow();
  expect(() => checkWriteSize(128 * MiB, 'manifest.json', 65536)).not.toThrow();
  expect(() => checkWriteSize(128 * MiB + 1)).toThrow(/128 MiB/);
  expect(() => checkWriteSize(128 * MiB + 1, 'rules.json', 63 * MiB)).toThrow(ProjectSizeError);
  expect(() => checkWriteSize(116 * MiB, asset, 64 * MiB + 1)).toThrow(/图案.*64 MiB.*撤销/);
  expect(() => checkWriteSize(116 * MiB, 'rules.json', 64 * MiB + 1)).toThrow(/rules\.json.*64 MiB/);
  const p = await orderLoad(profiles[0]!);
  // Isolate the archive writer. The production schema caps individual fields earlier.
  const inflated = { ...p, manifest: { ...p.manifest, note: 'x'.repeat(65536) } };
  await expect(writeMembers(inflated)).rejects.toThrow(/manifest\.json.*64 KiB/);
});

it('P1-09 fixes all 13 workloads, counts the real inputs and never reports partial or failed timings as a percentile',async()=>{
  expect(profiles).toHaveLength(13);
  const input = profiles[0]!;
  const p = await orderLoad(input);
  expect(measuredMembers(p)).toEqual({devices:30,rules:50,flows:10,steps:10,bytes:2_000_000});
  const catalog = studioResources();
  const bytes = await encodeEngineering(p,catalog);
  const copy = await openEngineering(bytes,catalog);
  if (copy.status !== 'ready') throw Error('Unreadable performance order');
  const o = previewOrder(copy.project);
  expect(o.buttons).toHaveLength(30);
  expect(o.rules).toHaveLength(50);
  expect(o.flows).toHaveLength(10);
  expect(o.flows.every(f=>f.steps.length === 10)).toBe(true);
  expect(o.buttons.filter(b=>b.face?.image)).toHaveLength(20);
  const same = await encodeEngineering(await orderLoad(input),catalog);
  expect(Buffer.compare(bytes,same)).toBe(0);
  const invalid = structuredClone(copy.project);
  invalid.scenarios.flows[2]!.steps.pop();
  expect(()=>measuredMembers(invalid)).toThrow();
  const changed = initialChange(p,{...p.order.initial,on:['enable']});
  const saved = saveRevision(changed,'save-test','2026-12-28T00:00:00.000Z');
  const inputBytes = await encodeEngineering(saved,catalog);
  const stale = saveRevision(p,'save-test','2026-12-28T00:00:00.000Z');
  await expect(verifyMeasuredSave(input,await encodeEngineering(stale,catalog),catalog)).rejects.toThrow();
  await expect(verifyMeasuredSave(input,inputBytes.slice(0,-1),catalog)).rejects.toThrow();
  await expect(verifyMeasuredSave(profiles[1]!,inputBytes,catalog)).rejects.toThrow();
  await expect(verifyMeasuredSave(input,inputBytes,catalog)).resolves.toBeUndefined();
  const rows = Array.from({length:20},(_,i)=>({ok:true as const,ms:i+1}));
  expect(summarize(rows)).toMatchObject({median:10.5,p95:19,max:20});
  expect(summarize(rows.slice(1)).state).toBe('incomplete');
  expect(summarize([...rows.slice(1),{ok:false,code:'timeout',ms:61000}]).state).toBe('failed');
});
