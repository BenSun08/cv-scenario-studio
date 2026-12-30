import { expect, test } from '@playwright/test';
import { button, click, create, label, readOrder, selectedId, upload, url } from './m4-workbench';
import { preview } from './m5-workbench';
import { encodeEngineering, openEngineering } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { makeSample } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

test('W2-01/02/03/04/05 keep unapplied edits across views and confirm one deduplicated batch', async ({page}) => {
  await create(page);
  await click(page,'车辆与门');
  await page.locator('[data-mount-id="mount-out2"]').click();
  await click(page,'参数矩阵');
  await expect(label(page,'2 号门车外延时（秒）')).toHaveValue('5');
  await label(page,'2 号门车外延时（秒）').fill('3');
  await click(page,'车辆与门');
  expect(await selectedId(page)).toBe('out2');
  await expect(page.getByTestId('door-strategy')).toContainText('车外 5 秒');
  await expect(button(page,'保存工程')).toBeDisabled();
  await click(page,'参数矩阵');
  await expect(label(page,'2 号门车外延时（秒）')).toHaveValue('3');
  await click(page,'按按钮');
  await label(page,'2 号门车外自助开门延时（秒）').fill('4');
  await click(page,'核对修改');
  await expect(page.getByRole('dialog')).toContainText('冲突');
  await expect(button(page,'确认套用')).toBeDisabled();
  await click(page,'返回修改');
  await label(page,'2 号门车外自助开门延时（秒）').fill('3');
  await click(page,'按门');
  await label(page,'批量秒数').fill('3');
  await click(page,'填入同来源');
  await click(page,'核对修改');
  await expect(page.getByRole('dialog')).toContainText('仅手动');
  await expect(page.getByRole('dialog')).toContainText('2 项改动');
  await click(page,'取消整批');
  await expect(button(page,'撤销')).toBeDisabled();
  await label(page,'批量秒数').fill('3');
  await click(page,'填入同来源');
  await click(page,'核对修改');
  await click(page,'确认套用');
  await click(page,'撤销');
  await expect(label(page,'2 号门车外延时（秒）')).toHaveValue('5');
  await click(page,'重做');
  const {project} = await readOrder(page);
  expect(project.rules.policies.slice(1).map(d=>[d.outside.close?.ms,d.inside.close?.ms])).toEqual([[3000,7000],[3000,7000]]);
});

test('W2-06/08 restore from exact original or independent basis, persist and guard missing snapshots', async ({page}) => {
  await page.goto(url);
  await upload(page,await packageSample(makeSample()));
  await click(page,'参考新建');
  await label(page,'新订单号').fill('COPY-W2');
  await click(page,'建立工程');
  await click(page,'来源核实');
  await click(page,'批量核实');
  await label(page,'核实依据').fill('合成资料 W2');
  await click(page,'确认所选');
  await click(page,'参数矩阵');
  const field = label(page,'2 号门车外延时（秒）');
  for (const value of ['4','3']) {
    await field.fill(value);
    await click(page,'核对修改');
    await click(page,'确认套用');
  }
  await click(page,'撤销');
  await expect(field).toHaveValue('4');
  await click(page,'重做');
  await field.focus();
  await click(page,'恢复参考订单值');
  await expect(page.getByRole('dialog')).toContainText('4.1 秒');
  await click(page,'确认套用');
  await expect(field).toHaveValue('4.1');
  await click(page,'撤销');
  await field.focus();
  await click(page,'恢复字段依据值');
  await click(page,'确认套用');
  await expect(field).toHaveValue('5');
  await click(page,'撤销');
  const {bytes,project} = await readOrder(page);
  expect(project.rules.policies[1]!.inside.close?.ms).toBe(6600);
  await page.reload();
  await upload(page,bytes);
  await click(page,'打开工程');
  await click(page,'参数矩阵');
  await field.focus();
  await expect(field).toHaveValue('3');
  await expect(button(page,'恢复参考订单值')).toBeDisabled();
  await expect(button(page,'恢复字段依据值')).toBeEnabled();
});

test('W2-07 editing a tested copy expires the trial, keeping independent expectations',async({page})=>{
  await page.goto(url);
  const original = makeSample();
  await upload(page,await packageSample(original));
  await click(page,'继续修订');
  await preview(page);
  await click(page,'参数矩阵');
  await label(page,'2 号门车外延时（秒）').fill('3');
  await click(page,'核对修改');
  await click(page,'确认套用');
  await click(page,'试演与反查');
  await expect(page.getByTestId('trial-state')).toHaveText('试演已过期');
  await expect(page.locator('iframe')).toHaveCount(0);
  const {project} = await readOrder(page);
  expect(project.verification).toEqual(original.verification);
  expect(project.scenarios.flows).toEqual(original.scenarios.flows);
  expect(project.studio.recheck?.length).toBeGreaterThan(0);
});

test('W2 resolves the saved reference by snapshot and normalized content, rejects conflicting originals',async({page})=>{
  const bytes = await packageSample(makeSample());
  await page.goto(url);
  await upload(page,bytes);
  await click(page,'参考新建');
  await label(page,'新订单号').fill('RESTORE-PIN');
  await click(page,'建立工程');
  await click(page,'来源核实');
  await click(page,'批量核实');
  await label(page,'核实依据').fill('合成参考快照');
  await click(page,'确认所选');
  await click(page,'参数矩阵');
  const field = label(page,'2 号门车外延时（秒）');
  await field.fill('3');
  await click(page,'核对修改');
  await click(page,'确认套用');
  const saved = await readOrder(page);
  const original = await openEngineering(bytes,studioResources());
  if (original.status!=='ready') throw Error('Expected a complete original');
  original.project.rules.policies[1]!.inside.close!.ms = 100;
  const conflict = Buffer.from(await encodeEngineering(original.project,studioResources()));
  for (const inputs of [[bytes],[conflict],[bytes,conflict]]) {
    await page.reload();
    for (const [index,data] of [...inputs,saved.bytes].entries()) {
      await upload(page,data);
      await expect(page.locator('.order-row')).toHaveCount(index+1);
    }
    await expect(page.locator('.order-detail h2')).toHaveText('RESTORE-PIN');
    await click(page,'打开工程');
    await click(page,'参数矩阵');
    await field.focus();
    if (inputs.includes(conflict)) {
      await expect(button(page,'恢复参考订单值')).toBeDisabled();
      await expect(page.getByText('参考快照内容冲突')).toBeVisible();
    } else await expect(button(page,'恢复参考订单值')).toBeEnabled();
    await expect(button(page,'恢复字段依据值')).toBeEnabled();
  }
});
