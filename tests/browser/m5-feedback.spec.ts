import { expect, test } from '@playwright/test';
import { button, click, create, device, label, open, readOrder } from './m4-workbench';
import { preview, scene, verifySources } from './m5-workbench';

test('FP01 edits an ordinary request, restores one lamp, validates residual duration and plays the saved order',async({page})=>{
  await create(page,'单节两门');
  await click(page,'请求与反馈');
  await click(page,'编辑反馈');
  await click(page,'套用普通下车');
  await label(page,'重复按键').selectOption('retime');
  await label(page,'清除时点').selectOption('opened');
  await label(page,'开始关门时').selectOption('next-opening');
  await label(page,'清除门 · 1 号门').uncheck();
  await click(page,'灯光与背光');
  for (const name of ['下车提示','司机 STOP']) {
    await expect(label(page,name+' · 继续剩余时间')).toBeDisabled();
    await label(page,name+' · 定时').check();
    await label(page,name+' · 毫秒').fill('3000');
  }
  await label(page,'下车提示 · 允许重计').uncheck();
  await label(page,'司机 STOP · 继续剩余时间').check();
  await click(page,'恢复司机 STOP默认');
  await expect(label(page,'司机 STOP · 定时')).not.toBeChecked();
  await expect(label(page,'下车提示 · 毫秒')).toHaveValue('3000');
  await label(page,'司机 STOP · 定时').check();
  await click(page,'声音与开门');
  await label(page,'鸣响次数').fill('2');
  await label(page,'重叠处理').selectOption('queue');
  await click(page,'核对反馈');
  await expect(page.getByRole('dialog')).toContainText('仅重新计时');
  await click(page,'确认变更');
  await verifySources(page);
  const {bytes,project} = await readOrder(page);
  expect(project.rules.groups[0]).toMatchObject({at:'opened',clear:['D2'],onClosing:'next-opening',
    repeat:{retime:true,ring:false},lights:[{channel:'bell',ms:3000,retime:false},{channel:'driver',ms:3000,retime:true}],
    sound:{count:2,overlap:'queue'}});
  await open(page,bytes);
  const guest = await preview(page);
  await scene(page,'S01');
  await expect(guest.locator('.driver-lamp')).toHaveAttribute('data-lit','true');
  await expect(page.getByTestId('current-demands')).toContainText('灯光剩余');
  await expect(guest.locator('.driver-lamp')).toHaveAttribute('data-lit','false',{timeout:8000});
  await expect(page.getByTestId('current-demands')).toContainText('当前无生效来源');
});

test('D3 locates S05/S13, edits their two outputs and verifies the same wiring in P2 and in the player',async({page})=>{
  await create(page);
  await click(page,'试演与反查');
  await label(page,'反馈设备').selectOption('chair');
  const paths = page.getByTestId('configured-paths');
  await expect(paths).toContainText('S05、S13');
  await click(page,'配置请求 上车辅助请求');
  await click(page,'编辑反馈');
  await click(page,'灯光与背光');
  await label(page,'轮椅 · 定时').check();
  await label(page,'轮椅 · 毫秒').fill('12000');
  await label(page,'婴儿车 · 定时').check();
  await label(page,'婴儿车 · 毫秒').fill('15000');
  await click(page,'核对反馈');
  await click(page,'确认变更');
  await verifySources(page);
  await click(page,'设备与场景');
  await device(page,'combo').click();
  await click(page,'按钮属性');
  await click(page,'请求与背光');
  await expect(page.getByRole('dialog')).toContainText('轮椅 12000 ms');
  await expect(page.getByRole('dialog')).toContainText('婴儿车 15000 ms');
  await click(page,'配置所属请求');
  await click(page,'反查轮椅');
  await expect(label(page,'反馈设备')).toHaveValue('chair');
  await click(page,'开始试演');
  await expect(page.getByTestId('trial-state')).toHaveText('试演中',{timeout:12000});
  const guest = page.frameLocator('iframe');
  await guest.getByRole('button',{name:'上车请求',exact:true}).click();
  await scene(page,'S05');
  const rows = page.getByTestId('current-demands');
  await expect(rows).toContainText('灯光剩余');
  const first = await rows.locator('strong').innerText();
  await label(page,'反馈设备').selectOption('pram-light');
  await expect(paths).toContainText('15000 ms');
  await scene(page,'S13',false);
  await expect(rows.locator('strong')).toHaveText(first);
  await expect(guest.locator('.passenger-key').first()).toHaveAttribute('data-id','combo');
  await guest.getByRole('button',{name:'操作与响应',exact:true}).click();
  await expect(guest.locator('[data-event=pressed]')).toHaveCount(1);
});

