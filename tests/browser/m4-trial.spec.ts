import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { assembleCustomer, createOrder, encodeEngineering, previewOrder, referenceOrder } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { makeSample } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';
import { button, click, create, label, open, readOrder, device, selectedId } from './m4-workbench';

const player = (page: Page) => page.frameLocator('iframe[title="正式播放器试演"]');
const waitForTrial = (page: Page) => expect(page.getByTestId('trial-state')).toHaveText('试演中', { timeout: 8500 });
const monitor = (page: Page) => page.getByTestId('current-demands');

async function pressScene(page: Page, id: string) {
  const guest = player(page);
  const scene = guest.locator('[data-scene="' + id + '"]');
  // The player scrolls inside the scrollable editor at laptop widths.
  // Bring each real control into view before dispatching a pointer action.
  await scene.evaluate(el=>el.scrollIntoView({block:'center'}));
  await scene.click();
  await expect(scene).toHaveAttribute('aria-pressed','true');
  const key = guest.locator('.passenger-key').first();
  await key.evaluate(el=>el.scrollIntoView({block:'center'}));
  await key.click();
}

test('M4 trial uses the exact player, manual hardware and initial settings. Runtime never edits the draft or the reopened order', async ({page}) => {
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{ if (/^https?:/i.test(r.url())) errors.push(r.url()); });
  await create(page);
  await click(page,'设备与场景');
  await click(page,'添加设备');
  await label(page,'设备功能').selectOption('hold');
  await label(page,'设备中文名').fill('后门试验保持');
  await label(page,'设备英文名').fill('Sample rear hold');
  await label(page,'控制 3 号门').check();
  await click(page,'核对新增');
  await click(page,'确认变更');
  const id = await selectedId(page);
  await click(page,'外观与工程属性');
  await label(page,'设备型号').fill('TEST-T1-PRIVATE');
  await label(page,'物料号').fill('CV-INTERNAL-CODE');
  await label(page,'设备工程备注').fill('LAB-PRIVATE-DATA');
  await click(page,'核对属性');
  await click(page,'确认变更');
  await click(page,'订单与初态');
  await label(page,'初态 · 后门试验保持').check();
  await label(page,'初态 · 乘客自助开门使能').check();
  await label(page,'初态 · 2 号门防夹').check();
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await expect(page.getByRole('alert')).toContainText('待核实');
  await expect(page.locator('iframe')).toHaveCount(0);
  await click(page,'来源核实');
  await click(page,'批量核实');
  await label(page,'核实依据').fill('DEMO-ARCH-001 · 独立初态');
  await click(page,'确认所选');
  const {project,bytes} = await readOrder(page);
  expect(project.order.initial).toEqual({ power:true,on:[id,'enable'],open:[],obstructed:['D2'] });
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await waitForTrial(page);
  const frame = page.locator('iframe');
  const html = await frame.getAttribute('srcdoc');
  const template = await readFile('apps/player/dist/customer/template.html','utf8');
  expect(html === assembleCustomer(template,previewOrder(project))).toBe(true);
  await expect(frame).toHaveAttribute('sandbox','allow-scripts');
  for(const s of ['TEST-T1-PRIVATE','CV-INTERNAL-CODE','LAB-PRIVATE-DATA','studio.json#','__CV_EDITOR_KEY__'])
    expect(html!.includes(s)).toBe(false);
  const toggle = player(page).getByRole('switch',{ name:'后门试验保持',exact:true });
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked','false');
  await click(page,'重新试演');
  await waitForTrial(page);
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await click(page,'订单与初态');
  await expect(frame).toHaveCount(0);
  await expect(label(page,'初态 · 后门试验保持')).toBeChecked();
  await label(page,'初态 · 乘客自助开门使能').uncheck();
  await click(page,'试演与反查');
  await expect(page.getByTestId('trial-state')).toHaveText('试演已过期');
  await expect(frame).toHaveCount(0);
  await open(page,bytes);
  await expect(label(page,'初态 · 后门试验保持')).toBeChecked();
  await expect(label(page,'初态 · 乘客自助开门使能')).toBeChecked();
  await expect(label(page,'初态 · 2 号门防夹')).toBeChecked();
  expect(errors).toEqual([]);
});

