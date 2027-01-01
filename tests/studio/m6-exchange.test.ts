import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkExchange } from '../../tools/m6-exchange';

it('TEST-015 exchanges distinct workspace copies, retains every private field and revalidates on changed inputs',async({onTestFinished})=>{
  const root=mkdtempSync(join(tmpdir(),'m6-cross-'));
  onTestFinished(()=>rmSync(root,{recursive:true}));
  const result=await checkExchange(root);
  expect(result.originalFormat).toBe(3);
  expect(result.editableFormat).toBe(4);
  expect(result.branches).toEqual(['hit','miss']);
  expect(result.records).toBeGreaterThan(2);
  expect(result.stale).toBe(result.records);
  expect(result.rechecked).toEqual(['pass','pass']);
  expect(result.privateEdit).toEqual(['difference','pass']);
  expect(result.recovered).toBe('former-enable');
  expect(result.protectedCapability).toBe('split-service-v2');
  const original=readFileSync(join(root,'west/orders/ORBIT-417.cvproj'));
  expect(readFileSync(join(root,'east/orders/ORBIT-417.cvproj'))).toEqual(original);
  // The same target cannot be reused, even with the exact same inputs.
  await expect(checkExchange(root)).rejects.toThrow(/EEXIST/);
  expect(readFileSync(join(root,'west/orders/ORBIT-417.cvproj'))).toEqual(original);
});
