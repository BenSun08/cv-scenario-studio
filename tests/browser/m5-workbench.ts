import { expect, type Page } from '@playwright/test';
import { click, label } from './m4-workbench';

export const player = (page:Page) => page.frameLocator('iframe[title="正式播放器试演"]');
export async function verifySources(page:Page) {
  await click(page,'来源核实');
  await click(page,'批量核实');
  await label(page,'核实依据').fill('合成订单 · 独立验收表');
  await click(page,'确认所选');
}
export async function preview(page:Page) {
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await expect(page.getByTestId('trial-state')).toHaveText('试演中',{timeout:12000});
  return player(page);
}
export async function scene(page:Page,id:string,press=true) {
  const guest = player(page);
  const tab = guest.locator('[data-scene="'+id+'"]');
  await tab.evaluate(el=>el.scrollIntoView({block:'center'}));
  await tab.click();
  await expect(tab).toHaveAttribute('aria-pressed','true');
  if (!press) return;
  const key = guest.locator('.passenger-key').first();
  await key.evaluate(el=>el.scrollIntoView({block:'center'}));
  await key.click();
}
