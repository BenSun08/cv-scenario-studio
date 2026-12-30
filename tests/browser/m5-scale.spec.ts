import { expect, test } from '@playwright/test';
import { encodeEngineering } from '@cv/project';
import { orderLoad } from '../../tools/order-load';
import { profiles } from '../../tools/scale';
import { studioResources } from '../../tools/resource-catalog';
import { button, click, label, open } from './m4-workbench';

test('a broad rule change keeps every affected step searchable without mounting the whole list',async({page})=>{
  const project=await orderLoad(profiles[0]!);
  await open(page,Buffer.from(await encodeEngineering(project,studioResources())));
  await click(page,'业务规则');
  await page.locator('[data-rule-id=rule-0]').click();
  await click(page,'编辑规则');
  await label(page,'互斥优先级').fill('901');
  await click(page,'展开判定表');
  await click(page,'核对规则');
  const dialog=page.getByRole('dialog',{name:'变更影响'});
  const list=dialog.locator('.impact-list');
  const total=Number((await dialog.innerText()).match(/涉及 (\d+) 项关联对象/)![1]);
  expect(total).toBeGreaterThan(100);
  await expect(list.locator(':scope > div')).toHaveCount(100);
  await expect(button(page,'上一页影响')).toBeDisabled();
  await click(page,'下一页影响');
  await expect(dialog).toContainText('101–');
  await label(page,'筛选影响清单').fill('goal-step-9-9');
  await expect(list).toContainText('流程 10 · 测试线路 9 · 步骤 10 · 预期 1');
  await label(page,'筛选影响清单').clear();
  await expect(button(page,'上一页影响')).toBeDisabled();
  let shown=0;
  for (let start=0; start<total; start+=100) {
    if (start) await click(page,'下一页影响');
    shown+=await list.locator(':scope > div').count();
  }
  expect(shown).toBe(total);
  await expect(button(page,'下一页影响')).toBeDisabled();
  await click(page,'确认变更');
  await expect(page.getByTestId('rule-summary')).toContainText('优先级 901');
  await click(page,'差异');
  await page.getByText(/^待复验 · 相关流程/).click();
  const pending=page.getByTestId('recheck-list');
  await expect(pending.locator('li')).toHaveCount(100,{timeout:3000});
  await click(page,'下一页待复验');
  await expect(pending).toContainText('101–');
  await label(page,'筛选待复验项').fill('goal-step-9-9');
  await expect(pending).toContainText('流程 10 · 测试线路 9 · 步骤 10 · 预期 1');
  await label(page,'筛选待复验项').fill('missing-target');
  await expect(pending).toContainText('没有匹配项');
  await label(page,'筛选待复验项').clear();
  await expect(button(page,'上一页待复验')).toBeDisabled();
});

test('the measured key must belong to the trial that passed the preview checks',async({page})=>{
  const {ruleCycle}=await import('../../tools/rule-performance');
  const project=await orderLoad(profiles[0]!);
  await open(page,Buffer.from(await encodeEngineering(project,studioResources())));
  const iframe=page.locator('iframe[title="正式播放器试演"]');
  const scene=page.frameLocator('iframe[title="正式播放器试演"]').locator('[data-scene="S01"]');
  let failed='';
  const cycle=ruleCycle(page,async(phase,action)=>{
    try { await action(); } catch (error) { failed=phase; throw error; }
    if (phase==='preview') {
      // Replace a ready trial with a new one that has the exact same controls.
      await click(page,'关闭试演');
      await expect(iframe).toHaveCount(0);
      await click(page,'开始试演');
      await expect(page.getByTestId('trial-state')).toHaveText('试演中');
      await scene.scrollIntoViewIfNeeded();
    }
  });
  await expect(cycle).rejects.toThrow();
  expect(failed).toBe('response');
  await expect(scene).toHaveAttribute('aria-pressed','false');
  await expect(page.getByTestId('current-demands')).toContainText('当前无生效来源');
});

test('the preview timer includes bringing S01 into view and the response ends with the driver lamp on screen',async({page})=>{
  const {ruleCycle}=await import('../../tools/rule-performance');
  const project=await orderLoad(profiles[0]!);
  await open(page,Buffer.from(await encodeEngineering(project,studioResources())));
  const player=page.frameLocator('iframe[title="正式播放器试演"]');
  const phases:string[]=[];
  await ruleCycle(page,async(phase,action)=>{
    await action();
    phases.push(phase);
    if (phase==='preview') await expect(player.locator('[data-scene="S01"]')).toBeInViewport({ratio:.95,timeout:1500});
    if (phase==='response') await expect(player.locator('.driver-lamp[data-lit="true"]')).toBeInViewport({ratio:.95});
  });
  expect(phases).toEqual(['edit','decision','impact','confirm','matrix','preview','response']);
});

test('vehicle conversion shows every impact category before paging, including the cases on later pages',async({page})=>{
  const {makeSample}=await import('../../tools/m3-sample');
  const {packageSample}=await import('../../tools/m3-sample-archive');
  const original=makeSample();
  await open(page,await packageSample(original));
  await click(page,'车辆与门');
  await click(page,'更换车型');
  await label(page,'目标车型').selectOption('solo-2');
  await click(page,'采用建议');
  await click(page,'核对换型影响');
  const dialog=page.getByRole('dialog',{name:'变更影响'});
  const counts=dialog.getByRole('group',{name:'按类别筛选影响'});
  const cases=counts.getByRole('button',{name:'验证用例 '+original.verification.cases.length,exact:true});
  await expect(cases).toBeVisible();
  const firstRowVisible=()=>dialog.locator('.impact-list > div').first().evaluate(el=>{
    const r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  expect(await firstRowVisible()).toBe(true);
  const total=Number((await dialog.innerText()).match(/涉及 (\d+) 项关联对象/)![1]);
  const buttons=await counts.getByRole('button').allInnerTexts();
  expect(buttons.slice(1).reduce((n,label)=>n+Number(label.split(' ').at(-1)),0)).toBe(total);
  await click(page,'下一页影响');
  await cases.click();
  const items=dialog.locator('.impact-list > div');
  await expect(items).toHaveCount(original.verification.cases.length);
  expect(await firstRowVisible()).toBe(true);
  for (const text of await items.allInnerTexts()) expect(text).toContain('验证用例');
  await label(page,'筛选影响清单').fill('case-tail-hit');
  await expect(items).toHaveCount(1);
  await label(page,'筛选影响清单').clear();
  await counts.getByRole('button',{name:'全部 '+total,exact:true}).click();
  await expect(button(page,'上一页影响')).toBeDisabled();
  await expect(items).toHaveCount(100);
});
