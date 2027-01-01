import { expect, test } from '@playwright/test';
import { editSequence, encodeEngineering, previewOrder } from '@cv/project';
import { flow, step } from '../../tools/m3-cases';
import { studioResources } from '../../tools/resource-catalog';
import { sample } from '../studio/m5-orders';
import { click, label, open, readOrder } from './m4-workbench';

test('F1 compares a numeric request-memory refresh constraint against the actual repeat',async({page})=>{
  const p=sample();
  p.rules.groups.find(g=>g.id==='open-out3')!.repeat.refresh=true;
  const press={kind:'press',id:'out3'} as const;
  const f=flow(previewOrder(p),[
    step('first',press,0,{kind:'count',target:{event:'pending',id:'open-out3'},count:1,scope:'caused',within:0}),
    step('repeat-input',press,3000),
  ]);
  await open(page,Buffer.from(await encodeEngineering(editSequence(p,f),studioResources())));
  await click(page,'流程编排');
  await click(page,'编辑步骤 2');
  await click(page,'添加预期');
  await label(page,'核对 · 事件').selectOption('refresh');
  await label(page,'核对 · 对象').selectOption('open-out3');
  await label(page,'核对 · 限定值').fill('8000');
  await click(page,'应用步骤');
  const file=await readOrder(page);
  expect(file.project.scenarios.flows[0]!.steps[1]!.checks[0]!.expect).toMatchObject({
    kind:'count', target:{event:'refresh',id:'open-out3',value:8000},
  });
  await open(page,file.bytes);
  await click(page,'流程编排');
  await click(page,'快速验证');
  await expect(page.getByTestId('flow-result')).toContainText('本次符合 · 3000 ms');
});
