import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { platform, release, arch } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, entryName } from '../scripts/package-offline.mjs';
import { extractPackage } from '../scripts/verify-package.mjs';
import { writeDoorGallery } from './door-gallery.mjs';

export default async function setup(config) {
  const { directory, ...archive } = await extractPackage();
  const output = config.projects[0].outputDir;
  const clean = () => rm(directory, { recursive: true });
  try {
    const file = join(directory, entryName);
    process.env.CV_M1_URL = pathToFileURL(file).href;
    process.env.CV_M1_HTML_SHA256 = digest(await readFile(file));
    process.env.CV_M1_ZIP_SHA256 = archive.sha256;
    await mkdir(output, { recursive: true });
    console.log('Testing extracted file, ZIP SHA-256', archive.sha256);
  } catch (error) {
    await clean();
    throw error;
  }
  const started = new Date().toISOString();
  return async () => {
    try {
      const cases = [];
      const files = (await readdir(output, { recursive: true })).sort();
      for (const item of files) {
        if (!item.endsWith('browser.json')) continue;
        cases.push(JSON.parse(await readFile(join(output, item), 'utf8')));
      }
      const report = {
        started, finished: new Date().toISOString(), archive, htmlSHA256: process.env.CV_M1_HTML_SHA256,
        platform: [platform(), release(), arch()].join(' '), cases,
      };
      await writeFile(join(output, 'browser-evidence.json'), JSON.stringify(report, null, 2));
      await writeDoorGallery(output, files, archive.sha256);
    } finally {
      await clean();
    }
  };
}
