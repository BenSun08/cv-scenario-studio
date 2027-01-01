import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { encodeEngineering, previewOrder, validateProject, type StudioProject } from '@cv/project';
import { sampleResources } from '../../tools/resource-catalog';
import { tenFlows, zeroDemo } from '../../tools/m6-examples';
import { button, click, label, open, readOrder, selectedId } from './m4-workbench';
import { preview, scene, verifySources } from './m5-workbench';

const bytes=async(p:StudioProject)=>Buffer.from(await encodeEngineering(p,sampleResources()));
const release=(sensor:boolean)=>sensor?'解除防夹':'关闭婴儿车模式';
const command=async(page:Page,sensor:boolean,on:boolean)=>{
  await label(page,'步骤操作').selectOption(sensor?'sensor':'switch');
  await label(page,'步骤目标').selectOption(sensor?'D2':'stroller');
  await label(page,'步骤目标状态').selectOption(on?'yes':'no');
};
async function count(page:Page,event:string,n:number,within:number) {
  await click(page,'添加预期');
  const panel=page.getByRole('region',{name:/^预期 \d+$/}).last();
  await panel.getByLabel('核对 · 事件').selectOption(event);
  await panel.getByLabel('核对 · 对象').selectOption('D2');
  await panel.getByLabel('预期次数').fill(String(n));
  await panel.getByLabel('观察时长（毫秒）').fill(String(within));
  if(event==='timer') await panel.getByLabel('核对 · 限定值').fill('5000');
}
async function add(page:Page,name:string,ms:number,sensor?:boolean,on=false,last=false) {
  await click(page,'添加步骤');
  await label(page,'步骤说明 · 中文').fill(name);
  await label(page,'自动间隔（毫秒）').fill(String(ms));
  if(sensor===undefined) {
    await label(page,'步骤目标').selectOption('out2');
    await count(page,'opened',1,1400);
  } else {
    await command(page,sensor,on);
    await count(page,'timer',last?1:0,0);
    if(last) await count(page,'closing',1,5000);
  }
  await click(page,'应用步骤');
  await expect(button(page,'应用步骤')).toHaveCount(0);
}

test('pending order input blocks both paths into a new private case until the author resolves it',async({page})=>{
  await open(page,await bytes(zeroDemo()));
  const note=page.getByRole('textbox',{name:'工程备注',exact:true});
  await note.fill('Still deciding');
  await click(page,'独立验证');
  const create=button(page,'新建独立用例');
  const branch=page.getByTestId('branch-row').first().getByRole('button',{name:'新建用例'});
  await expect(page.getByText('请先应用或清除其他页面的输入。')).toBeVisible();
  await expect(create).toBeDisabled();
  await expect(branch).toBeDisabled();
  await click(page,'订单与初态');
  await expect(note).toHaveValue('Still deciding');
  await click(page,'恢复原文');
  await click(page,'独立验证');
  await expect(create).toBeEnabled();
  await expect(branch).toBeEnabled();
  await branch.click();
  await expect(button(page,'建立用例')).toBeEnabled();
  await click(page,'取消');
  await expect(page.getByTestId('branch-row').filter({hasText:'缺少用例'})).toHaveCount(2);
});

