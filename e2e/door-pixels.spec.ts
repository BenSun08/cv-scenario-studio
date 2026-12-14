import { expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { button, click, demoUrl, settle, test } from './demo';

// Reference door centres in metres from the nose and total span including 2 × .5 m margins.
// Independent of the production projection, registration metadata and composition code.
const models = [
  ['solo-2', '单节两门', 12.4, [1.14, 6.55]],
  ['solo-3', '单节三门', 13, [1.14, 6.1, 10.65]],
  ['artic-3', '两节三门', 19, [1.14, 6.4, 12.45]],
  ['artic-4', '两节四门', 19, [1.14, 6.4, 12.45, 16.9]],
] as const;
const views = { '3d': '3D 视图', side: '侧视 Side', top: '俯视 Top' };
type View = keyof typeof views;

// Compare the full-resolution painted raster to the original frames, including clear pixels,
// outside as well as inside each independent aperture. This catches swaps, seams and jumps.
async function checkRaster(page: Page, file: string, centres: number[], mask: number) {
  const data = (await readFile('src/assets/vehicle/' + file + '.png')).toString('base64');
  const mismatches = await page.locator('.raster canvas').evaluate(async (canvas: HTMLCanvasElement, args) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + args.data;
    await image.decode();
    const { width, height } = canvas;
    if (image.width !== width || image.height !== 2 * height) return -1;
    const ctx = new OffscreenCanvas(width, height * 2).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    const ref = new Uint32Array(ctx.getImageData(0, 0, width, height * 2).data.buffer);
    const output = new Uint32Array(canvas.getContext('2d')!.getImageData(0, 0, width, height).data.buffer);
    const offsets = Array.from({ length: width }, (_, x) =>
      args.centres.some((cx, i) => (args.mask & 1 << i) && Math.abs(x - cx * width) < 90) ? output.length : 0);
    const differences = [];
    for (let i = 0; i < output.length; i++) {
      if (output[i] !== ref[i + offsets[i % width]!]) {
        differences.push({ x: i % width, y: Math.floor(i / width), rgba: output[i]!.toString(16),
          closed: ref[i]!.toString(16), open: ref[i + output.length]!.toString(16) });
        if (differences.length >= 5) break;
      }
    }
    return differences;
  }, { data, centres, mask });
  expect(mismatches, file + ' mask ' + mask).toEqual([]);
}

// Also inspect screenshots of the actual CSS-scaled stage. A door must produce two
// distinct stable crops regardless of any other door, excluding the status pins.
async function samples(page: Page, view: View, photo: Buffer, centres: number[]) {
  const regions = await page.locator('.stage').evaluate((stage, args) => {
    const r = stage.getBoundingClientRect();
    if (args.view === '3d') {
      return Array.from(stage.querySelectorAll('.scene .pin'), el => {
        const pin = el.getBoundingClientRect();
        return [pin.left + pin.width / 2 - r.left - 10, pin.bottom - r.top + 54, 20, 53];
      });
    }
    const b = stage.querySelector('.raster canvas')!.getBoundingClientRect();
    const top = args.view === 'top';
    return args.centres.map(x =>
      [b.left - r.left + x * b.width - 10, b.top - r.top + b.height * (top ? .64 : .34), 20, b.height * (top ? .13 : .4)]);
  }, { view, centres });
  return page.evaluate(async ({ png, regions }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    image.close();
    return regions.map(region => {
      const [x, y, w, h] = region.map(Math.round);
      return ctx.getImageData(x!, y!, w!, h!).data.reduce((hash, v) => Math.imul(hash ^ v, 16777619), 0);
    });
  }, { png: photo.toString('base64'), regions });
}

for (const [id, label, span, xs] of models) {
  test(id + ' renders all door combinations in all three views', async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.goto(demoUrl);
    await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
    await click(page, label);
    const centres = xs.map(x => (x + .5) / span);
    const stage = page.locator('.stage');
    const evidence: Record<string, number[][]> = {};
    for (const view of Object.keys(views) as View[]) {
      await click(page, views[view]);
      await expect(button(page, views[view])).toHaveAttribute('aria-pressed', 'true');
      await page.mouse.move(0, 0);
      const pairs = xs.map(() => new Map<boolean, number>());
      const photos: number[][] = [];
      let previous = 0;
      // Gray code changes exactly one door per step and ends one click from closed.
      for (let i = 0; i < 2 ** xs.length; i++) {
        const mask = i ^ (i >> 1);
        if (i) await click(page, 1 + Math.log2(mask ^ previous) + ' 门');
        previous = mask;
        await settle(page);
        const expected = xs.map((_, n) => !!(mask & 1 << n));
        expect(await page.locator('.doors button').evaluateAll(buttons =>
          buttons.map(el => el.getAttribute('aria-pressed') === 'true'))).toEqual(expected);
        expect(await page.locator('tbody tr').filter({ hasText: /^DOOR_/ }).allTextContents())
          .toEqual(expected.map((open, n) => 'DOOR_' + (n + 1) + (open ? 'OPEN' : 'CLOSED')));
        await expect(stage.locator('.pin:visible')).toHaveText(expected.map((open, n) =>
          n + 1 + ' 门' + (open ? ' · 开' : '')));
        if (view !== '3d') await checkRaster(page, id + '-' + view, centres, mask);
        const png = await stage.screenshot({ animations: 'disabled', path: info.outputPath(id + '-' + view + '-' + mask + '.png') });
        const hashes = await samples(page, view, png, centres);
        photos[mask] = hashes;
        hashes.forEach((hash, n) => {
          const pair = pairs[n]!, key = expected[n]!;
          if (pair.has(key)) expect(hash, `${id} ${view} mask ${mask} Door ${n + 1}`).toBe(pair.get(key));
          pair.set(key, hash);
        });
      }
      pairs.forEach(pair => {
        expect(pair.size).toBe(2);
        expect(pair.get(true)).not.toBe(pair.get(false));
      });
      evidence[view] = photos;
      await click(page, xs.length + ' 门');
    }
    await writeFile(info.outputPath(id + '-door-pixels.json'), JSON.stringify(evidence, null, 2));
  });
}
