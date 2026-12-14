import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import { layouts } from '../src/assets/vehicle-layout.ts';

const bundle = await build({
  configFile: false,
  build: {
    lib: { entry: 'scripts/paint-vehicles.ts', name: 'VehicleArt', formats: ['iife'] },
    write: false, minify: false,
  },
});
const browser = await chromium.launch({ channel: process.env.CV_BROWSER || 'chrome' });
try {
  const page = await browser.newPage({ offline: true });
  await page.addScriptTag({ content: bundle[0].output[0].code });
  const results = await page.evaluate(() => window.VehicleArt.renderSheets());
  const dest = 'src/assets/vehicle';
  await mkdir(dest, { recursive: true });
  const hashes = {};
  for (const { file, png, changed } of results) {
    const image = Buffer.from(png, 'base64');
    console.log(file, image.length, 'bytes, changed pixels per door', changed);
    hashes[file] = createHash('sha256').update(image).digest('hex');
    await writeFile(`${dest}/${file}`, image);
  }
  await writeFile(`${dest}/hashes.json`, JSON.stringify(hashes, null, 2) + '\n');
  const registration = layouts.map(({ layoutId, sections, views }) => ({ layoutId, sections, views }));
  await writeFile(`${dest}/registration.json`, JSON.stringify(registration, null, 2) + '\n');
  console.log('Produced with', browser.version());
} finally {
  await browser.close();
}