test('TEST-016 fills both release orders from a zero-flow order entirely through Studio',async({page},info)=>{
  test.setTimeout(120000);
  const p=zeroDemo();
  const archive=await bytes(p);
  await writeFile(info.outputPath('missing.cvproj'),archive);
  await open(page,archive);
  await click(page,'独立验证');
  const summary=page.getByTestId('validation-summary');
  const branches=page.getByTestId('branch-row');
  await expect(summary).toContainText('演示流程 · 不适用');
  await expect(branches.filter({hasText:'缺少用例'})).toHaveCount(2);
  const first=branches.filter({hasText:'先解除防夹'});
  await first.getByRole('button',{name:'定位规则'}).click();
  await expect(button(page,'车门控制')).toHaveAttribute('aria-pressed','true');
  expect(await selectedId(page)).toBe('D2');
  await click(page,'独立验证');
  await first.getByRole('button',{name:'新建用例'}).click();
  await label(page,'用例名称 · 中文').fill('先解除防夹');
  await label(page,'用例名称 · 英文').fill('Clear the obstruction first');
  await label(page,'流程初态 · 乘客自助开门使能').check();
  await click(page,'建立用例');
  await add(page,'从车外打开 2 号门',0);
  await add(page,'开启婴儿车模式',1600,false,true);
  await add(page,'触发防夹',100,true,true);
  await add(page,release(true),500,true);
  await add(page,release(false),500,false,false,true);
  await click(page,'验证此用例');
  const details=page.getByTestId('run-details');
  await expect(details.locator('[data-status=pass]')).toBeVisible();
  await expect(page.getByTestId('branch-evidence')).toContainText('2700 ms');
  await expect(summary).toContainText('关键规则缺证');
  const one=await readOrder(page);
  expect(one.project.verification.records).toHaveLength(1);
  await writeFile(info.outputPath('one.cvproj'),one.bytes);
  await open(page,one.bytes);
  await click(page,'独立验证');
  await expect(first).toContainText('通过');
  await first.getByRole('button',{name:'查看用例 1'}).click();
  await click(page,'复制用例');
  await click(page,'用例设置');
  await label(page,'目标分支').selectOption({label:'2 号门 · 先解除婴儿车模式，后解除防夹'});
  await label(page,'用例名称 · 中文').fill('先关闭婴儿车模式');
  await label(page,'用例名称 · 英文').fill('Turn off stroller mode first');
  await click(page,'应用用例');
  await click(page,'验证此用例');
  await expect(details).toContainText('未命中目标');
  await expect(summary).toContainText('关键规则缺证');
  await writeFile(info.outputPath('missed.cvproj'),(await readOrder(page)).bytes);
  for(const i of [4,5]) {
    await click(page,'编辑步骤 '+i);
    await label(page,'步骤说明 · 中文').fill(release(i===5));
    await command(page,i===5,false);
    await click(page,'应用步骤');
  }
  await expect(details).toContainText('已过期');
  await click(page,'全部批验');
  await expect(summary).toContainText('关键规则已覆盖');
  const complete=await readOrder(page);
  expect((await validateProject(complete.project)).covered).toBe(true);
  expect(previewOrder(complete.project)).toEqual(previewOrder(p));
  await writeFile(info.outputPath('complete.cvproj'),complete.bytes);
  await open(page,complete.bytes);
  await click(page,'独立验证');
  await expect(summary).toContainText('关键规则已覆盖');
  await expect(branches.filter({hasText:'通过'})).toHaveCount(2);
  await page.screenshot({path:info.outputPath('both.png')});
  await first.getByRole('button',{name:'查看用例 1'}).click();
  await click(page,'编辑步骤 4');
  await label(page,'预期次数').fill('1');
  await click(page,'应用步骤');
  await expect(details).toContainText('已过期');
  await expect(summary).toContainText('关键规则缺证');
  const stale=await readOrder(page);
  expect(previewOrder(stale.project)).toEqual(previewOrder(p));
  await writeFile(info.outputPath('expired.cvproj'),stale.bytes);
  await click(page,'验证此用例');
  await expect(details).toContainText('有差异');
  await click(page,'定位步骤 4');
  await expect(page.getByTestId('step-row').nth(3)).toHaveAttribute('aria-current','step');
  page.once('dialog',d=>d.accept());
  await click(page,'删除用例');
  await expect(page.getByTestId('validation-row')).toHaveCount(1);
  await open(page,complete.bytes);
  const guest=await preview(page);
  await scene(page,'S01');
  await expect(guest.locator('.passenger-key').first()).toBeVisible();
  await expect(guest.getByText('先解除防夹')).toHaveCount(0);

  // Reopen the fully proven project, without the private expectation edit.
  await open(page,complete.bytes);
  await click(page,'参数矩阵');
  await label(page,'2 号门车外延时（秒）').fill('4');
  await click(page,'核对修改');
  await click(page,'确认套用');
  await verifySources(page);
  await click(page,'独立验证');
  await expect(branches.filter({hasText:'已过期'})).toHaveCount(2);
  const altered=await readOrder(page);
  expect(altered.project.verification).toEqual(complete.project.verification);
  expect((await validateProject(altered.project)).cases.map(c=>c.status)).toEqual(['stale','stale']);
  await writeFile(info.outputPath('policy-changed.cvproj'),altered.bytes);
});

