// Run separately after building. See README for the external Playwright prerequisite.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const output = path.resolve('test-results/visual-3d');
fs.mkdirSync(output, { recursive: true });
const file = path.join(output, 'CV-Scenario-Studio-3D.html');
fs.copyFileSync('dist/index.html', file);
const html = fs.readFileSync(file);
const url = pathToFileURL(file).href;
assert(html.includes('<div id="root"></div>') && html.indexOf('<div id="root">') < html.indexOf('<script'));
const layouts = [
  ['solo-2', '单节两门', 2],
  ['solo-3', '单节三门', 3],
  ['artic-3', '两节三门', 3],
  ['artic-4', '两节四门', 4],
];
const report = {
  sha256: createHash('sha256').update(html).digest('hex'), bytes: html.length,
  combinations: {}, checks: [], requests: [], warnings: [], errors: [],
};
const shot = (page, name) => page.screenshot({ path: path.join(output, name + '.png') });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();
const settle = page => page.evaluate(() => new Promise(done =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));

async function launch(disabled) {
  const browser = await chromium.launch({
    channel: 'chrome', args: disabled ? ['--disable-webgl'] : [],
  });
  try {
    report.chrome = browser.version();
    const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(10000);
    page.on('request', req => report.requests.push(req.url().slice(0, 200)));
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') report.errors.push(msg.text());
      if (msg.type() === 'warning') report.warnings.push(msg.text());
    });
    await page.route(/^(https?|wss?):/, route => route.abort());
    await page.goto(url);
    await page.locator('.doors').waitFor();
    assert.equal(await page.locator('script[src], link[href], img[src], iframe').count(), 0);
    if (disabled) {
      await page.locator('.schematic').waitFor();
      assert(await button(page, '3D 视图').isDisabled());
      await click(page, '2 门');
      await check(page, 3, 2, true);
      report.checks.push('WebGL disabled at startup');
    } else {
      await page.locator('canvas[data-ready]').waitFor();
      report.renderer = await page.locator('canvas').evaluate(canvas => {
        const gl = canvas.getContext('webgl2');
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      });
      console.log(report.chrome, report.renderer);
      await inspect(page);
    }
  } finally {
    await browser.close();
  }
}

async function check(page, count, mask, diagram) {
  const expected = Array.from({ length: count }, (_, i) => !!(mask & (1 << i)));
  assert.deepEqual(await page.locator('.doors button').evaluateAll(els =>
    els.map(e => e.getAttribute('aria-pressed') === 'true')), expected);
  assert.deepEqual(await page.locator('tbody tr').allTextContents(),
    expected.map((open, i) => 'DOOR_' + (i + 1) + (open ? 'OPEN' : 'CLOSED')));
  const selector = diagram ? '.schematic [data-door]' : '.scene .pin';
  assert.deepEqual(await page.locator(selector).evaluateAll(els => els.map(e => e.dataset.open)), expected.map(String));
}

// Sample the actual painted door pixels below each projected marker. Each door must have two
// distinct crops, and its crop must be identical for all combinations of the other doors.
async function crops(page, diagram) {
  const selector = diagram ? '.schematic [data-door]' : '.scene .pin';
  const bounds = await page.locator(selector).evaluateAll(els => els.map(el => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.x + r.width / 2), Math.round(el.hasAttribute('data-door') ? r.top + 12 : r.bottom + 54)];
  }));
  const png = await page.screenshot();
  return page.evaluate(async ([base64, positions]) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(20, 53);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return positions.map(([x, y]) => {
      ctx.drawImage(image, x - 10, y, 20, 53, 0, 0, 20, 53);
      return ctx.getImageData(0, 0, 20, 53).data.reduce((hash, v) => Math.imul(hash ^ v, 16777619), 0);
    });
  }, [png.toString('base64'), bounds]);
}

