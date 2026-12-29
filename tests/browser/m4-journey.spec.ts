import { expect, test } from '@playwright/test';
import { compareOrders } from '@cv/project';
import { buildBase, referenceBus, inspectVehicle } from '../../tools/order-journey';
import { url } from './m4-workbench';

test('M4 continuous order keeps a user-installed switch, pinned template and the four distinct mechanisms after reference and reopen',async({page})=>{
  const base = await buildBase(page,url);
  const mixed = await referenceBus(page,url,base);
  expect(compareOrders(base.project,mixed.project).relation).toBe('reference');
  await inspectVehicle(page,url,mixed);
});