test('ten-flow batch shows differences, unreachable steps and repair links without copying checks from demos',async({page},info)=>{
  test.setTimeout(90000);
  const p=tenFlows();
  await open(page,await bytes(p));
  await click(page,'独立验证');
  const summary=page.getByTestId('validation-summary');
  const rows=page.getByTestId('validation-row');
  await expect(rows).toHaveCount(10);
  await expect(rows.filter({hasText:'未验证'})).toHaveCount(10);
  // The delivery exercise keeps one whole flow unrun. A separate copy
  // then attempts all ten and preserves steps beyond each timed-out wait.
  for(const i of [0,1,2,3,4,6,7,8,9]) {
    await rows.nth(i).click();
    await click(page,'验证此流程');
    await expect(rows.nth(i)).not.toContainText('未验证');
  }
  await expect(rows.filter({hasText:'通过'})).toHaveCount(6);
  await expect(rows.filter({hasText:'有差异'})).toHaveCount(2);
  await expect(rows.filter({hasText:'等待超时'})).toHaveCount(1);
  await expect(rows.nth(5)).toContainText('未验证');
  const partial=await readOrder(page);
  expect(partial.project.verification.records).toHaveLength(9);
  await writeFile(info.outputPath('ten-unrun.cvproj'),partial.bytes);
  await click(page,'全部批验');
  await expect(summary).toContainText('差异 4 步 · 超时未执行 2 步 · 未覆盖 2 步 · 未测或过期 0 条');
  await expect(rows.filter({hasText:'通过'})).toHaveCount(6);
  await page.getByText('本地复现摘要').click();
  const notes=await label(page,'复现摘要').inputValue();
  for(const f of p.scenarios.flows) expect(notes).not.toContain(f.id);
  expect(JSON.parse(notes).flows[2].steps.map((r:{result:string})=>r.result)).toEqual(['timeout','uncovered']);
  await page.getByText('本地复现摘要').click();
  await rows.nth(2).click();
  await expect(page.getByTestId('result-step').first()).toContainText('8000 ms 超时，操作未执行');
  await expect(page.getByTestId('result-step').last()).toContainText('本步未覆盖');
  await rows.nth(1).click();
  await expect(page.locator('[data-result=difference]')).toHaveCount(2);
  await page.mouse.move(1,1);
  await page.locator('.validation').first().screenshot({path:info.outputPath('batch.png')});
  const run=await readOrder(page);
  await writeFile(info.outputPath('ten.cvproj'),run.bytes);
  await click(page,'文案 1');
  await expect(page.getByRole('textbox',{name:'中文文案'})).toHaveValue('按下 2 号门外侧按钮');
  await page.keyboard.press('Escape');
  await click(page,'定位步骤 1');
  await expect(page.getByTestId('step-row').first()).toHaveAttribute('aria-current','step');
  await click(page,'编辑步骤 1');
  await label(page,'预期次数').fill('1');
  await click(page,'应用步骤');
  await click(page,'独立验证');
  await expect(rows.filter({hasText:'已过期'})).toHaveCount(1);
  await click(page,'验证此流程');
  await expect(page.locator('[data-result=difference]')).toHaveCount(1);
  await page.getByTestId('result-step').first().getByRole('button',{name:/设备 ·/}).click();
  expect(await selectedId(page)).toBe('out2');
  await expect(button(page,'设备与场景')).toHaveAttribute('aria-pressed','true');
  await click(page,'独立验证');
  await click(page,'新建独立用例');
  await label(page,'引用已有操作').selectOption('batch-1');
  await click(page,'建立用例');
  const copied=await readOrder(page);
  const seq=copied.project.verification.cases[0]!.sequence;
  expect(seq.steps.map(s=>s.checks)).toEqual([[],[]]);
  expect(seq.steps.map(s=>s.command)).toEqual(p.scenarios.flows[0]!.steps.map(s=>s.command));
  expect(copied.project.scenarios.flows).toHaveLength(10);
});