test('D3 exposes the entire feedback identity and returns to the same installed device on a reference order', async ({ page }) => {
  const resources = studioResources();
  const original = createOrder({ number:'BASE-A', language:'zh', layout:'artic-4' },resources);
  const p = referenceOrder(original,'REF-A');
  await open(page,Buffer.from(await encodeEngineering(p,resources)));
  await page.setViewportSize({width:1024,height:768});
  for (const id of [p.devices.channels.find(c=>c.icon==='driver')!.id, p.devices.buzzer.id]) {
    await click(page,'试演与反查');
    await label(page,'反馈设备').selectOption(id);
    const target = button(page,'查看设备 · ' + (id === p.devices.buzzer.id ? '蜂鸣器' : '司机 STOP'));
    await expect(target).toHaveAttribute('data-device-id',id);
    const identity = page.locator('.trial-watch code');
    await expect(identity).toBeHidden();
    await page.getByText('查看工程标识',{exact:true}).click();
    await expect(identity).toBeVisible();
    await expect(identity).toHaveText(id);
    expect(await identity.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await target.click();
    await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id',id);
    await expect(device(page,id)).toHaveAttribute('aria-pressed','true');
  }
});

test('D3 follows the driver indicator from hardware. Only a real demand has an effective source', async ({page}) => {
  await create(page);
  await click(page,'设备与场景');
  await device(page,'driver').click();
  await click(page,'反查反馈');
  await expect(label(page,'反馈设备')).toHaveValue('driver');
  const paths = page.getByTestId('configured-paths');
  await expect(paths).toContainText('普通下车请求');
  await expect(paths).toContainText('轮椅下车请求');
  await click(page,'开始试演');
  await waitForTrial(page);
  await expect(monitor(page)).toContainText('当前无生效来源');
  const guest = player(page);
  for (const id of ['S01','S02']) await pressScene(page,id);
  await expect(monitor(page)).toContainText('普通下车请求');
  await expect(monitor(page)).toContainText('轮椅下车请求');
  await expect(monitor(page)).toContainText('开始开门清除');
  await guest.locator('.gate-area[data-id="D1"]').click();
  await expect(monitor(page)).not.toContainText('普通下车请求');
  await expect(monitor(page)).toContainText('轮椅下车请求');
  await expect(page.getByTestId('last-end')).toContainText('开始开门');
  await label(page,'反馈设备').selectOption('cab-buzzer');
  await expect(paths).toContainText('300 ms');
  await expect(monitor(page)).toContainText('当前无生效来源');
  await label(page,'反馈设备').selectOption('chair');
  await expect(monitor(page)).toContainText('轮椅下车请求');
  await paths.locator('button[data-device-id="access"]').click();
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id','access');
  await expect(device(page,'access')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('D3 keeps the same live request when enlarged controls hide the vehicle', async ({page}) => {
  await create(page);
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await waitForTrial(page);
  const guest = player(page);
  await pressScene(page,'S02');
  const source = monitor(page).locator('article strong').first();
  await expect(source).toHaveText(/轮椅下车请求 · #\d+/);
  const request = await source.innerText();
  const select = label(page,'反馈设备');
  await expect(select).toHaveValue('driver');
  for (const [panel,output] of [['乘客按钮','chair'],['仪表','driver'],['操作与响应','chair']] as const) {
    await guest.getByRole('button',{ name:'放大' + panel, exact:true }).click();
    await expect(guest.locator('.fleet')).toBeHidden();
    // Changing output requires a new reply. A cached reading must not pass.
    await select.selectOption(output);
    await waitForTrial(page);
    await expect(source).toHaveText(request);
    await guest.getByRole('button',{ name:'还原布局' }).click();
    await expect(guest.locator('.fleet')).toBeVisible();
  }
  await click(page,'关闭试演');
  await expect(page.getByTestId('trial-state')).toHaveText('试演已关闭');
});

test('D3 explains why the door-open request can end before the lamp timer', async ({ page }) => {
  const resources = studioResources();
  const p = createOrder({ number:'TIMERS-19', language:'zh', layout:'solo-3' }, resources);
  p.order.initial.open = ['D1'];
  const g = p.rules.groups.find(g => g.id === 'ordinary')!;
  g.whenOpenMs = 18000;
  g.onClosing = 'release';
  Object.assign(g.lights.find(l => l.channel === 'driver')!, { ms:45000, residual:false });
  await open(page, Buffer.from(await encodeEngineering(p,resources)));
  await click(page,'试演与反查');
  await label(page,'反馈设备').selectOption('driver');
  await click(page,'开始试演');
  await waitForTrial(page);
  const guest = player(page);
  await pressScene(page,'S01');
  await expect(monitor(page)).toContainText('普通下车请求');
  await expect(monitor(page)).toContainText('请求剩余');
  await expect(monitor(page)).toContainText('灯光剩余');
  await expect(monitor(page)).toContainText('开始关门时清除');
  await guest.locator('.gate-area[data-id="D1"]').click();
  await expect(monitor(page)).toContainText('当前无生效来源');
  await expect(page.getByTestId('last-end')).toContainText('开始关门');
});

test('D3 reports independent light expiry after the original request has cleared', async ({ page }) => {
  const resources = studioResources();
  const p = createOrder({ number: 'LAMP-18', language: 'zh', layout: 'solo-3' }, resources);
  const ordinary = p.rules.groups.find(g => g.id === 'ordinary')!;
  Object.assign(ordinary.lights.find(l => l.channel === 'driver')!, { ms: 45000, residual: true });
  await open(page, Buffer.from(await encodeEngineering(p, resources)));
  await click(page, '试演与反查');
  await label(page, '反馈设备').selectOption('driver');
  await click(page, '开始试演');
  await waitForTrial(page);
  const guest = player(page);
  await pressScene(page,'S01');
  await expect(monitor(page)).toContainText('普通下车请求');
  await guest.locator('.gate-area[data-id="D1"]').click();
  await expect(monitor(page)).toContainText('请求已结束 · 开始开门');
  await expect(monitor(page)).toContainText('灯光独立延续');
  await expect(monitor(page)).toContainText('剩余');
  await expect(monitor(page)).not.toContainText('开始开门清除');
});

test('unresolved inputs cannot start an iframe, and an isolated guest cannot survive a navigation', async ({ page }) => {
  await open(page,await packageSample(makeSample('pending')));
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await expect(page.getByRole('alert')).toContainText('1 项未决引用');
  await expect(page.getByRole('alert')).not.toContainText('former-enable');
  await expect(page.locator('iframe')).toHaveCount(0);
  await click(page,'处理未决引用');
  await label(page,'显示工程标识与路径').check();
  await expect(page.locator('.issue-list')).toContainText('former-enable');
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.goto('about:blank');
  await create(page);
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await waitForTrial(page);
  const guest = await page.locator('iframe[title="正式播放器试演"]').elementHandle().then(h=>h!.contentFrame());
  if (!guest) throw Error('Missing formal preview');
  expect(await guest.evaluate(()=>document.URL)).toBe('about:srcdoc');
  expect(await guest.evaluate(() => {
    let parentRead = false;
    try { void parent.document; parentRead = true; } catch { /* opaque origin */ }
    return [parentRead, '__CV_EDITOR_KEY__' in window || '__TAURI_INTERNALS__' in window];
  })).toEqual([false,false]);
  await guest.evaluate(()=>location.replace('about:blank'));
  await expect(page.getByRole('alert')).toContainText('页面已变更');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('D3 waits for the current player even after retrying the same bytes in the same window', async ({page}) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const receipts:MessageEvent[] = [];
    window.addEventListener('message', e => {
      if (!e.isTrusted || e.data?.type !== 'cv-observation-v1') return;
      e.stopImmediatePropagation();
      if (!receipts.some(p=>p.data.session === e.data.session)) receipts.push(e);
    },true);
    Object.assign(window,{
      count:()=>receipts.length,
      replay:(kind:string) => {
        const real = receipts.at(-1)!;
        const data = kind === 'session' ? receipts[0]!.data : real.data;
        const source = kind === 'window' ? receipts[0]!.source : real.source;
        window.dispatchEvent(new MessageEvent('message',{
          data:kind === 'content' ? { ...data, fingerprint:'0'.repeat(64) } : data,source,origin:real.origin,
        }));
      },
    });
  });
  const count = () => page.evaluate(() => (window as typeof window & { count:()=>number }).count());
  const replay = (kind:string) => page.evaluate(k=>(window as typeof window & { replay:(s:string)=>void }).replay(k),kind);
  await create(page);
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await expect.poll(count).toBe(1);
  await replay('current');
  await waitForTrial(page);
  await click(page,'重新试演');
  await expect.poll(count).toBe(2);
  for (const kind of ['window','session','content']) {
    await replay(kind);
    await expect(page.getByTestId('trial-state')).toHaveText('正在连接');
    await expect(page.locator('iframe')).toHaveAttribute('inert','');
  }
  await replay('current');
  await waitForTrial(page);
  await expect(page.locator('iframe')).not.toHaveAttribute('inert','');
  await click(page,'关闭试演');
  await expect(page.getByTestId('trial-state')).toHaveText('试演已关闭');
});