test('TEST-002 shared STOP remains lit when the first of two owners withdraws and clears only at the last owner',async({page})=>{
  await create(page);
  const guest = await preview(page);
  const rows = page.getByTestId('current-demands');
  await scene(page,'S01'); await scene(page,'S02');
  await expect(rows.locator('article')).toHaveCount(2);
  const ordinary = rows.getByRole('article',{name:'普通下车请求 · #1',exact:true});
  await expect(ordinary).toBeVisible();
  await expect(ordinary.locator('strong')).toHaveText('普通下车请求 · #1');
  await guest.locator('.gate-area[data-id="D1"]').click();
  await expect(ordinary).toHaveCount(0);
  await expect(rows.locator('article')).toHaveCount(1);
  await expect(rows).toContainText('轮椅下车请求');
  await expect(guest.locator('.driver-lamp')).toHaveAttribute('data-lit','true');
  await guest.locator('.gate-area[data-id="D2"]').click();
  await expect(rows.locator('article')).toHaveCount(0);
  await expect(guest.locator('.driver-lamp')).toHaveAttribute('data-lit','false');
});

test('a new request can be configured with an installed door and buzzer, canceled and undone as single edits',async({page})=>{
  await create(page);
  await click(page,'请求与反馈');
  await click(page,'新建请求组');
  await label(page,'请求中文名').fill('换乘提示');
  await label(page,'请求英文名').fill('Transfer request');
  await click(page,'添加请求');
  await click(page,'编辑反馈');
  await click(page,'声音与开门');
  await label(page,'启用蜂鸣').check();
  await label(page,'持续到清除').check();
  await label(page,'开门动作').selectOption('D1');
  await label(page,'请求许可 · 乘客自助开门使能').selectOption('on');
  await click(page,'核对反馈');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('变更影响');
  await click(page,'取消');
  await expect(label(page,'启用蜂鸣')).toBeChecked();
  await click(page,'核对反馈');
  await click(page,'确认变更');
  expect((await readOrder(page)).project.rules.groups.at(-1)).toMatchObject({operate:{door:'D1',source:'inside'},
    sound:{count:'continuous'},requires:[{id:'enable',on:true}]});
  await click(page,'撤销');
  expect((await readOrder(page)).project.rules.groups.at(-1)).toMatchObject({operate:null,sound:null});
  await click(page,'撤销');
  await expect(button(page,'选择请求 换乘提示')).toHaveCount(0);
});

test('FP01 preserves unsaved permission, lamp links and door action across a preset and cancel-back review',async({page})=>{
  await create(page);
  await click(page,'请求与反馈');
  await click(page,'编辑反馈');
  await click(page,'声音与开门');
  await label(page,'请求许可 · 乘客自助开门使能').selectOption('on');
  await label(page,'开门动作').selectOption('D2');
  await label(page,'开门来源').selectOption('outside');
  await click(page,'灯光与背光');
  await page.getByText(/联动背光 · .* 个/).click();
  await label(page,'轮椅下车请求').check();
  await label(page,'启用司机 STOP').uncheck();
  await click(page,'重复与清除');
  await click(page,'套用普通下车');
  await click(page,'声音与开门');
  await expect(label(page,'开门动作')).toHaveValue('D2');
  await expect(label(page,'开门来源')).toHaveValue('outside');
  await expect(label(page,'请求许可 · 乘客自助开门使能')).toHaveValue('on');
  await click(page,'核对反馈');
  await click(page,'取消');
  await click(page,'灯光与背光');
  await expect(label(page,'启用司机 STOP')).toBeChecked();
  await page.getByText(/联动背光 · .* 个/).click();
  await expect(label(page,'轮椅下车请求')).toBeChecked();
  await click(page,'核对反馈');
  await click(page,'确认变更');
  const {project}=await readOrder(page);
  expect(project.rules.groups[0]).toMatchObject({requires:[{id:'enable',on:true}],linked:['access'],
    operate:{door:'D2',source:'outside'},lights:[{channel:'bell'},{channel:'driver'}]});
});
