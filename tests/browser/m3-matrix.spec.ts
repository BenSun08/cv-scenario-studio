import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCustomerPayload, Simulation } from '@cv/core';
import { DemoRun } from '@cv/scenario';

// Authored acceptance table. Do not ask the simulator which hardware
// should be present, which outputs to expect or when a route should finish.
type Profile = { order: string; file: string; scenarios: string; flows: Record<string, [number, number]> };
const standard: Profile['flows'] = { shared: [4, 7600], permission: [4, 12900], repeat: [2, 3000], protection: [5, 12400] };
const all = '01 02 03 04 05 06 07 08 09 10 11 12 13';
const profiles: Profile[] = [
  { order: 'LARK-1202', file: 'solo-2', scenarios: '01 02 03 04 05 06 08 13', flows: {} },
  { order: 'DEMO-ARCH-001', file: 'solo-3', scenarios: '01 02 03 04 05 06 07 08 09 13',
    // The 3 s outside delay also brings forward the obstruction at 5.7 s.
    flows: { ...standard, permission: [4, 10900], protection: [5, 10400] } },
  { order: 'CIRRUS-1803', file: 'artic-3', scenarios: '01 02 03 04 05 06 07 08 09 11 12 13', flows: standard },
  { order: 'NOVA-1842', file: 'index', scenarios: all, flows: standard },
  { order: 'ORBIT-417', file: 'orbit', scenarios: all,
    flows: { commute: [4, 7400], release: [4, 10600], care: [5, 10200], pulse: [2, 2600] } },
];
const hardware: Record<string, [string, string, string[]]> = {
  S01: ['stop', 'blue-rail', ['bell']], S02: ['access', 'aisle-pad', ['chair']],
  S03: ['pram', 'parent-pad', ['stroller']], S04: ['priority', 'gold-wall', ['cane']],
  S05: ['combo', 'assist-disc', ['chair', 'stroller']], S06: ['out2', 'centre-pad', []],
  S07: ['out3', 'joint-pad', []], S08: ['in2', 'centre-rail', []], S09: ['in3', 'bridge-rail', []],
  S10: ['in4', 'tail-pad', []], S11: ['rear-stop', 'tail-rail', ['bell']],
  S12: ['rear-pram', 'bridge-wall', ['stroller']], S13: ['combo', 'assist-disc', ['chair', 'stroller']],
};

async function compare(page: Page, sim: Simulation) {
  const seen = await page.evaluate(() => ({
    history: Array.from(document.querySelectorAll<HTMLElement>('.activity [data-event]'),
      el => [Number(el.dataset.at), el.dataset.event]),
    active: document.querySelectorAll('.request-item').length,
    doors: Array.from(document.querySelectorAll<HTMLElement>('.gate-area'), d => [d.dataset.id, d.dataset.state]),
    indicators: Array.from(document.querySelectorAll<HTMLElement>('.indicator[data-lit=true]'), el => el.dataset.channel).sort(),
    driver: document.querySelector('.driver-lamp')?.getAttribute('data-lit') === 'true',
    buzzer: document.querySelector('.buzzer')?.getAttribute('data-lit') === 'true',
    texts: Array.from(document.querySelectorAll('.activity p span'), el => el.textContent),
  }));
  const visible = sim.events.filter(e => !['rule', 'intent', 'demand', 'withdraw'].includes(e.kind));
  expect(seen.history).toEqual(visible.map(e => [e.at, e.kind]));
  expect(seen.texts.every(value => value?.trim())).toBe(true);
  expect(seen.active).toBe(sim.requests.length);
  expect(seen.doors).toEqual(sim.order.doors.map(d => [d.id, sim.door(d.id).phase]));
  const channels = sim.order.channels.filter(c => sim.channels.includes(c.id));
  expect(seen.indicators).toEqual(channels.filter(c => c.icon !== 'driver').map(c => c.id).sort());
  expect(seen.driver).toBe(channels.some(c => c.icon === 'driver'));
  expect(seen.buzzer).toBe(sim.ringing);
  return seen;
}

