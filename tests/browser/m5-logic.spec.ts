import { expect, test } from '@playwright/test';
import { button, click, create, label, open, readOrder } from './m4-workbench';
import { verifySources } from './m5-workbench';

test('L1 applies T2 twice, changes one pin, derives L2 and preserves condition structure and title across reopen',async({page})=>{
  await create(page);
  await click(page,'业务规则');
  for (const name of ['开关呼叫','第二组呼叫']) {
    await click(page,'功能预设');
    await label(page,'预设规则名').fill(name);
    await label(page,'关联请求').selectOption('accessible');
    await click(page,'按值复制');
    await click(page,'确认变更');
  }
  await click(page,'选择规则 开关呼叫');
  await click(page,'编辑规则');
  await label(page,'触发方式').selectOption('enter');
  await label(page,'互斥优先级').fill('70');
  await label(page,'条件 1 · 类型').selectOption('all');
  await click(page,'添加条件 1');
  await label(page,'条件 1.2 · 类型').selectOption('not');
  await label(page,'条件 1.2.1 · 类型').selectOption('sensor');
  await label(page,'条件 1.2.1 · 对象').selectOption('D2');
  await label(page,'命中 1 · 目标').selectOption('with-pram');
  await label(page,'请求生命周期').selectOption('release');
  await click(page,'展开判定表');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('4 / 4');
  await expect(dialog).toContainText('仍满足');
  await click(page,'核对规则');
  await click(page,'确认变更');
  await click(page,'L2 判定表');
  await expect(page.getByTestId('rule-table')).toContainText('婴儿车下车请求');
  await expect(page.getByTestId('branches')).toContainText(':unchanged');
  await verifySources(page);
  const {bytes,project} = await readOrder(page);
  expect(project.rules.logic).toHaveLength(2);
  expect(project.rules.logic[0]).toMatchObject({mode:'enter',priority:70,when:{kind:'all',tests:[
    {kind:'switch',id:'enable',on:true},{kind:'not',test:{kind:'sensor',id:'D2',on:true}}]},
    hit:[{kind:'request',id:'with-pram'}],miss:[{kind:'release',id:'with-pram'}]});
  expect(project.rules.logic[1]).toMatchObject({mode:'match',priority:10,hit:[{id:'accessible'}]});
  await open(page,bytes);
  await click(page,'业务规则');
  await click(page,'选择规则 开关呼叫');
  await expect(page.getByTestId('rule-summary')).toContainText('T2');
  await expect(page.getByTestId('rule-summary')).toContainText('修订 2');
  await click(page,'编辑规则');
  await expect(label(page,'条件 1.2.1 · 对象')).toHaveValue('D2');
});

test('L2 explains missing or contradictory branches before changing history. Explicit no-op is distinct',async({page})=>{
  await create(page);
  await click(page,'业务规则');
  await click(page,'新建规则');
  await label(page,'规则名称').fill('待复核');
  await click(page,'展开判定表');
  await expect(page.getByRole('dialog')).toContainText('未命中未配置');
  await expect(button(page,'核对规则')).toBeDisabled();
  await click(page,'返回规则');
  await label(page,'未命中明确无动作').check();
  await label(page,'条件 1 · 类型').selectOption('all');
  await click(page,'添加条件 1');
  await label(page,'条件 1.2 · 状态').selectOption('off');
  await click(page,'展开判定表');
  await expect(page.getByRole('dialog')).toContainText('条件矛盾');
  await expect(button(page,'核对规则')).toBeDisabled();
  await click(page,'返回规则');
  await label(page,'条件 1 · 类型').selectOption('any');
  await click(page,'展开判定表');
  await click(page,'核对规则');
  await click(page,'确认变更');
  await click(page,'撤销');
  await expect(button(page,'选择规则 待复核')).toHaveCount(0);
  await expect(button(page,'撤销')).toBeDisabled();
});

test('L1 exposes controlled intents and blocks an equal-priority conflict until precedence is explicit',async({page})=>{
  await create(page);
  await click(page,'业务规则');
  await click(page,'功能预设');
  await label(page,'预设规则名').fill('联动甲');
  await label(page,'关联请求').selectOption('ordinary');
  await click(page,'按值复制');
  await click(page,'确认变更');
  await click(page,'新建规则');
  await label(page,'规则名称').fill('联动乙');
  await label(page,'触发事件').selectOption('switch');
  await label(page,'条件 1 · 类型').selectOption('switch');
  await label(page,'命中 1 · 意图').selectOption('reject');
  await label(page,'命中 1 · 目标').selectOption('ordinary');
  await label(page,'未命中明确无动作').check();
  await expect(label(page,'命中 1 · 意图').locator('option')).toHaveCount(5);
  await click(page,'展开判定表');
  await expect(page.getByRole('dialog')).toContainText('同优先级互斥');
  await expect(button(page,'核对规则')).toBeDisabled();
  await click(page,'返回规则');
  await label(page,'互斥优先级').fill('55');
  await click(page,'展开判定表');
  await expect(page.getByRole('dialog')).toContainText('优先级 55 胜出');
  await click(page,'核对规则');
  await click(page,'确认变更');
  await click(page,'移除规则');
  await click(page,'确认变更');
  expect((await readOrder(page)).project.rules.logic).toHaveLength(1);
});

test('L2 names the lower winning pair exposed by entering or deleting a stronger rule',async({page})=>{
  await create(page);
  await click(page,'业务规则');
  for (const name of ['先决条件','受理','拒绝']) {
    await click(page,'功能预设');
    await label(page,'预设规则名').fill(name);
    await label(page,'关联请求').selectOption('ordinary');
    await click(page,'按值复制');
    await click(page,'确认变更');
    if (name==='受理') continue;
    await click(page,'编辑规则');
    if (name==='先决条件') await label(page,'互斥优先级').fill('20');
    else await label(page,'命中 1 · 意图').selectOption('reject');
    await click(page,'展开判定表');
    await click(page,'核对规则');
    await click(page,'确认变更');
  }
  await click(page,'选择规则 先决条件');
  await click(page,'编辑规则');
  await label(page,'触发方式').selectOption('enter');
  await click(page,'展开判定表');
  const issue=page.getByRole('dialog').locator('.logic-notes .order-issue');
  await expect(issue).toContainText('同优先级互斥');
  await expect(issue).toContainText('受理 · 拒绝');
  await expect(button(page,'核对规则')).toBeDisabled();
  await click(page,'返回规则');
  await click(page,'取消');
  await click(page,'移除规则');
  await expect(page.getByRole('alert')).toContainText('同优先级互斥');
  await expect(page.locator('[data-rule-id]')).toHaveCount(3);
});
