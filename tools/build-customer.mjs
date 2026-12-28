import { readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport(name, { configFile: false })).module;
const { assembleCustomer } = await load('./packages/project/src/customer.ts');
const { customerOrder } = await load('./tools/customer-orders.ts');
const { independentOrder } = await load('./tools/independent-order.ts');
const path = 'apps/player/dist/customer/';
const template = readFileSync(path + 'template.html', 'utf8');
const orders = {
  index: customerOrder('artic-4'), 'solo-2': customerOrder('solo-2'),
  'solo-3': customerOrder('solo-3'), 'artic-3': customerOrder('artic-3'), orbit: independentOrder(),
};
for (const [name, order] of Object.entries(orders)) {
  const html = assembleCustomer(template, order);
  writeFileSync(path + name + '.html', html);
  console.log(order.id, order.layout, Buffer.byteLength(html), 'bytes');
}