async function inspect(page) {
  await settle(page);
  await check(page, 3, 0, false);
  await shot(page, 'initial');
  for (const [id, name, count] of layouts) {
    await click(page, name);
    await settle(page);
    await check(page, count, 0, false);
    const samples = Array.from({ length: count * 2 }, () => new Map());
    const verifyPixels = async (mask, diagram) => {
      const hashes = await crops(page, diagram);
      hashes.forEach((hash, i) => {
        const key = !!(mask & (1 << i));
        const sample = samples[diagram ? i + count : i];
        if (sample.has(key)) assert.equal(hash, sample.get(key), id + ' door ' + (i + 1) + ' mask ' + mask);
        sample.set(key, hash);
      });
    };
    let previous = 0;
    for (let j = 0; j < 2 ** count; j++) {
      const mask = j ^ (j >> 1);
      if (j) await click(page, (1 + Math.log2(mask ^ previous)) + ' 门');
      previous = mask;
      await settle(page);
      await check(page, count, mask, false);
      await verifyPixels(mask, false);
      if (mask === (id === 'solo-2' ? 1 : id === 'solo-3' ? 2 : id === 'artic-3' ? 4 : 10)) {
        await shot(page, id);
      }
      await click(page, '2D 状态图');
      await check(page, count, mask, true);
      await verifyPixels(mask, true);
      await click(page, '3D 视图');
      await settle(page);
    }
    samples.forEach(sample => assert.notEqual(sample.get(false), sample.get(true)));
    report.combinations[id] = 2 ** count;
    console.log('checked', id, samples);
  }
  await click(page, '重置演示');
  for (const [name, directions] of [
    ['普通乘客', ['下车']], ['轮椅', ['上车', '下车']], ['婴儿车', ['上车', '下车']], ['优先区', ['下车']],
  ]) {
    await click(page, name);
    assert.deepEqual(await page.locator('.directions button').allTextContents(), directions);
    for (const direction of directions) {
      await click(page, name + direction);
      assert.equal(await page.locator('.indication b').innerText(), name + direction);
      await click(page, '清除请求');
      assert.equal(await page.locator('.indication b').innerText(), '无请求');
    }
  }
  report.checks.push('six sample request directions and clearing');
  await click(page, '轮椅');
  assert.match(await page.locator('.dash').innerText(), /无请求/);
  await button(page, '轮椅上车').focus();
  await page.keyboard.press('Tab');
  assert(await button(page, '轮椅下车').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Enter');
  await button(page, '4 门').press('Space');
  assert.match(await page.locator('.dash').innerText(), /请留意 2 门/);
  await click(page, '2 门');
  assert.match(await page.locator('.dash').innerText(), /无提醒/);
  await click(page, '2 门');
  await click(page, '3 门');
  await check(page, 4, 12, false);
  await page.locator('summary').click();
  assert(!await page.locator('table').isVisible());
  await page.locator('summary').click();
  assert(await page.locator('table').isVisible());
  report.checks.push('keyboard, request preview, Door 2 and technical disclosure');
  const pins = () => page.locator('.scene .pin').evaluateAll(els => els.map(e => e.style.left));
  const initial = await pins();
  const canvas = page.locator('canvas');
  await canvas.click();
  await check(page, 4, 12, false);
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 253, box.y + 222, { steps: 4 });
  await page.mouse.up();
  await settle(page);
  await shot(page, 'rotation');
  const rotated = await pins();
  assert.notDeepEqual(rotated, initial);
  await page.mouse.wheel(0, -120);
  await settle(page);
  assert.notDeepEqual(await pins(), rotated);
  for (const label of ['放大', '缩小', '向左旋转', '向右旋转']) {
    const before = await pins();
    await click(page, label);
    await settle(page);
    assert.notDeepEqual(await pins(), before);
  }
  await click(page, '恢复镜头');
  await settle(page);
  assert.deepEqual(await pins(), initial);
  for (let n = 1; n <= 4; n++) {
    await click(page, n + ' 门特写');
    await settle(page);
    const pin = page.locator('.scene .pin:visible');
    assert.equal(await pin.count(), 1);
    assert((await pin.textContent()).startsWith(n + ' 门'));
    if (n === 3) {
      await shot(page, 'close-up');
      const focused = await pins();
      await click(page, '3 门');
      await settle(page);
      assert.deepEqual(await pins(), focused);
      await click(page, '3 门');
    }
  }
  await click(page, '全车');
  await settle(page);
  assert.deepEqual(await pins(), initial);
  await check(page, 4, 12, false);
  report.checks.push('drag, wheel, button rotation and zoom, camera recovery, four close-ups, inert body');
  for (const [width, height] of [[320, 740], [767, 880], [768, 900], [1024, 768], [1200, 800], [1920, 1080], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const dimensions = await page.evaluate(() => [
      document.documentElement.scrollWidth, document.documentElement.scrollHeight,
      getComputedStyle(document.querySelector('main')).gridTemplateColumns.split(' ').length,
    ]);
    console.log(width, dimensions);
    assert.equal(dimensions[0], width);
    assert.equal(dimensions[2], width >= 1200 ? 3 : width >= 768 ? 2 : 1);
    if (width >= 1200) assert.equal(dimensions[1], height);
    await shot(page, 'width-' + width);
  }
  report.checks.push('responsive columns and viewport fit');
  await click(page, '2D 状态图');
  await check(page, 4, 12, true);
  await click(page, '1 门');
  await check(page, 4, 13, true);
  await click(page, '3D 视图');
  await settle(page);
  await check(page, 4, 13, false);
  const before = await page.locator('.details').innerText();
  await canvas.evaluate(el => el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.locator('.schematic').waitFor();
  assert(await button(page, '3D 视图').isDisabled());
  await check(page, 4, 13, true);
  assert.equal(await page.locator('.details').innerText(), before);
  assert.match(await page.locator('.dash').innerText(), /轮椅下车/);
  await shot(page, 'fallback');
  await click(page, '2 门');
  await check(page, 4, 15, true);
  await click(page, '单节两门');
  await check(page, 2, 0, true);
  assert.match(await page.locator('.dash').innerText(), /无请求/);
  report.checks.push('bidirectional view changes, actual WebGL context loss and continued interaction');
}

(async () => {
  await launch(false);
  await launch(true);
  assert.deepEqual(report.requests, [url, url]);
  assert.deepEqual(fs.readFileSync(file), fs.readFileSync('dist/index.html'));
  assert.deepEqual(report.errors, []);
  console.log(report);
  fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify(report, null, 2) + '\n');
})().catch(error => { console.error(error, report); process.exitCode = 1; });