for (const profile of profiles) for (const lang of ['en', 'zh'] as const) {
  test('M3 order matrix · ' + profile.order + ' · ' + lang, async ({ page, browser }, info) => {
    test.setTimeout(90000);
    const en = lang === 'en';
    const orbit = profile.file === 'orbit';
    const path = resolve('apps/player/dist/customer/' + profile.file + '.html');
    const file = await readFile(path);
    const raw = file.toString().match(/<meta name="cv-order" content="([^"]+)"/)![1]!;
    const order = parseCustomerPayload(raw);
    const codes = profile.scenarios.split(' ').map(n => 'S' + n);
    expect(order.id).toBe(profile.order);
    expect(order.scenes.map(s => s.id).sort()).toEqual(codes);
    expect(order.flows.map(f => f.id).sort()).toEqual(Object.keys(profile.flows).sort());
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.name));
    page.on('request', r => { if (!r.url().startsWith('data:') && r.url() !== pathToFileURL(path).href) errors.push('dependency'); });
    const t = new Date('2026-01-01T10:00:00Z');
    await page.clock.install({ time: t });
    await page.clock.pauseAt(new Date(+t + 1000));
    await page.goto(pathToFileURL(path).href);
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
    const reset = () => click(en ? 'Reset demo' : '演示复位');
    const log = () => click(en ? 'Activity log' : '操作与响应');
    await click(en ? 'EN' : '中文');
    const records = [];
    for (const code of codes) {
      await reset();
      const sim = new Simulation(order);
      const [regularId, orbitId, lamps] = hardware[code]!;
      const id = orbit ? orbitId : regularId;
      const doorRequest = !lamps.length;
      if (doorRequest) await click(en ? 'Door requests' : '自助开门');
      if (code === 'S05' || code === 'S13') await click(en ? 'Boarding' : '上车请求');
      await page.locator('[data-scene=' + code + ']').click();
      const key = page.locator('.passenger-key');
      await expect(key).toHaveAttribute('data-id', id);
      await expect(key).toHaveAccessibleName((en ? 'Press ' : '按下') + order.buttons.find(b => b.id === id)!.name[lang]);
      await expect(page.locator('.device-pin')).toHaveAttribute('data-id', id);
      await key.click();
      sim.advance(0, [{ kind: 'press', id }]);
      if (order.flows.length) await log();
      const expected = doorRequest ? code === 'S07' ? 'pending' : 'rejected' : 'accepted';
      const first = await compare(page, sim);
      expect(first.history.filter(row => row[1] === 'pressed')).toHaveLength(1);
      expect(first.history.some(row => row[1] === expected)).toBe(true);
      expect(first.driver).toBe(!doorRequest);
      expect(first.buzzer).toBe(!doorRequest);
      expect(order.channels.filter(c => first.indicators.includes(c.id)).map(c => c.icon).sort()).toEqual([...lamps].sort());
      expect(first.texts[0]).toContain(en ? 'Pressed' : '按下');
      if (doorRequest) {
        const enable = orbit ? 'release-key' : 'enable';
        await page.getByRole('switch', { name: en ? 'Enable passenger door buttons' : '乘客自助开门使能' }).click();
        sim.advance(0, [{ kind: 'switch', id: enable, on: true }]);
        if (code !== 'S07') {
          await key.click();
          sim.advance(0, [{ kind: 'press', id }]);
        }
      }
      await page.clock.fastForward(720);
      sim.advance(720);
      const after = await compare(page, sim);
      if (doorRequest) expect(after.doors.map(d => d[1]).filter(x => x === 'opening')).toHaveLength(1);
      else expect(after.history.filter(row => row[1] === 'ring')).toHaveLength(orbit && code === 'S02' ? 2 : 1);
      records.push({ code, id, expected, first, after, core: sim.trace() });
    }
    for (const [id, [steps, end]] of Object.entries(profile.flows)) {
      await reset();
      await page.locator('.pick-flow select').selectOption(id);
      await click(en ? 'Play demo' : '自动播放');
      await page.clock.fastForward(end);
      const run = new DemoRun(order, id);
      run.advance(end);
      const early = profile.file === 'solo-3' && id === 'permission';
      expect(run.now).toBe(end);
      expect(run.rows).toHaveLength(steps);
      expect(run.summary).toMatchObject({ pass: steps - Number(early), difference: Number(early), timeout: 0, pending: 0 });
      await expect(page.locator('.transport')).toHaveAttribute('data-status', early ? 'difference' : 'done');
      const verdicts = await page.locator('.step').evaluateAll(els => els.map(el => ({
        result: el.getAttribute('data-result'),
        checks: Array.from(el.querySelectorAll('.prediction'), p => p.getAttribute('data-result')),
      })));
      expect(verdicts).toEqual(run.rows.map(row => ({ result: row.result, checks: row.checks.map(v => v.reason) })));
      await log();
      const actual = await compare(page, run.engine);
      await click(en ? '中文' : 'EN');
      const translated = await compare(page, run.engine);
      expect(translated.history).toEqual(actual.history);
      expect(translated.texts).not.toEqual(actual.texts);
      await click(en ? 'EN' : '中文');
      expect(await compare(page, run.engine)).toEqual(actual);
      records.push({ flow: id, steps, end, verdicts, early, actual, core: run.engine.trace() });
    }
    expect(errors).toEqual([]);
    const result = { order: order.id, language: lang, browser: browser.version(), player: order.player,
      sha256: createHash('sha256').update(file).digest('hex'), records };
    await writeFile(info.outputPath(profile.order + '-' + lang + '.json'), JSON.stringify(result, null, 2));
  });
}
