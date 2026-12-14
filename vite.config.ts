import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { m1Package } from './src/config/m1-package.ts';
import { assertValidPackage } from './src/config/validate-package.ts';
import hashes from './src/assets/vehicle/hashes.json' with { type: 'json' };
import { licenseNotices } from './scripts/license-notices.ts';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'validate-demo',
      apply: 'build',
      buildStart() {
        const expected: Record<string, string> = hashes;
        for (const layout of assertValidPackage(m1Package).layouts) {
          for (const { file, width, height } of Object.values(layout.views)) {
            const bytes = readFileSync('src/assets/vehicle/' + file);
            if (createHash('sha256').update(bytes).digest('hex') !== expected[file] ||
                bytes.readUInt32BE(16) !== width || bytes.readUInt32BE(20) !== height) {
              throw new Error('Invalid registered vehicle image: ' + file);
            }
          }
        }
      },
    },
    {
      name: 'mount-after-root',
      apply: 'build',
      // Vite hoists the entry to <head>. Move it before the single-file plugin embeds it.
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const entry = html.match(/<script type="module"[^>]* src="[^"]+"><\/script>/);
          if (!entry || !html.includes('<div id="root"></div>')) {
            throw new Error('Missing application root or Vite module entry');
          }
          return html.replace(entry[0], '').replace('</body>', () =>
            entry[0] + '\n    ' + licenseNotices() + '\n  </body>');
        },
      },
    },
    viteSingleFile(),
  ],
});
